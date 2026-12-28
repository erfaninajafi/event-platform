"""Private reception roster and independently gated self-reported attendance."""
import csv, io, re, secrets, time
from typing import Literal
from fastapi import HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy import (Table, Column, ForeignKey, String, Integer, Boolean,
                        UniqueConstraint, select, update, insert, delete, func)

LIMIT=2000
Role=Literal["individual","organization","teacher","institute","other"]
Interest=Literal["individual","teaching","workforce","system","other","unspecified"]
ROLES={"individual":"فراگیر","organization":"نماینده سازمان","teacher":"استاد یا خبره","institute":"مؤسسه همکار","other":"سایر"}
INTERESTS={"individual":"توسعه حرفه‌ای فردی","teaching":"همکاری به‌عنوان استاد","workforce":"توسعه شایستگی کارکنان","system":"استقرار نظام استاد–شاگردی","other":"سایر","unspecified":"بدون اعلام"}
STATUS={"invited":"فهرست اولیه","reported":"اعلام حضور","confirmed":"حضور تأییدشده"}
HEADERS=["name","mobile","role","organization","interest"]
DIGITS=str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩","01234567890123456789")

def normalize_mobile(value):
    value=re.sub(r"[\s-]","",value.translate(DIGITS))
    if re.fullmatch(r"(?:\+98|0098|98)9[0-9]{9}",value):value="0"+value[-10:]
    elif re.fullmatch(r"9[0-9]{9}",value):value="0"+value
    if not re.fullmatch(r"09[0-9]{9}",value):raise HTTPException(422,"شماره همراه معتبر وارد کنید")
    return value

class Person(BaseModel):
    model_config=ConfigDict(extra="forbid")
    name:str=Field(min_length=1,max_length=150)
    mobile:str=Field(min_length=1,max_length=30)
    role:Role
    organization:str=Field(default="",max_length=150)
    interest:Interest="unspecified"
    def clean(self):
        name=self.name.strip()
        if not name or any(ord(x)<32 for x in name+self.organization):
            raise HTTPException(422,"نام یا سازمان نامعتبر است")
        return dict(name=name,mobile=normalize_mobile(self.mobile),role=self.role,
                    organization=self.organization.strip(),interest=self.interest)
class SelfReport(Person):
    consent:bool
class Add(Person):
    confirm:bool=False
class Edit(Person):
    revision:int=Field(ge=0)
class Gate(BaseModel):
    model_config=ConfigDict(extra="forbid")
    revision:int=Field(ge=0)
    open:bool
class Action(BaseModel):
    model_config=ConfigDict(extra="forbid")
    revision:int=Field(ge=0)
    action:Literal["confirm","undo","delete"]
class Import(BaseModel):
    model_config=ConfigDict(extra="forbid")
    csv_text:str=Field(min_length=1,max_length=128000)
    preview:bool=True

def parse_csv(text):
    try:
        reader=csv.reader(io.StringIO(text.lstrip("\ufeff")),strict=True)
        if next(reader,None)!=HEADERS:raise HTTPException(422,"سرستون CSV با الگوی تعریف‌شده یکسان نیست")
        out=[];seen=set()
        for row in reader:
            if not row or all(not x.strip() for x in row):continue
            if len(out)>=200:raise HTTPException(422,"حداکثر ۲۰۰ ردیف در هر بار وارد کردن مجاز است")
            try:
                if len(row)!=len(HEADERS):raise ValueError()
                person=Person.model_validate(dict(zip(HEADERS,[v.strip() for v in row]))).clean()
            except (ValueError,HTTPException):
                raise HTTPException(422,f"اطلاعات ردیف {reader.line_num} CSV نامعتبر است")
            if person["mobile"] in seen:raise HTTPException(422,f"شماره همراه در ردیف {reader.line_num} تکراری است")
            seen.add(person["mobile"]);out.append(person)
        if not out:raise HTTPException(422,"CSV هیچ ردیف معتبری ندارد")
        return out
    except csv.Error:raise HTTPException(422,"ساختار CSV نامعتبر است")

def gate_status(c,table,slug):
    row=c.execute(select(table).where(table.c.slug==slug)).first()
    return dict(open=bool(row.open),revision=row.revision) if row else dict(open=False,revision=0)

def install(app,engine,meta,events,auth):
    gates=Table("event_attendance_gate",meta,
        Column("slug",ForeignKey("events.slug"),primary_key=True),
        Column("open",Boolean,nullable=False),Column("revision",Integer,nullable=False))
    people=Table("event_attendance",meta,
        Column("id",String(24),primary_key=True),Column("slug",ForeignKey("events.slug"),nullable=False,index=True),
        Column("name",String(150),nullable=False),Column("mobile",String(11),nullable=False),
        Column("organization",String(150),nullable=False),Column("role",String(20),nullable=False),Column("interest",String(20),nullable=False),
        Column("source",String(12),nullable=False),Column("created_at",Integer,nullable=False),
        Column("reported_at",Integer),Column("confirmed_at",Integer),Column("revision",Integer,nullable=False),
        UniqueConstraint("slug","mobile",name="uq_attendance_event_mobile"))
    def check_event(c,slug,lock=False):
        q=select(events.c.slug).where(events.c.slug==slug)
        if lock:q=q.with_for_update()
        if c.scalar(q) is None:raise HTTPException(404,"همایش پیدا نشد")
    def by_id(c,slug,uid):
        r=c.execute(select(people).where(people.c.slug==slug,people.c.id==uid)).first()
        if not r:raise HTTPException(404,"حاضری پیدا نشد")
        return r
    def by_mobile(c,slug,mobile):
        return c.execute(select(people).where(people.c.slug==slug,people.c.mobile==mobile)).first()
    def count(c,slug):
        return c.scalar(select(func.count()).select_from(people).where(people.c.slug==slug))
    def create(c,slug,person,source,report=False,confirm=False):
        if count(c,slug)>=LIMIT:raise HTTPException(409,"ظرفیت فهرست حضور تکمیل شده است")
        uid=secrets.token_hex(12);now=int(time.time())
        c.execute(insert(people).values(id=uid,slug=slug,**person,source=source,created_at=now,
                reported_at=now if report else None,confirmed_at=now if confirm else None,revision=0))
        return by_id(c,slug,uid)
    def status(r):
        return "confirmed" if r.confirmed_at is not None else "reported" if r.reported_at is not None else "invited"
    def view(r):
        return dict(id=r.id,name=r.name,mobile=r.mobile,organization=r.organization,role=r.role,interest=r.interest,
                    source=r.source,created_at=r.created_at,reported_at=r.reported_at,confirmed_at=r.confirmed_at,
                    status=status(r),revision=r.revision)
    def rows(c,slug):
        return c.execute(select(people).where(people.c.slug==slug).order_by(people.c.created_at.desc(),people.c.id.desc())).all()
    def dashboard(c,slug):
        check_event(c,slug)
        data=[view(r) for r in rows(c,slug)]
        counts={k:0 for k in STATUS};confirmed_roles={k:0 for k in ROLES}
        for r in data:
            counts[r["status"]]+=1
            if r["status"]=="confirmed":confirmed_roles[r["role"]]+=1
        return dict(gate=gate_status(c,gates,slug),items=data,counts=counts,confirmed_roles=confirmed_roles,limit=LIMIT)
    @app.get("/api/attendance/{slug}")
    def public_status(slug:str):
        with engine.connect() as c:
            check_event(c,slug)
            return dict(open=gate_status(c,gates,slug)["open"])
    @app.post("/api/attendance/{slug}/checkin")
    def self_report(slug:str,body:SelfReport):
        if not body.consent:raise HTTPException(422,"رضایت ثبت اطلاعات حضور الزامی است")
        person=body.clean()
        with engine.begin() as c:
            check_event(c,slug,True)
            if not gate_status(c,gates,slug)["open"]:raise HTTPException(409,"اعلام حضور بسته است")
            if count(c,slug)>=LIMIT:raise HTTPException(409,"ظرفیت اعلام حضور تکمیل شده است")
            existing=by_mobile(c,slug,person["mobile"])
            if existing is None:create(c,slug,person,"self",report=True)
            elif existing.reported_at is None:
                # Do not let public submissions overwrite the reception roster.
                c.execute(update(people).where(people.c.id==existing.id,people.c.slug==slug).values(
                    reported_at=int(time.time()),revision=existing.revision+1))
            # The same reply for existing or new records; no personal details.
            return dict(accepted=True)
    @app.get("/api/admin/attendance/{slug}",dependencies=auth)
    def admin_list(slug:str):
        with engine.connect() as c:return dashboard(c,slug)
    @app.post("/api/admin/attendance/{slug}/gate",dependencies=auth)
    def control(slug:str,body:Gate):
        with engine.begin() as c:
            check_event(c,slug,True);old=gate_status(c,gates,slug)
            if old["revision"]!=body.revision:raise HTTPException(409,"وضعیت پذیرش تغییر کرده است؛ فهرست را به‌روز کنید")
            values=dict(open=body.open,revision=body.revision+1)
            if body.revision:
                c.execute(update(gates).where(gates.c.slug==slug).values(**values))
            else:c.execute(insert(gates).values(slug=slug,**values))
            return values
    @app.post("/api/admin/attendance/{slug}/add",dependencies=auth)
    def manual(slug:str,body:Add):
        person=body.clean()
        with engine.begin() as c:
            check_event(c,slug,True)
            if by_mobile(c,slug,person["mobile"]):raise HTTPException(409,"این شماره قبلاً در فهرست است؛ آن را جست‌وجو کنید")
            return view(create(c,slug,person,"admin",confirm=body.confirm))
    @app.post("/api/admin/attendance/{slug}/import",dependencies=auth)
    def import_csv(slug:str,body:Import):
        batch=parse_csv(body.csv_text)
        with engine.begin() as c:
            check_event(c,slug,True)
            existing={r.mobile for r in rows(c,slug)}
            fresh=[p for p in batch if p["mobile"] not in existing]
            if len(existing)+len(fresh)>LIMIT:raise HTTPException(409,"ظرفیت فهرست حضور تکمیل شده است")
            if not body.preview:
                for p in fresh:create(c,slug,p,"import")
            return dict(preview=body.preview,new=len(fresh),existing=len(batch)-len(fresh),total=len(batch))
    @app.post("/api/admin/attendance/{slug}/{uid}/edit",dependencies=auth)
    def edit(slug:str,uid:str,body:Edit):
        person=body.clean()
        with engine.begin() as c:
            check_event(c,slug,True);r=by_id(c,slug,uid)
            if r.revision!=body.revision:raise HTTPException(409,"رکورد تغییر کرده است؛ فهرست را به‌روز کنید")
            other=by_mobile(c,slug,person["mobile"])
            if other and other.id!=uid:raise HTTPException(409,"شماره همراه تکراری است")
            c.execute(update(people).where(people.c.id==uid,people.c.slug==slug).values(**person,revision=r.revision+1))
            return view(by_id(c,slug,uid))
    @app.post("/api/admin/attendance/{slug}/{uid}/action",dependencies=auth)
    def action(slug:str,uid:str,body:Action):
        with engine.begin() as c:
            check_event(c,slug,True);r=by_id(c,slug,uid)
            if r.revision!=body.revision:raise HTTPException(409,"رکورد تغییر کرده است؛ فهرست را به‌روز کنید")
            if body.action=="delete":
                if r.confirmed_at is not None:raise HTTPException(409,"ابتدا تأیید حضور را لغو کنید")
                c.execute(delete(people).where(people.c.id==uid,people.c.slug==slug))
                return dict(deleted=True)
            if body.action=="confirm":
                if r.confirmed_at is not None:return view(r)
                when=int(time.time())
            else:
                if r.confirmed_at is None:return view(r)
                when=None
            c.execute(update(people).where(people.c.id==uid,people.c.slug==slug).values(confirmed_at=when,revision=r.revision+1))
            return view(by_id(c,slug,uid))
    @app.get("/api/admin/attendance/{slug}/csv",dependencies=auth)
    def export(slug:str,state:Literal["all","invited","reported","confirmed"]="all"):
        def cell(v):
            v=str(v) if v is not None else ""
            return "'"+v if v.lstrip().startswith(("=","+","-","@","\t","\r")) else v
        with engine.connect() as c:
            check_event(c,slug);out=io.StringIO();w=csv.writer(out)
            w.writerow(["نام","شماره همراه","گروه مخاطب","سازمان","علاقه‌مندی","وضعیت","زمان اعلام حضور UTC (Unix)","زمان تأیید UTC (Unix)"])
            for r in rows(c,slug):
                if state!="all" and status(r)!=state:continue
                w.writerow([cell(x) for x in [r.name,r.mobile,ROLES[r.role],r.organization,INTERESTS[r.interest],STATUS[status(r)],r.reported_at,r.confirmed_at]])
            return Response(out.getvalue().encode("utf-8-sig"),media_type="text/csv",headers={"Content-Disposition":"attachment; filename=attendance.csv"})
