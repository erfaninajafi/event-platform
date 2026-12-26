"""One private, persistent run-of-show per event. No automatic poll changes."""
import time
from urllib.parse import urlsplit
from typing import Literal
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import Table, Column, ForeignKey, JSON, select, insert, update
from fastapi import HTTPException


class Stage(BaseModel):
    id: str = Field(pattern=r"^[a-z0-9-]{1,48}$")
    title: str = Field(min_length=1, max_length=150)
    planned: str = Field(pattern=r"^(?:[01][0-9]|2[0-3]):[0-5][0-9]$")
    minutes: int = Field(ge=1, le=240)
    owner: str = Field(default="", max_length=120)
    note: str = Field(default="", max_length=1000)
    resource: str = Field(default="", max_length=500)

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
    return dict(revision=0, stages=[], active_id=None, started_at=None, history=[])


def response(state):
    return dict(**state, server_time=int(time.time()))


def install(app, engine, meta, events, auth):
    controls = Table(
        "event_control", meta,
        Column("slug", ForeignKey("events.slug"), primary_key=True),
        Column("state", JSON, nullable=False),
    )

    @app.get("/api/admin/control/{slug}", dependencies=auth)
    def get_control(slug: str):
        with engine.connect() as c:
            if not c.scalar(select(events.c.slug).where(events.c.slug == slug)):
                raise HTTPException(404, "همایش پیدا نشد")
            state = c.scalar(select(controls.c.state).where(controls.c.slug == slug))
        return response(state if state is not None else empty())

    @app.post("/api/admin/control/{slug}/{action}", dependencies=auth)
    def change_control(slug: str, action: Literal["save", "start", "finish"], body: ControlRequest):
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
                state["stages"] = [s.model_dump() for s in body.stages]
            else:
                now = int(time.time())
                if action == "start":
                    if not any(s["id"] == body.stage_id for s in state["stages"]):
                        raise HTTPException(404, "بخش پیدا نشد")
                    if state["active_id"] == body.stage_id:
                        raise HTTPException(409, "این بخش در حال اجراست")
                elif not state["active_id"]:
                    raise HTTPException(409, "بخش فعالی وجود ندارد")
                if state["active_id"]:
                    previous = next(s for s in state["stages"] if s["id"] == state["active_id"])
                    state["history"] = [*state["history"], dict(
                        stage_id=previous["id"], title=previous["title"],
                        started_at=state["started_at"], ended_at=now,
                        planned_minutes=previous["minutes"],
                    )]
                state["active_id"] = body.stage_id if action == "start" else None
                state["started_at"] = now if action == "start" else None
            state["revision"] += 1
            if row:
                c.execute(update(controls).where(controls.c.slug == slug).values(state=state))
            else:
                c.execute(insert(controls).values(slug=slug, state=state))
        return response(state)
