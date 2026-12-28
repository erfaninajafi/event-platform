"""Event-specific draft/published PDF and external link resource library."""
import re
import secrets
import time
from urllib.parse import urlsplit
from typing import Literal
from fastapi import HTTPException, Response, UploadFile, File, Form
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import (Table, Column, ForeignKey, String, Integer, Text, Boolean,
                        LargeBinary, select, update, insert, delete, func)
from sqlalchemy.dialects.mysql import MEDIUMBLOB

MAX_FILE = 10 * 1024 * 1024
MAX_TOTAL = 50 * 1024 * 1024
MAX_ITEMS = 50
Category = Literal["intro","slides","learning","cooperation","reports","other"]

class Details(BaseModel):
    model_config=ConfigDict(extra="forbid")
    title: str=Field(min_length=1,max_length=150)
    description: str=Field(default="",max_length=1000)
    category: Category="other"
    order: int=Field(default=100,ge=0,le=999)
    def clean(self):
        title=self.title.strip()
        if not title:raise HTTPException(422,"عنوان منبع الزامی است")
        return dict(title=title,description=self.description.strip(),category=self.category,sort_order=self.order)

class Link(Details):
    url:str=Field(min_length=1,max_length=1000)

class Edit(Details):
    revision:int=Field(ge=0)
    url:str=Field(default="",max_length=1000)

class Action(BaseModel):
    model_config=ConfigDict(extra="forbid")
    revision:int=Field(ge=0)
    action:Literal["publish","hide","delete"]

def clean_url(value):
    v=value.strip()
    if not v or any(x.isspace() or ord(x)<32 or ord(x)==127 for x in v) or "\\" in v:
        raise HTTPException(422,"نشانی معتبر HTTPS وارد کنید")
    try:
        u=urlsplit(v)
        if u.scheme!="https" or not u.hostname or u.username or u.password or u.port not in (443,None):
            raise ValueError()
    except ValueError:
        raise HTTPException(422,"نشانی معتبر HTTPS بدون اطلاعات ورود وارد کنید")
    return v

def published_available(c,table,slug):
    return c.scalar(select(table.c.id).where(table.c.slug==slug,table.c.published.is_(True)).limit(1)) is not None

def install(app,engine,meta,events,auth):
    docs=Table("event_resources",meta,
        Column("id",String(24),primary_key=True),Column("slug",ForeignKey("events.slug"),nullable=False,index=True),
        Column("title",String(150),nullable=False),Column("description",Text,nullable=False),
        Column("category",String(20),nullable=False),Column("sort_order",Integer,nullable=False),
        Column("kind",String(8),nullable=False),Column("url",Text,nullable=False),
        Column("filename",String(180),nullable=False),Column("size",Integer,nullable=False),
        Column("data",LargeBinary().with_variant(MEDIUMBLOB(),"mysql")),
        Column("published",Boolean,nullable=False),Column("revision",Integer,nullable=False),
        Column("created_at",Integer,nullable=False))
    cols=[column for column in docs.c if column.name!="data"]
    def check_event(c,slug,lock=False):
        q=select(events.c.slug).where(events.c.slug==slug)
        if lock:q=q.with_for_update()
        if c.scalar(q) is None:raise HTTPException(404,"همایش پیدا نشد")
    def get(c,slug,uid,public=False,blob=False):
        q=select(docs) if blob else select(*cols)
        q=q.where(docs.c.slug==slug,docs.c.id==uid)
        if public:q=q.where(docs.c.published.is_(True))
        r=c.execute(q).first()
        if not r:raise HTTPException(404,"منبع پیدا نشد")
        return r
    def shape(r,private=False):
        d=dict(id=r.id,title=r.title,description=r.description,category=r.category,order=r.sort_order,
               kind=r.kind,url=r.url if r.kind=="link" else "",filename=r.filename,size=r.size)
        if private:d.update(published=bool(r.published),revision=r.revision,created_at=r.created_at)
        return d
    def quota(c,slug,extra=0):
        count,total=c.execute(select(func.count(),func.coalesce(func.sum(docs.c.size),0)).where(docs.c.slug==slug)).one()
        if count>=MAX_ITEMS or total+extra>MAX_TOTAL:
            raise HTTPException(409,"ظرفیت منابع این همایش تکمیل شده است")
    def create(c,slug,details,kind,url="",filename="",data=None):
        quota(c,slug,len(data) if data else 0)
        uid=secrets.token_hex(12)
        c.execute(insert(docs).values(id=uid,slug=slug,**details,kind=kind,url=url,filename=filename,
            size=len(data) if data else 0,data=data,published=False,revision=0,created_at=int(time.time())))
        return shape(get(c,slug,uid),True)
    def listing(c,slug,private=False):
        check_event(c,slug)
        q=select(*cols).where(docs.c.slug==slug)
        if not private:q=q.where(docs.c.published.is_(True))
        return [shape(r,private) for r in c.execute(q.order_by(docs.c.sort_order,docs.c.created_at,docs.c.id))]
    @app.get("/api/resources/{slug}")
    def public_list(slug:str):
        with engine.connect() as c:return dict(items=listing(c,slug))
    @app.get("/api/admin/resources/{slug}",dependencies=auth)
    def admin_list(slug:str):
        with engine.connect() as c:
            items=listing(c,slug,True)
            return dict(items=items,used=sum(r["size"] for r in items),max_total=MAX_TOTAL,max_file=MAX_FILE,max_items=MAX_ITEMS)
    @app.post("/api/admin/resources/{slug}/link",dependencies=auth)
    def add_link(slug:str,body:Link):
        details=body.clean();url=clean_url(body.url)
        with engine.begin() as c:
            check_event(c,slug,True)
            return create(c,slug,details,"link",url=url)
    @app.post("/api/admin/resources/{slug}/upload",dependencies=auth)
    def upload(slug:str,title:str=Form(),description:str=Form(""),category:Category=Form("other"),order:int=Form(100),file:UploadFile=File()):
        try:details=Details(title=title,description=description,category=category,order=order).clean()
        except ValueError:raise HTTPException(422,"مشخصات منبع نامعتبر است")
        filename=re.split(r"[/\\]",file.filename or "")[-1]
        if not filename.lower().endswith(".pdf") or len(filename)>180 or any(ord(x)<32 or ord(x)==127 for x in filename):
            raise HTTPException(422,"فقط فایل PDF با نام معتبر پذیرفته می‌شود")
        data=file.file.read(MAX_FILE+1)
        if len(data)>MAX_FILE:raise HTTPException(413,"حداکثر حجم فایل ۱۰ مگابایت است")
        if not data.startswith(b"%PDF-") or b"%%EOF" not in data[-2048:]:
            raise HTTPException(422,"ساختار اولیه PDF معتبر نیست")
        with engine.begin() as c:
            check_event(c,slug,True)
            return create(c,slug,details,"pdf",filename=filename,data=data)
    @app.post("/api/admin/resources/{slug}/{uid}/edit",dependencies=auth)
    def edit(slug:str,uid:str,body:Edit):
        with engine.begin() as c:
            check_event(c,slug,True);r=get(c,slug,uid)
            if r.revision!=body.revision:raise HTTPException(409,"منبع تغییر کرده است؛ فهرست را به‌روز کنید")
            details=body.clean()
            if r.kind=="link":details["url"]=clean_url(body.url)
            elif body.url:raise HTTPException(422,"منبع PDF نشانی خارجی ندارد")
            c.execute(update(docs).where(docs.c.id==uid,docs.c.slug==slug).values(**details,revision=r.revision+1))
            return shape(get(c,slug,uid),True)
    @app.post("/api/admin/resources/{slug}/{uid}/action",dependencies=auth)
    def action(slug:str,uid:str,body:Action):
        with engine.begin() as c:
            check_event(c,slug,True);r=get(c,slug,uid)
            if r.revision!=body.revision:raise HTTPException(409,"منبع تغییر کرده است؛ فهرست را به‌روز کنید")
            if body.action=="delete":
                if r.published:raise HTTPException(409,"ابتدا منبع را از انتشار خارج کنید")
                c.execute(delete(docs).where(docs.c.id==uid,docs.c.slug==slug))
                return dict(deleted=True)
            c.execute(update(docs).where(docs.c.id==uid,docs.c.slug==slug).values(
                published=body.action=="publish",revision=r.revision+1))
            return shape(get(c,slug,uid),True)
    def attachment(slug,uid,public):
        with engine.connect() as c:
            r=get(c,slug,uid,public=public,blob=True)
            if r.kind!="pdf" or not r.data:raise HTTPException(404,"فایل پیدا نشد")
            return Response(r.data,media_type="application/octet-stream",headers={
                "Content-Disposition":f'attachment; filename="resource-{r.id}.pdf"',
                "X-Content-Type-Options":"nosniff","Cache-Control":"no-store"})
    @app.get("/api/resources/{slug}/{uid}/download")
    def download(slug:str,uid:str):return attachment(slug,uid,True)
    @app.get("/api/admin/resources/{slug}/{uid}/download",dependencies=auth)
    def admin_download(slug:str,uid:str):return attachment(slug,uid,False)
