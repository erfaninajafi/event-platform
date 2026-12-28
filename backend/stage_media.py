"""Private stage assets, published only while their stage is on the projector."""
import os
import secrets
import tempfile
from typing import Literal
from pathlib import Path
from fastapi import HTTPException, UploadFile, File
from fastapi.responses import FileResponse, Response
import stage_pdf
from sqlalchemy import Table, Column, ForeignKey, String, Integer, select, insert, update, delete, func

VIDEO_MAX=256*1024*1024
PDF_MAX=25*1024*1024
EVENT_MAX=2*1024*1024*1024
CHUNK=1024*1024
TYPES={"mp4":"video/mp4","webm":"video/webm","pdf":"application/pdf"}

def directory():
    root=Path(os.environ.get("STAGE_MEDIA_DIR","/var/lib/event-platform/stage-media"))
    root.mkdir(mode=0o700,parents=True,exist_ok=True)
    return root

def file_path(uid,kind):
    # The identifier and extension come exclusively from our database.
    if len(uid)!=32 or any(ch not in "0123456789abcdef" for ch in uid) or kind not in TYPES:
        raise HTTPException(404,"فایل یافت نشد")
    return directory()/(uid+"."+kind)

def public_media(c,table,slug,stage_id):
    row=c.execute(select(table).where(table.c.slug==slug,table.c.stage_id==stage_id)).first()
    if not row:return None
    return dict(id=row.media_id,kind=row.kind,url=f"/api/presentation/{slug}/stage-media/{row.media_id}")

def install(app,engine,meta,events,controls,auth):
    media=Table("event_stage_media",meta,
        Column("slug",ForeignKey("events.slug"),primary_key=True),
        Column("stage_id",String(48),primary_key=True),
        Column("media_id",String(32),nullable=False,unique=True),
        Column("kind",String(8),nullable=False),Column("filename",String(180),nullable=False),
        Column("size",Integer,nullable=False))
    def control_state(c,slug,lock=False):
        q=select(events.c.slug).where(events.c.slug==slug)
        if lock:q=q.with_for_update()
        if c.scalar(q) is None:raise HTTPException(404,"همایش پیدا نشد")
        return c.scalar(select(controls.c.state).where(controls.c.slug==slug)) or {}
    def check_stage(c,slug,stage_id,lock=False,editable=False):
        data=control_state(c,slug,lock)
        if not any(s["id"]==stage_id for s in data.get("stages",[])):
            raise HTTPException(404,"ابتدا بخش را در برنامه ذخیره کنید")
        if editable and data.get("active_id")==stage_id:
            raise HTTPException(409,"تا پایان اجرای بخش، فایل آن قابل تغییر نیست")
        return data
    def get(c,slug,stage):
        return c.execute(select(media).where(media.c.slug==slug,media.c.stage_id==stage)).first()
    def shape(r):
        return dict(stage_id=r.stage_id,id=r.media_id,kind=r.kind,filename=r.filename,size=r.size)
    def remove_file(path):
        # Best effort after the transaction; an unreferenced file cannot be served.
        try:path.unlink(missing_ok=True)
        except OSError:pass
    def send(row):
        path=file_path(row.media_id,row.kind)
        if not path.is_file():raise HTTPException(404,"فایل روی فضای ذخیره‌سازی یافت نشد")
        return FileResponse(path,media_type=TYPES[row.kind],filename=row.media_id+"."+row.kind,
                content_disposition_type="inline",headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"})
    @app.get("/api/admin/stage-media/{slug}",dependencies=auth)
    def listing(slug:str):
        with engine.connect() as c:
            data=control_state(c,slug)
            display=meta.tables["event_presentation"]
            projected=c.scalar(select(display.c.state).where(display.c.slug==slug)) or {}
            row=get(c,slug,data.get("active_id")) if data.get("active_id") else None
            shared=row.media_id if row and projected.get("mode")=="stage" and projected.get("media_id")==row.media_id else None
            return dict(items=[shape(r) for r in c.execute(select(media).where(media.c.slug==slug))],
                        active_id=data.get("active_id"),shared_media_id=shared,
                        video_max=VIDEO_MAX,pdf_max=PDF_MAX,event_max=EVENT_MAX)
    @app.post("/api/admin/stage-media/{slug}/{stage}/upload",dependencies=auth)
    def upload(slug:str,stage:str,file:UploadFile=File()):
        with engine.connect() as c:check_stage(c,slug,stage,editable=True)
        filename=(file.filename or "").replace("\\","/").rsplit("/",1)[-1]
        kind=filename.rsplit(".",1)[-1].lower() if "." in filename else ""
        if kind not in TYPES or len(filename)>180 or any(ord(x)<32 or ord(x)==127 for x in filename):
            raise HTTPException(422,"فقط MP4، WebM و PDF مجاز است")
        limit=PDF_MAX if kind=="pdf" else VIDEO_MAX
        uid=secrets.token_hex(16);dest=file_path(uid,kind);tmp=None;old_path=None;installed=False;committed=False
        try:
            head=file.file.read(16)
            valid=(kind=="pdf" and head.startswith(b"%PDF-")) or (kind=="mp4" and head[4:8]==b"ftyp") or (kind=="webm" and head.startswith(b"\x1a\x45\xdf\xa3"))
            if not valid:raise HTTPException(422,"ساختار اولیه فایل با نوع انتخاب‌شده مطابقت ندارد")
            size=len(head)
            if size>limit:raise HTTPException(413,"حجم فایل بیش از حد مجاز است")
            with tempfile.NamedTemporaryFile(dir=directory(),prefix=".upload-",delete=False) as out:
                tmp=Path(out.name);out.write(head)
                while True:
                    chunk=file.file.read(CHUNK)
                    if not chunk:break
                    size+=len(chunk)
                    if size>limit:raise HTTPException(413,"حجم فایل بیش از حد مجاز است")
                    out.write(chunk)
                out.flush();os.fsync(out.fileno())
            if kind=="pdf":
                with tmp.open("rb") as f:
                    f.seek(max(0,size-2048))
                    if b"%%EOF" not in f.read():raise HTTPException(422,"ساختار اولیه PDF معتبر نیست")
            with engine.begin() as c:
                check_stage(c,slug,stage,lock=True,editable=True)
                old=get(c,slug,stage)
                used=c.scalar(select(func.coalesce(func.sum(media.c.size),0)).where(media.c.slug==slug))
                if used-(old.size if old else 0)+size>EVENT_MAX:raise HTTPException(409,"ظرفیت فایل‌های ارائه این همایش تکمیل شده است")
                if old:old_path=file_path(old.media_id,old.kind)
                os.replace(tmp,dest);installed=True
                values=dict(media_id=uid,kind=kind,filename=filename,size=size)
                if old:c.execute(update(media).where(media.c.slug==slug,media.c.stage_id==stage).values(**values))
                else:c.execute(insert(media).values(slug=slug,stage_id=stage,**values))
                answer=shape(get(c,slug,stage))
            committed=True
            if old_path:remove_file(old_path)
            return answer
        except OSError:
            raise HTTPException(507,"ذخیره فایل ممکن نیست؛ فضای دیسک را بررسی کنید")
        finally:
            if tmp:remove_file(tmp)
            if installed and not committed:remove_file(dest)
    @app.post("/api/admin/stage-media/{slug}/{stage}/remove",dependencies=auth)
    def remove(slug:str,stage:str):
        old_path=None
        with engine.begin() as c:
            check_stage(c,slug,stage,lock=True,editable=True)
            row=get(c,slug,stage)
            if row:
                old_path=file_path(row.media_id,row.kind)
                c.execute(delete(media).where(media.c.slug==slug,media.c.stage_id==stage))
        if old_path:remove_file(old_path)
        return dict(removed=True)
    @app.post("/api/admin/stage-media/{slug}/{stage}/{action}",dependencies=auth)
    def share(slug:str,stage:str,action:Literal["share","hide"]):
        with engine.begin() as c:
            data=check_stage(c,slug,stage,lock=True)
            if data.get("active_id")!=stage:
                raise HTTPException(409,"ابتدا همین بخش را شروع کنید")
            if data.get("break_started_at") is not None and action=="share":
                raise HTTPException(409,"برای اشتراک فایل ابتدا استراحت را پایان دهید")
            row=get(c,slug,stage)
            if not row:
                raise HTTPException(404,"فایل ارائه این بخش یافت نشد")
            display=meta.tables["event_presentation"]
            old=c.scalar(select(display.c.state).where(display.c.slug==slug))
            if action=="hide" and (not old or old.get("mode")!="stage" or old.get("media_id")!=row.media_id):
                return dict(shared=False)
            if action=="share" and not file_path(row.media_id,row.kind).is_file():
                raise HTTPException(404,"فایل در فضای ذخیره‌سازی پیدا نشد؛ آن را دوباره بارگذاری کنید")
            if action=="share" and old and old.get("mode")=="stage" and old.get("media_id")==row.media_id:
                return dict(shared=True)
            projected=dict(revision=(old["revision"] if old else 0)+1,mode="stage",run_id="",
                           media_id=row.media_id if action=="share" else "")
            if old is None:
                c.execute(insert(display).values(slug=slug,state=projected))
            else:
                c.execute(update(display).where(display.c.slug==slug).values(state=projected))
        return dict(shared=action=="share")

    def preview_row(slug:str,stage:str):
        with engine.connect() as c:
            check_stage(c,slug,stage);row=get(c,slug,stage)
            if not row:raise HTTPException(404,"فایل یافت نشد")
        return row
    def projection_row(slug:str,uid:str):
        with engine.connect() as c:
            data=control_state(c,slug)
            display=meta.tables["event_presentation"]
            state=c.scalar(select(display.c.state).where(display.c.slug==slug)) or {}
            if state.get("mode")!="stage" or state.get("media_id")!=uid or not data.get("active_id") or data.get("break_started_at") is not None:
                raise HTTPException(404,"فایل در حال نمایش نیست")
            row=get(c,slug,data["active_id"])
            if not row or row.media_id!=uid:raise HTTPException(404,"فایل در حال نمایش نیست")
        return row

    def pdf_path(row):
        if row.kind!="pdf":raise HTTPException(404,"منبع PDF نیست")
        path=file_path(row.media_id,row.kind)
        if not path.is_file():raise HTTPException(404,"فایل یافت نشد")
        return path

    def page_response(row,number):
        return Response(stage_pdf.render(pdf_path(row),number),media_type="image/png",
                        headers={"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"})

    @app.api_route("/api/admin/stage-media/{slug}/{stage}/preview",methods=["GET","HEAD"],dependencies=auth)
    def preview(slug:str,stage:str):
        return send(preview_row(slug,stage))
    @app.get("/api/admin/stage-media/{slug}/{stage}/preview/pdf-info",dependencies=auth)
    def preview_pdf_info(slug:str,stage:str):
        return stage_pdf.info(pdf_path(preview_row(slug,stage)))
    @app.get("/api/admin/stage-media/{slug}/{stage}/preview/pdf-page/{number}",dependencies=auth)
    def preview_pdf_page(slug:str,stage:str,number:int):
        return page_response(preview_row(slug,stage),number)
    @app.api_route("/api/presentation/{slug}/stage-media/{uid}",methods=["GET","HEAD"])
    def projection(slug:str,uid:str):
        return send(projection_row(slug,uid))
    @app.get("/api/presentation/{slug}/stage-media/{uid}/pdf-info")
    def projection_pdf_info(slug:str,uid:str):
        return stage_pdf.info(pdf_path(projection_row(slug,uid)))
    @app.get("/api/presentation/{slug}/stage-media/{uid}/pdf-page/{number}")
    def projection_pdf_page(slug:str,uid:str,number:int):
        return page_response(projection_row(slug,uid),number)
