import os,re,secrets,io,csv,time,datetime as dt
from urllib.parse import urlsplit
import httpx,qrcode,openpyxl
from sqlalchemy import (create_engine,MetaData,Table,Column as C,String,Integer,Text,JSON,LargeBinary,ForeignKey,select,update,insert,URL)
from fastapi import FastAPI,HTTPException,Request,Response,Depends,UploadFile,File,Form
from itsdangerous import URLSafeTimedSerializer,BadData
from pydantic import BaseModel,Field
from contextlib import asynccontextmanager

env=os.environ
engine=create_engine(env.get('TEST_DB') or URL.create('mysql+pymysql',username='events',password=env.get('MYSQL_PASSWORD'),host='db',database='events',query={'charset':'utf8mb4'}),pool_pre_ping=True)
meta=MetaData()
events=Table('events',meta,C('slug',String(80),primary_key=True),C('info',JSON),C('endpoint',Text))
records=Table('registrations',meta,C('id',String(36),primary_key=True),C('code',String(16),unique=True),C('event',ForeignKey('events.slug'),index=True),C('created',String(30)),C('role',String(25)),C('data',JSON),C('state',String(40)),C('note',Text),C('delivery',String(20)),C('tries',Integer),C('due',Integer),C('logs',JSON),C('cv',LargeBinary(2097152)))
app_secret=env['SESSION_SECRET']
sign=URLSafeTimedSerializer(app_secret)
origin=env['PUBLIC_URL'].rstrip('/')
class Event(BaseModel):
    slug:str=Field(pattern='^[a-z0-9-]{1,70}$')
    title:str=Field(min_length=1,max_length=100)
    organizer:str='انجمن مدیریت کیفیت ایران'
    partner:str='این همایش با همکاری گروه کارشناسان ایران برگزار می‌شود.'
    slogan:str='از دانستن تا توانستن'
    description:str='توسعه شایستگی‌های حرفه‌ای با یادگیری در محیط کار'
    color:str=Field(default='#043536',pattern='^#[0-9a-fA-F]{6}$')
    logo:str=Field(default='',pattern=r'^(https://[^ ]+)?$')
    active:bool=True
    endpoint:str=''
def save(c,e):
    if e.endpoint:
        u=urlsplit(e.endpoint)
        if u.scheme!='https' or not u.hostname or u.hostname!=env.get('EXACD_HOST') or u.username or u.password or u.port not in (443,None) or u.fragment:
            raise HTTPException(422,'دامنه مجاز HTTPS را در EXACD_HOST تنظیم کنید')
    obj=dict(info=e.model_dump(exclude={'endpoint'}),endpoint=e.endpoint)
    if c.scalar(select(events.c.slug).where(events.c.slug==e.slug)):
        c.execute(update(events).where(events.c.slug==e.slug).values(**obj))
    else:c.execute(insert(events).values(slug=e.slug,**obj))
@asynccontextmanager
async def startup(app):
    meta.create_all(engine)
    with engine.begin() as c:
        if not c.scalar(select(events.c.slug).limit(1)):save(c,Event(slug='quality-school',title='مدرسه عالی کیفیت'))
    yield
app=FastAPI(lifespan=startup,docs_url=None,redoc_url=None,openapi_url=None)
def admin(request:Request):
    try:
        if sign.loads(request.cookies.get('session',''),max_age=28800)=='admin':return
    except BadData:pass
    raise HTTPException(401,'ورود لازم است')
auth=[Depends(admin)]
@app.middleware('http')
async def guard(req,call_next):
    if req.method=='POST' and req.headers.get('x-event')!='1':return Response(status_code=403)
    ans=await call_next(req)
    ans.headers['Cache-Control']='no-store'
    return ans
@app.post('/api/login')
def login(d:dict,res:Response):
    if not secrets.compare_digest(str(d.get('password','')).encode(),env['ADMIN_PASSWORD'].encode()):raise HTTPException(401,'رمز نادرست است')
    res.set_cookie('session',sign.dumps('admin'),httponly=True,secure=origin.startswith('https:'),samesite='strict',max_age=28800)
    return True
@app.post('/api/logout')
def logout(res:Response):
    res.delete_cookie('session')
    return True
@app.get('/api/event/{slug}')
def event(slug:str):
    with engine.connect() as c:
        info=c.scalar(select(events.c.info).where(events.c.slug==slug))
        if not info:raise HTTPException(404,'همایش پیدا نشد')
        return info
@app.get('/api/admin/events',dependencies=auth)
def listing():
    with engine.connect() as c:return [dict(**r.info,endpoint=r.endpoint) for r in c.execute(select(events))]
@app.post('/api/admin/events',dependencies=auth)
def edit(e:Event):
    with engine.begin() as c:save(c,e)
    return True
@app.get('/api/admin/qr/{slug}',dependencies=auth)
def qr(slug:str):
    event(slug)
    out=io.BytesIO()
    qrcode.make(origin+'/e/'+slug).save(out,format='PNG')
    return Response(out.getvalue(),media_type='image/png')
class Registration(BaseModel):
    id:str=Field(pattern='^[a-f0-9]{32}$')
    event:str
    role:str
    data:dict[str,str]
    consent:bool
fields={'individual':'job company position source','organization':'company area position source','teacher':'expertise','institute':'company area position cooperation'}
@app.post('/api/register')
def register(payload:str=Form(),cv:UploadFile|None=File(None)):
    try:d=Registration.model_validate_json(payload)
    except ValueError:raise HTTPException(422,'فرم معتبر نیست')
    info=event(d.event)
    if not info['active'] or not d.consent or d.role not in fields:raise HTTPException(422,'امکان ثبت وجود ندارد')
    allowed=set(fields[d.role].split()+['name','mobile','email','kind','message'])
    data={k:v.strip() for k,v in d.data.items() if k in allowed}
    data['mobile']=data.get('mobile','').translate(str.maketrans('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩','01234567890123456789'))
    need=['name','kind']+{'individual':[],'teacher':['expertise'],'organization':['company','position','area'],'institute':['company','position','area','cooperation']}[d.role]
    if any(not data.get(k) for k in need) or not re.fullmatch('09[0-9]{9}',data['mobile']) or any(len(v)>1600 for v in data.values()) or (data.get('email') and not re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+',data['email'])):raise HTTPException(422,'فیلدهای الزامی، ایمیل و شماره همراه را بررسی کنید')
    blob=cv.file.read(2097153) if cv else None
    if cv and (d.role!='teacher' or not blob.startswith(b'%PDF-') or len(blob)>2097152):raise HTTPException(422,'رزومه PDF معتبر نیست')
    with engine.begin() as c:
        existing=c.scalar(select(records.c.code).where(records.c.id==d.id))
        if existing:return existing
        code='QS-'+secrets.token_hex(5).upper()
        c.execute(insert(records).values(id=d.id,code=code,event=d.event,role=d.role,data=dict(**data,consent=True),created=dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds'),state='جدید',note='',delivery='pending',tries=0,due=0,logs=[],cv=blob))
        return code
cols=[v for v in records.c if v.name!='cv']
@app.get('/api/admin/records',dependencies=auth)
def all_records():
    with engine.connect() as c:return [dict(r._mapping) for r in c.execute(select(*cols,records.c.cv.is_not(None).label('resume')).order_by(records.c.created.desc()))]
@app.get('/api/admin/cv/{uid}',dependencies=auth)
def resume(uid:str):
    with engine.connect() as c:b=c.scalar(select(records.c.cv).where(records.c.id==uid))
    if not b:raise HTTPException(404)
    return Response(b,headers={'Content-Disposition':'attachment; filename=resume.pdf'},media_type='application/octet-stream')
@app.post('/api/admin/record/{uid}',dependencies=auth)
def modify(uid:str,d:dict):
    q=records.c.id==uid
    with engine.begin() as c:
        if d.get('retry'):
            c.execute(update(records).where(q,records.c.delivery=='failed').values(delivery='pending',tries=0,due=0))
        else:c.execute(update(records).where(q).values(state=str(d['state'])[:40],note=str(d['note'])[:5000]))
    return True
@app.post('/api/admin/export',dependencies=auth)
def export(d:dict):
    keys=['code','event','role','created','state','delivery','note','name','mobile','email','company','area','position','job','source','expertise','cooperation','kind','message','consent']
    rows=[['کد','همایش','مخاطب','زمان UTC','وضعیت','ارسال','یادداشت','نام','موبایل','ایمیل','سازمان','فعالیت','سمت','شغل','آشنایی','تخصص','همکاری','ارتباط','شرح','رضایت']]
    with engine.connect() as c:
        for record in c.execute(select(*cols).where(records.c.id.in_(d['ids']))):
            obj={**record._mapping,**record.data}
            rows.append([("'" if str(obj.get(k,'')).lstrip().startswith(('=','+','-','@')) else '')+str(obj.get(k,'')) for k in keys])
    if d.get('csv'):
        out=io.StringIO();csv.writer(out).writerows(rows)
        return Response(out.getvalue().encode('utf-8-sig'),media_type='text/csv')
    book=openpyxl.Workbook();book.active.sheet_view.rightToLeft=True
    for row in rows:book.active.append(row)
    buf=io.BytesIO();book.save(buf)
    return Response(buf.getvalue(),media_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
