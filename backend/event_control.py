"""One private, persistent run-of-show per event. No automatic poll changes."""
import time
import asyncio
import logging
from contextlib import asynccontextmanager
from urllib.parse import urlsplit
from typing import Literal
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import Table, Column, ForeignKey, JSON, select, insert, update
from fastapi import HTTPException
from stage_media import install as install_stage_media


class Stage(BaseModel):
    id: str = Field(pattern=r"^[a-z0-9-]{1,48}$")
    title: str = Field(min_length=1, max_length=150)
    planned: str = Field(pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$")
    minutes: int = Field(ge=1, le=240)
    owner: str = Field(default="", max_length=120)
    note: str = Field(default="", max_length=1000)
    resource: str = Field(default="", max_length=500)
    public_speaker: str = Field(default="", max_length=150)
    public_summary: str = Field(default="", max_length=400)

    @field_validator("title")
    @classmethod
    def title_not_blank(cls, value):
        if not value.strip():
            raise ValueError("title must not be blank")
        return value.strip()

    @field_validator("resource")
    @classmethod
    def safe_resource(cls, value):
        value = value.strip()
        if not value:
            return value
        if any(ord(ch) < 33 or ch == "\\" for ch in value):
            raise ValueError("invalid resource URL")
        if value.startswith("/") and not value.startswith("//"):
            return value
        u = urlsplit(value)
        if u.scheme in ("http", "https") and u.hostname and not u.username and not u.password:
            return value
        raise ValueError("invalid resource URL")


class ControlRequest(BaseModel):
    revision: int = Field(ge=0)
    stages: list[Stage] | None = Field(default=None, max_length=60)
    stage_id: str = Field(default="", max_length=48)


def empty():
    return dict(revision=0, stages=[], active_id=None, started_at=None, history=[], break_started_at=None, paused_seconds=0)


def response(state):
    return dict({"break_started_at":None,"paused_seconds":0,**state}, server_time=now_seconds())


def now_seconds():
    return int(time.time())


def elapsed_seconds(state, now):
    if state.get("started_at") is None:
        return 0
    until = state.get("break_started_at")
    if until is None:
        until = now
    return max(0, until - state["started_at"] - state.get("paused_seconds", 0))


def publish_mode(c, meta, slug, mode):
    display = meta.tables["event_presentation"]
    old = c.scalar(select(display.c.state).where(display.c.slug==slug))
    projected = dict(revision=(old["revision"] if old else 0)+1, mode=mode, run_id="")
    if old is None:
        c.execute(insert(display).values(slug=slug,state=projected))
    else:
        c.execute(update(display).where(display.c.slug==slug).values(state=projected))


def transition(state, target, now):
    if state.get("active_id"):
        previous = next(s for s in state["stages"] if s["id"] == state["active_id"])
        state["history"] = [*state["history"], dict(
            stage_id=previous["id"], title=previous["title"],
            started_at=state["started_at"], ended_at=now,
            planned_minutes=previous["minutes"], paused_seconds=state.get("paused_seconds",0),
        )]
    state["active_id"] = target
    state["started_at"] = now if target else None
    state["paused_seconds"] = 0


def advance_due(engine, meta, events, now=None):
    """Advance once per due event under the same row lock as manual actions."""
    controls = meta.tables["event_control"]
    with engine.connect() as c:
        candidates = [r.slug for r in c.execute(select(controls)) if r.state.get("active_id") and
                      r.state.get("break_started_at") is None]
    changed = 0
    for slug in candidates:
        with engine.begin() as c:
            if not c.scalar(select(events.c.slug).where(events.c.slug==slug).with_for_update()):
                continue
            state = c.scalar(select(controls.c.state).where(controls.c.slug==slug))
            if not state or not state.get("active_id") or state.get("break_started_at") is not None:
                continue
            current_index = next((i for i,s in enumerate(state["stages"]) if s["id"]==state["active_id"]),None)
            if current_index is None:
                continue
            current = state["stages"][current_index]
            stamp = now_seconds() if now is None else now
            if elapsed_seconds(state,stamp) < current["minutes"]*60:
                continue
            target = state["stages"][current_index+1]["id"] if current_index+1<len(state["stages"]) else None
            transition(state,target,stamp)
            publish_mode(c,meta,slug,"stage")
            state["revision"] += 1
            c.execute(update(controls).where(controls.c.slug==slug).values(state=state))
            changed += 1
    return changed


def attach_scheduler(app, engine, meta, events):
    original = app.router.lifespan_context

    @asynccontextmanager
    async def lifespan(application):
        async with original(application):
            stop = asyncio.Event()
            async def run():
                while not stop.is_set():
                    try:
                        await asyncio.to_thread(advance_due,engine,meta,events)
                    except Exception:
                        logging.getLogger(__name__).exception("Event stage auto-advance failed")
                    try:
                        await asyncio.wait_for(stop.wait(),timeout=1)
                    except asyncio.TimeoutError:
                        pass
            task = asyncio.create_task(run())
            try:
                yield
            finally:
                stop.set()
                await task
    app.router.lifespan_context = lifespan


def install(app, engine, meta, events, auth):
    controls = Table(
        "event_control", meta,
        Column("slug", ForeignKey("events.slug"), primary_key=True),
        Column("state", JSON, nullable=False),
    )

    install_stage_media(app, engine, meta, events, controls, auth)
    attach_scheduler(app,engine,meta,events)

    @app.get("/api/admin/control/{slug}", dependencies=auth)
    def get_control(slug: str):
        with engine.connect() as c:
            if not c.scalar(select(events.c.slug).where(events.c.slug == slug)):
                raise HTTPException(404, "همایش پیدا نشد")
            state = c.scalar(select(controls.c.state).where(controls.c.slug == slug))
        return response(state if state is not None else empty())

    @app.post("/api/admin/control/{slug}/{action}", dependencies=auth)
    def change_control(slug: str, action: Literal["save", "start", "finish", "break", "resume"], body: ControlRequest):
        with engine.begin() as c:
            # Serialize all state changes and first insert for this event.
            if not c.scalar(select(events.c.slug).where(events.c.slug == slug).with_for_update()):
                raise HTTPException(404, "همایش پیدا نشد")
            row = c.execute(select(controls.c.state).where(controls.c.slug == slug)).first()
            state = row.state if row else empty()
            if body.revision != state["revision"]:
                raise HTTPException(409, "برنامه تغییر کرده است؛ ابتدا وضعیت را به‌روزرسانی کنید.")
            if action == "save":
                if body.stages is None:
                    raise HTTPException(422, "برنامه ارسال نشده است")
                ids = {s.id for s in body.stages}
                if len(ids) != len(body.stages):
                    raise HTTPException(422, "شناسه بخش‌ها تکراری است")
                used = {h["stage_id"] for h in state["history"]}
                if state["active_id"]:
                    used.add(state["active_id"])
                if not used.issubset(ids):
                    raise HTTPException(409, "بخش‌های اجراشده یا فعال قابل حذف نیستند.")
                attached = meta.tables["event_stage_media"]
                attached_ids = set(c.scalars(select(attached.c.stage_id).where(attached.c.slug==slug)))
                if not attached_ids.issubset(ids):
                    raise HTTPException(409, "پیش از حذف بخش، فایل ارائه آن را حذف کنید.")
                state["stages"] = [s.model_dump() for s in body.stages]
            elif action == "break":
                if state.get("break_started_at") is not None:
                    raise HTTPException(409,"استراحت در حال اجراست")
                state["break_started_at"] = now_seconds()
                publish_mode(c,meta,slug,"break")
            elif action == "resume":
                if state.get("break_started_at") is None:
                    raise HTTPException(409,"استراحت فعال نیست")
                if state.get("active_id"):
                    state["paused_seconds"] = state.get("paused_seconds",0)+max(0,now_seconds()-state["break_started_at"])
                state["break_started_at"] = None
                publish_mode(c,meta,slug,"stage")
            else:
                now = now_seconds()
                if state.get("break_started_at") is not None:
                    raise HTTPException(409,"ابتدا استراحت را پایان دهید")
                if action == "start":
                    if not any(s["id"] == body.stage_id for s in state["stages"]):
                        raise HTTPException(404, "بخش پیدا نشد")
                    if state["active_id"] == body.stage_id:
                        raise HTTPException(409, "این بخش در حال اجراست")
                elif not state["active_id"]:
                    raise HTTPException(409, "بخش فعالی وجود ندارد")
                transition(state,body.stage_id if action=="start" else None,now)
                if action=="start":
                    publish_mode(c,meta,slug,"stage")
            state["revision"] += 1
            if row:
                c.execute(update(controls).where(controls.c.slug == slug).values(state=state))
            else:
                c.execute(insert(controls).values(slug=slug, state=state))
        return response(state)
