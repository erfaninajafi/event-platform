"""Anonymous, independently controlled event evaluation with historical snapshots."""
import csv, io, secrets, time
from typing import Literal, Annotated
from fastapi import HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import (Table, Column, ForeignKey, String, Integer, JSON,
                        UniqueConstraint, select, insert, update, func)

METRICS = {
    "understanding": "درک تفاوت رویکرد نظام استاد–شاگردی با آموزش متداول",
    "scientific": "ارزش علمی و محتوای تخصصی نشست",
    "practical": "کاربرد مطالب برای نیازهای حرفه‌ای یا سازمانی شما",
    "platform": "درک مسیر یادگیری و شخصی‌سازی در سامانه",
    "organization": "کیفیت برگزاری و مدیریت زمان نشست",
}
ROLES = {"individual":"فراگیر", "organization":"نماینده سازمان", "teacher":"استاد یا خبره", "other":"سایر", "unspecified":"بدون اعلام"}
LIMIT = 2000

def config():
    return {"title":"ارزیابی اثربخشی نشست", "metrics":METRICS.copy()}

class Command(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["open","close"]
    revision: int = Field(ge=0)

Rating = Annotated[int, Field(strict=True,ge=1,le=5)]
class Submission(BaseModel):
    model_config = ConfigDict(extra="forbid")
    device: str = Field(pattern=r"^[a-f0-9]{32}$")
    role: Literal["individual","organization","teacher","other","unspecified"] = "unspecified"
    ratings: dict[str, Rating] = Field(max_length=5)
    benefit: str = Field(default="",max_length=1000)
    improvement: str = Field(default="",max_length=1000)

def active_evaluation(c,state,runs,slug):
    uid=c.scalar(select(state.c.active_id).where(state.c.slug==slug))
    return c.execute(select(runs).where(runs.c.id==uid,runs.c.slug==slug,runs.c.closed_at.is_(None))).first() if uid else None

def summary(row):
    return dict(id=row.id,title=row.config["title"],started_at=row.started_at,closed_at=row.closed_at) if row else None

def install(app,engine,meta,events,auth):
    state=Table("event_evaluation_state",meta,
        Column("slug",ForeignKey("events.slug"),primary_key=True),
        Column("revision",Integer,nullable=False),Column("active_id",String(24)))
    runs=Table("event_evaluation_runs",meta,
        Column("id",String(24),primary_key=True),Column("slug",ForeignKey("events.slug"),nullable=False,index=True),
        Column("config",JSON,nullable=False),Column("started_at",Integer,nullable=False),Column("closed_at",Integer))
    answers=Table("event_evaluation_answers",meta,
        Column("id",String(24),primary_key=True),Column("run",ForeignKey("event_evaluation_runs.id"),nullable=False),
        Column("device",String(32),nullable=False),Column("role",String(16),nullable=False),
        Column("data",JSON,nullable=False),Column("created_at",Integer,nullable=False),
        UniqueConstraint("run","device",name="uq_eval_device"))
    def check_event(c,slug,lock=False):
        q=select(events.c.slug).where(events.c.slug==slug)
        if lock:q=q.with_for_update()
        if c.scalar(q) is None:raise HTTPException(404,"همایش پیدا نشد")
    def current(c,slug):
        row=c.execute(select(state).where(state.c.slug==slug)).first()
        return (row.revision,row.active_id) if row else (0,None)
    def get_run(c,slug,uid):
        row=c.execute(select(runs).where(runs.c.slug==slug,runs.c.id==uid)).first()
        if not row:raise HTTPException(404,"نوبت ارزیابی پیدا نشد")
        return row
    def status(c,slug):
        rev,uid=current(c,slug)
        run=active_evaluation(c,state,runs,slug)
        count=c.scalar(select(func.count()).select_from(answers).where(answers.c.run==uid)) if uid else 0
        return dict(revision=rev,active=summary(run),count=count)
    @app.get("/api/evaluation/{slug}")
    def public(slug:str):
        with engine.connect() as c:
            check_event(c,slug)
            row=active_evaluation(c,state,runs,slug)
            return dict(run=dict(**summary(row),config=row.config) if row else None)
    @app.get("/api/admin/evaluation/{slug}",dependencies=auth)
    def admin(slug:str):
        with engine.connect() as c:
            check_event(c,slug)
            return dict(**status(c,slug),config=config(),history=[summary(r) for r in c.execute(
                select(runs).where(runs.c.slug==slug).order_by(runs.c.started_at.desc(),runs.c.id.desc()))])
    @app.post("/api/admin/evaluation/{slug}",dependencies=auth)
    def control(slug:str,body:Command):
        with engine.begin() as c:
            check_event(c,slug,True)
            rev,uid=current(c,slug)
            if rev!=body.revision:raise HTTPException(409,"وضعیت تغییر کرده است؛ به‌روزرسانی کنید")
            if body.action=="open":
                if uid:raise HTTPException(409,"ارزیابی فعال است")
                uid=secrets.token_hex(12)
                c.execute(insert(runs).values(id=uid,slug=slug,config=config(),started_at=int(time.time())))
            else:
                if not uid:raise HTTPException(409,"ارزیابی فعال نیست")
                c.execute(update(runs).where(runs.c.id==uid,runs.c.slug==slug).values(closed_at=int(time.time())))
                uid=None
            values=dict(revision=rev+1,active_id=uid)
            if rev:c.execute(update(state).where(state.c.slug==slug).values(**values))
            else:c.execute(insert(state).values(slug=slug,**values))
            return status(c,slug)
    @app.post("/api/evaluation/{slug}/{uid}/submit")
    def submit(slug:str,uid:str,body:Submission):
        with engine.begin() as c:
            check_event(c,slug,True)
            run=get_run(c,slug,uid)
            if set(body.ratings)!=set(run.config["metrics"]):raise HTTPException(422,"به همه شاخص‌ها امتیاز دهید")
            data=dict(ratings=body.ratings,benefit=body.benefit.strip(),improvement=body.improvement.strip())
            existing=c.execute(select(answers).where(answers.c.run==uid,answers.c.device==body.device)).first()
            if existing:
                if existing.role==body.role and existing.data==data:return dict(accepted=True)
                raise HTTPException(409,"پاسخ این مرورگر قبلاً ثبت شده است.")
            if run.closed_at is not None or current(c,slug)[1]!=uid:
                raise HTTPException(409,"پذیرش این نوبت ارزیابی بسته است")
            if c.scalar(select(func.count()).select_from(answers).where(answers.c.run==uid))>=LIMIT:
                raise HTTPException(409,"ظرفیت پاسخ این نوبت تکمیل شده است")
            c.execute(insert(answers).values(id=secrets.token_hex(12),run=uid,device=body.device,role=body.role,data=data,created_at=int(time.time())))
            return dict(accepted=True)
    RoleFilter=Literal["all","individual","organization","teacher","other","unspecified"]
    def read_rows(c,uid,role):
        q=select(answers).where(answers.c.run==uid)
        if role!="all":q=q.where(answers.c.role==role)
        return c.execute(q.order_by(answers.c.created_at.desc(),answers.c.id.desc())).all()
    @app.get("/api/admin/evaluation/{slug}/run/{uid}",dependencies=auth)
    def results(slug:str,uid:str,role:RoleFilter="all",offset:int=0):
        if not 0<=offset<=LIMIT:raise HTTPException(422,"صفحه نامعتبر")
        with engine.connect() as c:
            run=get_run(c,slug,uid)
            rows=read_rows(c,uid,role)
            stats={}
            for key in run.config["metrics"]:
                distribution=[0]*5
                for r in rows:distribution[r.data["ratings"][key]-1]+=1
                stats[key]=dict(distribution=distribution,average=round(sum((i+1)*n for i,n in enumerate(distribution))/len(rows),2) if rows else None)
            return dict(run=dict(**summary(run),config=run.config),total=len(rows),stats=stats,
                        rows=[dict(role=r.role,created_at=r.created_at,**r.data) for r in rows[offset:offset+25]],page_size=25)
    @app.get("/api/admin/evaluation/{slug}/run/{uid}/csv",dependencies=auth)
    def export(slug:str,uid:str,role:RoleFilter="all"):
        def cell(v):
            v=str(v)
            return "'"+v if v.lstrip().startswith(("=","+","-","@","\t","\r")) else v
        with engine.connect() as c:
            run=get_run(c,slug,uid);out=io.StringIO();w=csv.writer(out)
            w.writerow(["گروه مخاطب","زمان ثبت UTC (Unix)",*run.config["metrics"].values(),"مهم‌ترین دستاورد","پیشنهاد بهبود"])
            for r in read_rows(c,uid,role):
                w.writerow([cell(x) for x in [ROLES[r.role],r.created_at,*[r.data["ratings"][key] for key in run.config["metrics"]],r.data["benefit"],r.data["improvement"]]])
            return Response(out.getvalue().encode("utf-8-sig"),media_type="text/csv",headers={"Content-Disposition":f'attachment; filename="evaluation-{uid}.csv"'})
