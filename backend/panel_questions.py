"""Moderated, event-scoped audience question queue. No identity data is required."""
import secrets
import time
from typing import Literal
from fastapi import HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import (Table, Column, ForeignKey, String, Integer, Text, JSON,
                        Boolean, UniqueConstraint, Index, select, update, insert, func)

STATES = ("pending", "approved", "answered", "rejected")
PAGE_SIZE = 40
EVENT_LIMIT = 1000
RATE_LIMIT = 3


class QuestionIn(BaseModel):
    request_id: str = Field(pattern=r"^[a-f0-9]{32}$")
    device: str = Field(pattern=r"^[a-f0-9]{32}$")
    text: str = Field(min_length=3, max_length=600)


class SettingsIn(BaseModel):
    revision: int = Field(ge=0)
    open: bool


class ModerateIn(BaseModel):
    revision: int = Field(ge=0)
    action: Literal["approve", "reject", "answer", "reopen", "prioritize", "deprioritize"]


def settings_state(c, table, slug):
    r = c.execute(select(table).where(table.c.slug == slug)).first()
    return dict(open=bool(r.is_open), revision=r.revision) if r else dict(open=False, revision=0)


def approved_question(c, table, slug, uid):
    return c.execute(select(table).where(table.c.slug == slug, table.c.id == uid,
                                         table.c.status == "approved")).first()


def record_publication(c, table, question):
    c.execute(update(table).where(table.c.id == question.id).values(
        revision=question.revision + 1, updated_at=int(time.time()),
        history=[*question.history, dict(action="publish", at=int(time.time()))]))


def install(app, engine, meta, events, auth):
    settings = Table("event_qa_settings", meta,
        Column("slug", ForeignKey("events.slug"), primary_key=True),
        Column("is_open", Boolean, nullable=False),
        Column("revision", Integer, nullable=False))
    questions = Table("event_qa_questions", meta,
        Column("id", String(24), primary_key=True),
        Column("slug", ForeignKey("events.slug"), nullable=False),
        Column("request_id", String(32), nullable=False),
        Column("device", String(32), nullable=False),
        Column("text", Text, nullable=False),
        Column("status", String(12), nullable=False),
        Column("priority", Integer, nullable=False),
        Column("revision", Integer, nullable=False),
        Column("created_at", Integer, nullable=False),
        Column("updated_at", Integer, nullable=False),
        Column("answered_at", Integer, nullable=True),
        Column("history", JSON, nullable=False),
        UniqueConstraint("slug", "request_id", name="uq_qa_request"),
        Index("ix_qa_queue", "slug", "status", "priority", "created_at"),
        Index("ix_qa_device", "slug", "device", "created_at"))

    def check_event(c, slug, lock=False):
        stmt = select(events.c.slug).where(events.c.slug == slug)
        if lock:
            stmt = stmt.with_for_update()
        if c.scalar(stmt) is None:
            raise HTTPException(404, "همایش پیدا نشد")

    def private_row(row):
        return {k: getattr(row, k) for k in ("id", "text", "status", "priority",
                    "revision", "created_at", "updated_at", "answered_at", "history")}

    @app.post("/api/qa/{slug}")
    def submit(slug: str, body: QuestionIn):
        text = body.text.strip()
        if len(text) < 3:
            raise HTTPException(422, "متن سؤال را کامل وارد کنید")
        with engine.begin() as c:
            # Event row is the shared serialization lock, also used by presentation.
            check_event(c, slug, lock=True)
            existing = c.execute(select(questions).where(questions.c.slug == slug,
                questions.c.request_id == body.request_id)).first()
            if existing:
                if existing.device != body.device or existing.text != text:
                    raise HTTPException(409, "شناسه ارسال قبلاً استفاده شده است")
                return dict(accepted=True)
            if not settings_state(c, settings, slug)["open"]:
                raise HTTPException(409, "پذیرش سؤال‌های پنل بسته است")
            now = int(time.time())
            recent = c.scalar(select(func.count()).select_from(questions).where(
                questions.c.slug == slug, questions.c.device == body.device,
                questions.c.created_at > now - 60))
            if recent >= RATE_LIMIT:
                raise HTTPException(429, "لطفاً یک دقیقه صبر کنید و دوباره سؤال بفرستید")
            total = c.scalar(select(func.count()).select_from(questions).where(questions.c.slug == slug))
            if total >= EVENT_LIMIT:
                raise HTTPException(409, "ظرفیت دریافت سؤال تکمیل شده است")
            c.execute(insert(questions).values(id=secrets.token_hex(12), slug=slug,
                request_id=body.request_id, device=body.device, text=text,
                status="pending", priority=0, revision=0, created_at=now,
                updated_at=now, answered_at=None, history=[dict(action="submit", at=now)]))
        return dict(accepted=True)

    @app.get("/api/admin/qa/{slug}", dependencies=auth)
    def queue(slug: str, status: Literal["all","pending","approved","answered","rejected"]="pending",
              offset: int=Query(0, ge=0, le=EVENT_LIMIT),
              search: str=Query("", max_length=100)):
        with engine.connect() as c:
            check_event(c, slug)
            counts = {s: 0 for s in STATES}
            for state, count in c.execute(select(questions.c.status, func.count()).where(
                    questions.c.slug == slug).group_by(questions.c.status)):
                counts[state] = count
            filters = [questions.c.slug == slug]
            if status != "all":
                filters.append(questions.c.status == status)
            if search.strip():
                filters.append(questions.c.text.contains(search.strip(), autoescape=True))
            total = c.scalar(select(func.count()).select_from(questions).where(*filters))
            rows = c.execute(select(questions).where(*filters).order_by(
                questions.c.priority.desc(), questions.c.created_at.asc(), questions.c.id.asc()
                ).offset(offset).limit(PAGE_SIZE)).all()
            display = meta.tables["event_presentation"]
            projection = c.scalar(select(display.c.state).where(display.c.slug == slug)) or {}
            return dict(settings=settings_state(c, settings, slug), counts=counts,
                        questions=[private_row(r) for r in rows], total=total,
                        page_size=PAGE_SIZE, display=dict(mode=projection.get("mode","welcome"),
                        question_id=projection.get("question_id",""), revision=projection.get("revision",0)))

    @app.post("/api/admin/qa/{slug}/settings", dependencies=auth)
    def toggle(slug: str, body: SettingsIn):
        with engine.begin() as c:
            check_event(c, slug, lock=True)
            old = settings_state(c, settings, slug)
            if old["revision"] != body.revision:
                raise HTTPException(409, "وضعیت پذیرش تغییر کرده است؛ به‌روزرسانی کنید")
            row = c.execute(select(settings.c.slug).where(settings.c.slug == slug)).first()
            new = dict(is_open=body.open, revision=old["revision"]+1)
            if row:
                c.execute(update(settings).where(settings.c.slug == slug).values(**new))
            else:
                c.execute(insert(settings).values(slug=slug, **new))
        return dict(open=body.open, revision=new["revision"])

    @app.post("/api/admin/qa/{slug}/question/{uid}", dependencies=auth)
    def moderate(slug: str, uid: str, body: ModerateIn):
        with engine.begin() as c:
            check_event(c, slug, lock=True)
            r = c.execute(select(questions).where(questions.c.slug == slug, questions.c.id == uid)).first()
            if not r:
                raise HTTPException(404, "سؤال پیدا نشد")
            if r.revision != body.revision:
                raise HTTPException(409, "سؤال تغییر کرده است؛ به‌روزرسانی کنید")
            action = body.action
            allowed = {"approve": ("pending",), "reject": ("pending","approved"),
                       "answer": ("approved",), "reopen": ("answered","rejected"),
                       "prioritize": ("pending","approved"), "deprioritize": ("pending","approved")}
            if r.status not in allowed[action]:
                raise HTTPException(422, "این عملیات در وضعیت فعلی سؤال مجاز نیست")
            now = int(time.time())
            status = {"approve":"approved", "reject":"rejected", "answer":"answered",
                      "reopen":"pending"}.get(action, r.status)
            priority = 1 if action == "prioritize" else 0 if action == "deprioritize" else r.priority
            answered_at = now if action == "answer" else None if action == "reopen" else r.answered_at
            c.execute(update(questions).where(questions.c.id == uid).values(
                status=status, priority=priority, answered_at=answered_at,
                revision=r.revision+1, updated_at=now,
                history=[*r.history, dict(action=action, at=now)]))
            # Revocation clears the published selection atomically, so a later
            # re-approval can never resurrect a previously displayed question.
            if status != "approved":
                display = meta.tables["event_presentation"]
                state = c.scalar(select(display.c.state).where(display.c.slug == slug)) or {}
                if state.get("mode") == "panel_question" and state.get("question_id") == uid:
                    new = dict(state, question_id="", revision=state["revision"]+1)
                    c.execute(update(display).where(display.c.slug == slug).values(state=new))
        return dict(ok=True)
