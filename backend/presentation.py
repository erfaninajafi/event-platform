"""Public projector view. Only an authenticated manager selects the mode."""
import io
import time
from typing import Literal
import qrcode
from fastapi import HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy import Table, Column, ForeignKey, JSON, select, update, insert
from panel_questions import settings_state, approved_question, record_publication
from workshops import active_workshop, summary as workshop_summary, totals as workshop_totals
from stage_media import public_media
from evaluation import active_evaluation, summary as evaluation_summary
from resources import published_available
from attendance import gate_status as attendance_gate_status

Mode = Literal["welcome", "agenda", "timer", "poll", "results", "qr_live", "qr_register", "qr_join", "panel_question", "workshop", "blank", "stage", "break"]
CHOICE_TYPES = {"radio", "check", "select", "score", "yes"}


class DisplayRequest(BaseModel):
    revision: int = Field(ge=0)
    mode: Mode
    run_id: str = Field(default="", max_length=24)
    question_id: str = Field(default="", max_length=24)


def empty():
    return dict(revision=0, mode="welcome", run_id="")


def public_question(q):
    kind = q["type"]
    opts = {"yes": ["بله", "خیر"], "score": list("۱۲۳۴۵")}.get(kind, q.get("options", []))
    return dict(title=q["title"], type=kind, options=opts if kind in CHOICE_TYPES else [])


def eligible(config):
    qs = config.get("questions", [])
    return len(qs) == 1 and qs[0]["type"] in CHOICE_TYPES


def install(app, engine, meta, events, studio, runs, answers, auth, origin, anonymous_config):
    display = Table("event_presentation", meta,
        Column("slug", ForeignKey("events.slug"), primary_key=True),
        Column("state", JSON, nullable=False))
    control = meta.tables["event_control"]
    stage_assets = meta.tables["event_stage_media"]
    qa_settings = meta.tables["event_qa_settings"]
    qa_questions = meta.tables["event_qa_questions"]
    attendance_gate = meta.tables["event_attendance_gate"]
    resource_table = meta.tables["event_resources"]
    evaluation_state = meta.tables["event_evaluation_state"]
    evaluation_runs = meta.tables["event_evaluation_runs"]
    workshop_state = meta.tables["event_workshop_state"]
    workshop_runs = meta.tables["event_workshop_runs"]
    workshop_answers = meta.tables["event_workshop_answers"]

    def get_event(c, slug, lock=False):
        query = select(events.c.info).where(events.c.slug == slug)
        if lock:
            query = query.with_for_update()
        info = c.scalar(query)
        if info is None:
            raise HTTPException(404, "همایش پیدا نشد")
        return info

    def get_state(c, slug):
        return c.scalar(select(display.c.state).where(display.c.slug == slug)) or empty()

    def find_run(c, slug, uid):
        return c.execute(select(runs).where(runs.c.id == uid, runs.c.slug == slug, runs.c.mode == "live")).first()

    @app.get("/api/audience/{slug}")
    def audience(slug: str):
        # Same published snapshot and anonymous configuration as the legacy live page.
        # Registration is independently controlled by the event's existing active flag.
        with engine.connect() as c:
            info = get_event(c, slug)
            uid = c.scalar(select(studio.c.live).where(studio.c.slug == slug))
            r = find_run(c, slug, uid) if uid else None
            event_info = {key: info.get(key, "") for key in
                          ("title", "organizer", "partner", "slogan", "description", "color", "logo")}
            event_info["active"] = bool(info.get("active"))
            return dict(event=event_info, registration_open=event_info["active"],
                        qa_open=settings_state(c, qa_settings, slug)["open"],
                        workshop=workshop_summary(active_workshop(c, workshop_state, workshop_runs, slug)),
                        evaluation=evaluation_summary(active_evaluation(c,evaluation_state,evaluation_runs,slug)),
                        resources_available=published_available(c,resource_table,slug),
                        attendance_open=attendance_gate_status(c,attendance_gate,slug)["open"],
                        run=dict(id=r.id, config=anonymous_config(r.config)) if r else None)

    @app.get("/api/admin/presentation/{slug}", dependencies=auth)
    def admin_presentation(slug: str):
        with engine.connect() as c:
            get_event(c, slug)
            state = get_state(c, slug)
            choices = []
            for r in c.execute(select(runs).where(runs.c.slug == slug, runs.c.mode == "live").order_by(runs.c.started.desc())):
                if eligible(r.config):
                    choices.append(dict(id=r.id, title=r.config["questions"][0]["title"], started=r.started))
        return dict(state=state, eligible_runs=choices)

    @app.post("/api/admin/presentation/{slug}", dependencies=auth)
    def set_presentation(slug: str, body: DisplayRequest):
        with engine.begin() as c:
            get_event(c, slug, lock=True)
            row = c.execute(select(display.c.state).where(display.c.slug == slug)).first()
            old = row.state if row else empty()
            if old["revision"] != body.revision:
                raise HTTPException(409, "وضعیت نمایشگر تغییر کرده است؛ ابتدا به‌روزرسانی کنید.")
            if body.mode == "results":
                r = find_run(c, slug, body.run_id)
                if not r or not eligible(r.config):
                    raise HTTPException(422, "یک نوبت نظرسنجی انتخابی معتبر انتخاب کنید")
            state = dict(revision=old["revision"]+1, mode=body.mode, run_id=body.run_id if body.mode=="results" else "")
            if body.mode == "panel_question":
                question = approved_question(c, qa_questions, slug, body.question_id)
                if not question:
                    raise HTTPException(422, "فقط سؤال تأییدشده همین نشست قابل انتشار است")
                state["question_id"] = question.id
                record_publication(c, qa_questions, question)
            if row:
                c.execute(update(display).where(display.c.slug==slug).values(state=state))
            else:
                c.execute(insert(display).values(slug=slug,state=state))
        return state

    @app.get("/api/presentation/{slug}/qr/{kind}")
    def qr(slug: str, kind: Literal["live","register","join"]):
        with engine.connect() as c:
            get_event(c, slug)
        path = {"live": "/live/", "register": "/e/", "join": "/join/"}[kind]
        out = io.BytesIO()
        qrcode.make(origin + path + slug).save(out, format="PNG")
        return Response(out.getvalue(), media_type="image/png")

    @app.get("/api/presentation/{slug}")
    def public_display(slug: str):
        with engine.connect() as c:
            info = get_event(c, slug)
            state = get_state(c, slug)
            mode = state["mode"]
            payload = dict(mode=mode, server_time=int(time.time()),
                event={key:info.get(key,"") for key in ("title","organizer","partner","slogan")},
                content={})
            content = payload["content"]
            if mode=="break":
                data=c.scalar(select(control.c.state).where(control.c.slug==slug)) or {}
                content["break_started_at"]=data.get("break_started_at")
            elif mode in ("timer","agenda","stage"):
                data = c.scalar(select(control.c.state).where(control.c.slug==slug)) or {}
                active = data.get("active_id")
                def safe_stage(s):
                    return {k:s[k] for k in ("id","title","planned","minutes")}
                if mode=="agenda":
                    content["stages"] = [dict(safe_stage(s), active=s["id"]==active) for s in data.get("stages",[])]
                else:
                    stage = next((s for s in data.get("stages",[]) if s["id"]==active),None)
                    content["stage"] = safe_stage(stage) if stage else None
                    content["started_at"] = data.get("started_at") if stage else None
                    content["paused_seconds"] = data.get("paused_seconds",0)
                    content["break_started_at"] = data.get("break_started_at")
                    if mode=="stage":
                        attached = public_media(c,stage_assets,slug,stage["id"]) if stage else None
                        content["has_media"] = attached is not None
                        content["media"] = attached if attached and attached["id"]==state.get("media_id") else None
                        if stage:
                            content["stage"].update(public_speaker=stage.get("public_speaker",""),public_summary=stage.get("public_summary",""))
            elif mode=="workshop":
                run = active_workshop(c, workshop_state, workshop_runs, slug)
                content["workshop"] = workshop_summary(run)
                content["counts"] = workshop_totals(c,workshop_answers,run.id if run else None)["roles"]
                content["url"] = origin + "/join/" + slug
                content["qr"] = "/api/presentation/"+slug+"/qr/join"
            elif mode=="panel_question":
                # Never expose unapproved or subsequently withdrawn/answered questions.
                question = approved_question(c, qa_questions, slug, state.get("question_id",""))
                content["panel_question"] = {"text": question.text} if question else None
            elif mode=="poll":
                uid = c.scalar(select(studio.c.live).where(studio.c.slug==slug))
                r = find_run(c,slug,uid) if uid else None
                content["question"] = public_question(r.config["questions"][0]) if r and r.config.get("questions") else None
                content["url"] = origin + "/join/" + slug
                content["qr"] = "/api/presentation/"+slug+"/qr/join"
            elif mode=="results":
                r = find_run(c,slug,state["run_id"])
                if r and eligible(r.config):
                    q=r.config["questions"][0]
                    public=public_question(q)
                    values=c.scalars(select(answers.c.values_json).where(answers.c.run==r.id)).all()
                    counts={v:0 for v in public["options"]}
                    total=0
                    for row in values:
                        val=row.get(q["id"])
                        selected=val if isinstance(val,list) else [val]
                        selected={v for v in selected if isinstance(v,str) and v in counts}
                        if selected:
                            total+=1
                            for v in selected:counts[v]+=1
                    content.update(question=public,total=total,results=[dict(label=k,count=v) for k,v in counts.items()])
            elif mode in ("qr_live","qr_register","qr_join"):
                kind={"qr_live":"live","qr_register":"register","qr_join":"join"}[mode]
                content["url"]=origin+{"live":"/live/","register":"/e/","join":"/join/"}[kind]+slug
                content["qr"]="/api/presentation/"+slug+"/qr/"+kind
            return payload
