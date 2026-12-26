"""Independent, versioned workshop runs and consent-controlled follow-up."""
import csv
import io
import re
import secrets
import time
from typing import Literal, Annotated
from fastapi import HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import (Table, Column, ForeignKey, String, Integer, JSON,
                        Boolean, UniqueConstraint, Index, select, update, insert, func)

Role = Literal["individual", "organization", "teacher"]
ROLES = {"individual":"فراگیران", "organization":"سازمان‌ها", "teacher":"استادان و خبرگان"}
LIMIT = 2000
PAGE_SIZE = 30

def q(uid, title, kind="long", options=None, hint=""):
    return dict(id=uid,title=title,type=kind,options=options or [],required=True,style="card",hint=hint)

def default_draft():
    return dict(title="کارگاه تجربه و شناخت نیازها",duration_minutes=8,forms=[
        dict(role="individual",title="نقشه اولیه توسعه حرفه‌ای من",questions=[
            q("current-role","حرفه یا نقش شغلی فعلی من چیست؟","text",hint="عنوان شغلی یا زمینه تخصصی"),
            q("target-role","دوست دارم در چه نقشی توانمندتر شوم؟","text",hint="هدف حرفه‌ای"),
            q("capabilities","سه توانمندی مهم برای دستیابی به این هدف چیست؟"),
            q("development","در کدام شایستگی نیاز بیشتری به توسعه دارم؟"),
            q("evidence","چگونه می‌توانم توانمندی خود را در این زمینه اثبات کنم؟"),
        ]),
        dict(role="organization",title="اولین گام برای توسعه نظام یادگیری سازمان",questions=[
            q("concern","مهم‌ترین دغدغه سازمان ما در حوزه آموزش و توسعه کارکنان چیست؟"),
            q("priority","کدام واحد، حرفه یا فرایند در اولویت توسعه قرار دارد؟","text"),
            q("performance","کارکنان این حوزه باید چه کاری را بهتر از امروز انجام دهند؟"),
            q("experts","آیا خبرگان داخلی برای انتقال این دانش و تجربه وجود دارند؟","radio",["بله","خیر","نیازمند بررسی"]),
            q("cooperation","به کدام مدل همکاری علاقه‌مند هستیم؟","radio",[
                "معرفی کارکنان به مدرسه عالی کیفیت","طراحی برنامه یادگیری اختصاصی",
                "استقرار نظام استاد–شاگردی در سازمان","توانمندسازی خبرگان و استادان داخلی",
                "ایجاد دانشگاه درون‌سازمانی"]),
        ]),
        dict(role="teacher",title="تجربه من چگونه به محصول یادگیری تبدیل می‌شود؟",questions=[
            q("expertise","مهم‌ترین حوزه تخصص و تجربه من چیست؟"),
            q("outcome","فراگیر پس از یادگیری از من باید بتواند چه کاری انجام دهد؟"),
            q("practice","چه تمرین یا پروژه‌ای برای توسعه این توانمندی پیشنهاد می‌کنم؟"),
            q("assessment","از کجا متوجه شوم فراگیر واقعاً توانمند شده است؟"),
            q("teaching-role","به ایفای کدام نقش علاقه‌مند هستم؟","radio",
              ["استاد مدرس","استاد مربی","استاد منتور","طراحی محصولات یادگیری"]),
        ])
    ])

class Question(BaseModel):
    id:str=Field(pattern=r"^[a-z0-9-]{1,48}$")
    title:str=Field(min_length=1,max_length=500)
    type:Literal["text","long","radio","check","select","yes","score"]
    options:list[str]=Field(default=[],max_length=40)
    required:bool=True
    style:Literal["card","plain","line"]="card"
    hint:str=Field(default="",max_length=400)

class Worksheet(BaseModel):
    role:Role
    title:str=Field(min_length=1,max_length=150)
    questions:list[Question]=Field(min_length=1,max_length=20)

class Draft(BaseModel):
    title:str=Field(min_length=1,max_length=150)
    duration_minutes:int=Field(ge=1,le=120)
    forms:list[Worksheet]=Field(min_length=3,max_length=3)

    def validated(self):
        if not self.title.strip() or {f.role for f in self.forms}!=set(ROLES):
            raise HTTPException(422,"سه مسیر کارگاه و عنوان را بررسی کنید")
        for f in self.forms:
            if not f.title.strip() or len({q.id for q in f.questions})!=len(f.questions):
                raise HTTPException(422,"عنوان یا شناسه سؤال تکراری است")
            for q in f.questions:
                if not q.title.strip():
                    raise HTTPException(422,"عنوان سؤال نباید خالی باشد")
                if q.type in ("radio","check","select") and (
                    len(q.options)<2 or len(set(q.options))!=len(q.options) or
                    any(not o.strip() or len(o)>100 for o in q.options)):
                    raise HTTPException(422,"سؤال انتخابی به دو گزینه متفاوت و معتبر نیاز دارد")
        return self.model_dump()

class Command(BaseModel):
    revision:int=Field(ge=0)
    action:Literal["save","open","close"]
    draft:Draft|None=None

AnswerText=Annotated[str,Field(max_length=2000)]
AnswerList=Annotated[list[Annotated[str,Field(max_length=100)]],Field(max_length=40)]
class Submission(BaseModel):
    device:str=Field(pattern=r"^[a-f0-9]{32}$")
    role:Role
    answers:dict[str,AnswerText|AnswerList]=Field(max_length=20)
    consent:bool=False
    name:str=Field(default="",max_length=120)
    mobile:str=Field(default="",max_length=20)

def state_for(c, table, slug):
    row=c.execute(select(table).where(table.c.slug==slug)).first()
    return dict(revision=row.revision,active_id=row.active_id,draft=row.draft) if row else dict(
        revision=0,active_id=None,draft=default_draft())

def active_workshop(c, state, runs, slug):
    uid=c.scalar(select(state.c.active_id).where(state.c.slug==slug))
    return c.execute(select(runs).where(runs.c.id==uid,runs.c.slug==slug,
            runs.c.closed_at.is_(None))).first() if uid else None

def summary(run):
    if not run:return None
    return dict(id=run.id,title=run.config["title"],started_at=run.started_at,
                duration_minutes=run.config["duration_minutes"],closed_at=run.closed_at)

def totals(c, answers, uid):
    counts={role:0 for role in ROLES}
    if not uid:return dict(roles=counts,total=0,follow_up=0)
    for role,n in c.execute(select(answers.c.role,func.count()).where(answers.c.run==uid).group_by(answers.c.role)):
        counts[role]=n
    follow_up=c.scalar(select(func.count()).select_from(answers).where(answers.c.run==uid,answers.c.consent.is_(True)))
    return dict(roles=counts,total=sum(counts.values()),follow_up=follow_up)

def clean_submission(body, config):
    form=next(f for f in config["forms"] if f["role"]==body.role)
    if set(body.answers)-{q["id"] for q in form["questions"]}:
        raise HTTPException(422,"پاسخ مربوط به مسیر کارگاهی انتخاب‌شده نیست")
    clean={}
    for q in form["questions"]:
        v=body.answers.get(q["id"])
        if isinstance(v,str):v=v.strip()
        if not v and not q["required"]:continue
        kind=q["type"]
        opts={"yes":["بله","خیر"],"score":list("۱۲۳۴۵")}.get(kind,q["options"])
        if kind=="check":
            ok=isinstance(v,list) and bool(v) and len(set(v))==len(v) and set(v)<=set(opts)
        else:
            ok=isinstance(v,str) and bool(v) and (
                len(v)<=(2000 if kind=="long" else 250) if kind in ("text","long") else v in opts)
        if not ok:raise HTTPException(422,"پاسخ را بررسی کنید — "+q["title"])
        clean[q["id"]]=v
    name=body.name.strip()
    mobile=body.mobile.strip().translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩","01234567890123456789"))
    if body.consent:
        if not name or not re.fullmatch(r"09[0-9]{9}",mobile):
            raise HTTPException(422,"برای پیگیری، نام و شماره همراه معتبر وارد کنید")
        contact=dict(name=name,mobile=mobile)
    else:
        if name or mobile:raise HTTPException(422,"ثبت اطلاعات تماس نیازمند رضایت است")
        contact={}
    return clean,contact

def install(app,engine,meta,events,auth):
    state=Table("event_workshop_state",meta,
        Column("slug",ForeignKey("events.slug"),primary_key=True),
        Column("revision",Integer,nullable=False),Column("active_id",String(24)),
        Column("draft",JSON,nullable=False))
    runs=Table("event_workshop_runs",meta,
        Column("id",String(24),primary_key=True),Column("slug",ForeignKey("events.slug"),nullable=False,index=True),
        Column("config",JSON,nullable=False),Column("started_at",Integer,nullable=False),Column("closed_at",Integer))
    answers=Table("event_workshop_answers",meta,
        Column("id",String(24),primary_key=True),Column("run",ForeignKey("event_workshop_runs.id"),nullable=False),
        Column("device",String(32),nullable=False),Column("role",String(16),nullable=False),
        Column("answers",JSON,nullable=False),Column("consent",Boolean,nullable=False),
        Column("contact",JSON,nullable=False),Column("created_at",Integer,nullable=False),
        UniqueConstraint("run","device",name="uq_workshop_device"),
        Index("ix_workshop_results","run","role","created_at"))

    def event_exists(c,slug,lock=False):
        stmt=select(events.c.slug).where(events.c.slug==slug)
        if lock:stmt=stmt.with_for_update()
        if c.scalar(stmt) is None:raise HTTPException(404,"همایش پیدا نشد")

    def get_run(c,slug,uid):
        r=c.execute(select(runs).where(runs.c.id==uid,runs.c.slug==slug)).first()
        if not r:raise HTTPException(404,"نوبت کارگاه پیدا نشد")
        return r

    def status(c,slug):
        current=state_for(c,state,slug)
        active=active_workshop(c,state,runs,slug)
        return dict(revision=current["revision"],active=summary(active),counts=totals(c,answers,active.id if active else None))

    @app.get("/api/workshop/{slug}")
    def public_workshop(slug:str):
        with engine.connect() as c:
            event_exists(c,slug)
            active=active_workshop(c,state,runs,slug)
            return dict(run=dict(**summary(active),config=active.config) if active else None,server_time=int(time.time()))

    @app.get("/api/admin/workshop/{slug}/status",dependencies=auth)
    def admin_status(slug:str):
        with engine.connect() as c:
            event_exists(c,slug)
            return status(c,slug)

    @app.get("/api/admin/workshop/{slug}",dependencies=auth)
    def admin_workshop(slug:str):
        with engine.connect() as c:
            event_exists(c,slug)
            return dict(**status(c,slug),draft=state_for(c,state,slug)["draft"],
                        history=[summary(r) for r in c.execute(select(runs).where(runs.c.slug==slug).order_by(runs.c.started_at.desc(),runs.c.id.desc()))])

    @app.post("/api/admin/workshop/{slug}",dependencies=auth)
    def command(slug:str,body:Command):
        with engine.begin() as c:
            event_exists(c,slug,lock=True)
            old=state_for(c,state,slug)
            if old["revision"]!=body.revision:raise HTTPException(409,"وضعیت کارگاه تغییر کرده است؛ به‌روزرسانی کنید")
            new=dict(revision=old["revision"]+1,active_id=old["active_id"],draft=old["draft"])
            if body.action=="save":
                if body.draft is None:raise HTTPException(422,"طرح کارگاه لازم است")
                new["draft"]=body.draft.validated()
            elif body.action=="open":
                if body.draft is not None:raise HTTPException(422,"ابتدا طرح را ذخیره کنید")
                if old["active_id"]:raise HTTPException(409,"کارگاه در حال اجراست")
                uid=secrets.token_hex(12)
                config=Draft.model_validate(old["draft"]).validated()
                c.execute(insert(runs).values(id=uid,slug=slug,config=config,started_at=int(time.time()),closed_at=None))
                new["active_id"]=uid
            else:
                if not old["active_id"]:raise HTTPException(409,"کارگاه فعال نیست")
                c.execute(update(runs).where(runs.c.id==old["active_id"],runs.c.slug==slug).values(closed_at=int(time.time())))
                new["active_id"]=None
            if c.scalar(select(state.c.slug).where(state.c.slug==slug)):
                c.execute(update(state).where(state.c.slug==slug).values(**new))
            else:c.execute(insert(state).values(slug=slug,**new))
            return status(c,slug)

    @app.post("/api/workshop/{slug}/{uid}/submit")
    def submit(slug:str,uid:str,body:Submission):
        with engine.begin() as c:
            event_exists(c,slug,lock=True)
            r=get_run(c,slug,uid)
            clean,contact=clean_submission(body,r.config)
            existing=c.execute(select(answers).where(answers.c.run==uid,answers.c.device==body.device)).first()
            if existing:
                if existing.role==body.role and existing.answers==clean and bool(existing.consent)==body.consent and existing.contact==contact:
                    return dict(accepted=True)
                raise HTTPException(409,"پاسخ این مرورگر قبلاً ثبت شده است.")
            if r.closed_at is not None or state_for(c,state,slug)["active_id"]!=uid:
                raise HTTPException(409,"پذیرش این نوبت کارگاه بسته است")
            if c.scalar(select(func.count()).select_from(answers).where(answers.c.run==uid))>=LIMIT:
                raise HTTPException(409,"ظرفیت دریافت پاسخ این کارگاه تکمیل شده است")
            c.execute(insert(answers).values(id=secrets.token_hex(12),run=uid,device=body.device,role=body.role,
                      answers=clean,consent=body.consent,contact=contact,created_at=int(time.time())))
            return dict(accepted=True)

    def filters(uid,role,follow):
        out=[answers.c.run==uid]
        if role!="all":out.append(answers.c.role==role)
        if follow!="all":out.append(answers.c.consent.is_(follow=="yes"))
        return out

    def safe_row(row):
        return dict(id=row.id,role=row.role,answers=row.answers,consent=bool(row.consent),
                    contact=row.contact if row.consent else {},created_at=row.created_at)

    @app.get("/api/admin/workshop/{slug}/run/{uid}",dependencies=auth)
    def results(slug:str,uid:str,role:Literal["all","individual","organization","teacher"]="all",
                follow:Literal["all","yes","no"]="all",offset:int=Query(0,ge=0,le=LIMIT)):
        with engine.connect() as c:
            r=get_run(c,slug,uid)
            fs=filters(uid,role,follow)
            total=c.scalar(select(func.count()).select_from(answers).where(*fs))
            rows=c.execute(select(answers).where(*fs).order_by(answers.c.created_at.desc(),answers.c.id.desc()).offset(offset).limit(PAGE_SIZE)).all()
            return dict(run=dict(**summary(r),config=r.config),counts=totals(c,answers,uid),
                        rows=[safe_row(x) for x in rows],total=total,page_size=PAGE_SIZE)

    @app.get("/api/admin/workshop/{slug}/run/{uid}/csv",dependencies=auth)
    def export(slug:str,uid:str,role:Literal["all","individual","organization","teacher"]="all",
               follow:Literal["all","yes","no"]="all"):
        def cell(v):
            if isinstance(v,list):v=" | ".join(v)
            v=str(v or "")
            return "'"+v if v.lstrip().startswith(("=","+","-","@")) else v
        with engine.connect() as c:
            r=get_run(c,slug,uid)
            cols=[(f["role"],q["id"],ROLES[f["role"]]+" — "+q["title"]) for f in r.config["forms"] for q in f["questions"]]
            out=io.StringIO();writer=csv.writer(out)
            writer.writerow([cell(x) for x in ["کد پاسخ","مسیر","زمان ثبت UTC (Unix)","رضایت پیگیری","نام","موبایل",*[x[2] for x in cols]]])
            for row in c.execute(select(answers).where(*filters(uid,role,follow)).order_by(answers.c.created_at)):
                data=safe_row(row);contact=data["contact"]
                writer.writerow([cell(x) for x in [data["id"],ROLES[data["role"]],data["created_at"],
                    "بله" if data["consent"] else "خیر",contact.get("name",""),contact.get("mobile",""),
                    *[data["answers"].get(qid,"") if rr==data["role"] else "" for rr,qid,_ in cols]]])
            return Response(out.getvalue().encode("utf-8-sig"),media_type="text/csv",
                headers={"Content-Disposition":f'attachment; filename="workshop-{uid}.csv"'})
