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
    registration_fee_toman:int|None=Field(default=None,ge=1,le=1_000_000_000,strict=True)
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
def qr(slug:str,live:bool=False):
    event(slug)
    out=io.BytesIO()
    qrcode.make(origin+'/join/'+slug).save(out,format='PNG')
    return Response(out.getvalue(),media_type='image/png')
class Registration(BaseModel):
    id:str=Field(pattern='^[a-f0-9]{32}$')
    event:str
    role:str
    data:dict[str,str]
    consent:bool
REGISTRATION_KIND='درخواست ثبت‌نام'
RESERVATION_KIND='درخواست رزرو ثبت‌نام مدرسه عالی کیفیت'
ORG_DEPLOYMENT_KIND='درخواست استقرار نظام استاد–شاگردی در سازمان'
ORG_TRAINING_KIND='ثبت‌نام کارکنان در مدرسه عالی کیفیت'
LEGACY_ORG_TRAINING_KIND='درخواست آموزش کارکنان با رویکرد نظام استاد–شاگردی'
# Keep phase-one payment data and receipt handling, but prohibit new
# payment requests until the ExAcd gateway integration is verified.
ONLINE_REGISTRATION_ENABLED=False
SPECIAL_REQUEST_ROLES={RESERVATION_KIND:'individual',ORG_DEPLOYMENT_KIND:'organization',ORG_TRAINING_KIND:'organization',LEGACY_ORG_TRAINING_KIND:'organization'}
PAYMENT_PENDING='awaiting_gateway'
DIGITS=str.maketrans('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩','01234567890123456789')

def valid_national_id(value:str)->bool:
    if not re.fullmatch(r'[0-9]{10}',value) or len(set(value))==1:return False
    remainder=sum(int(value[i])*(10-i) for i in range(9))%11
    return int(value[9])==(remainder if remainder<2 else 11-remainder)

def registration_result(code,data):
    if data.get('payment_status')==PAYMENT_PENDING:
        return dict(code=code,amount_toman=int(data['payment_amount_toman']),payment_status=PAYMENT_PENDING)
    return code

fields={'individual':'national_id job company position source','organization':'company area position source','teacher':'expertise','institute':'company area position cooperation'}
@app.post('/api/register')
def register(payload:str=Form(),cv:UploadFile|None=File(None)):
    try:d=Registration.model_validate_json(payload)
    except ValueError:raise HTTPException(422,'فرم معتبر نیست')
    info=event(d.event)
    if not info['active'] or not d.consent or d.role not in fields:raise HTTPException(422,'امکان ثبت وجود ندارد')
    allowed=set(fields[d.role].split()+['name','mobile','email','kind','message'])
    data={k:v.strip() for k,v in d.data.items() if k in allowed}
    data['mobile']=data.get('mobile','').translate(DIGITS)
    if d.role=='individual':
        data['national_id']=data.get('national_id','').translate(DIGITS)
        if not valid_national_id(data['national_id']):raise HTTPException(422,'کد ملی معتبر ۱۰ رقمی وارد کنید')
        if not data.get('company'):raise HTTPException(422,'نام سازمان یا مؤسسه الزامی است')
    kind=data.get('kind')
    if kind in SPECIAL_REQUEST_ROLES and SPECIAL_REQUEST_ROLES[kind]!=d.role:raise HTTPException(422,'نوع درخواست با نقش انتخاب‌شده مطابقت ندارد')
    if kind in (ORG_TRAINING_KIND,LEGACY_ORG_TRAINING_KIND) and not data.get('message'):raise HTTPException(422,'لطفاً تعداد فراگیران مدنظر را در شرح درخواست وارد کنید')
    paid_request=kind==REGISTRATION_KIND
    if paid_request and d.role!='individual':raise HTTPException(422,'این نوع ثبت‌نام مخصوص فراگیر حقیقی است')
    need=['name','kind']+{'individual':['national_id','company'],'teacher':['expertise'],'organization':['company','position','area'],'institute':['company','position','area','cooperation']}[d.role]
    if any(not data.get(k) for k in need) or not re.fullmatch('09[0-9]{9}',data['mobile']) or any(len(v)>1600 for v in data.values()) or (data.get('email') and not re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+',data['email'])):raise HTTPException(422,'فیلدهای الزامی، ایمیل و شماره همراه را بررسی کنید')
    blob=cv.file.read(2097153) if cv else None
    if cv and (d.role!='teacher' or not blob.startswith(b'%PDF-') or len(blob)>2097152):raise HTTPException(422,'رزومه PDF معتبر نیست')
    with engine.begin() as c:
        existing=c.execute(select(records.c.code,records.c.event,records.c.role,records.c.data).where(records.c.id==d.id)).first()
        if existing:
            if existing.event!=d.event or existing.role!=d.role or existing.data.get('kind')!=data.get('kind'):
                raise HTTPException(409,'شناسه درخواست با اطلاعات ثبت‌شده مطابقت ندارد')
            return registration_result(existing.code,existing.data)
        if paid_request:
            if not ONLINE_REGISTRATION_ENABLED:raise HTTPException(422,'ثبت‌نام پرداختی در حال حاضر فعال نیست')
            amount=info.get('registration_fee_toman')
            if not isinstance(amount,int) or isinstance(amount,bool) or amount<1:raise HTTPException(422,'مبلغ ثبت‌نام هنوز تعیین نشده است')
            data.update(payment_amount_toman=str(amount),payment_status=PAYMENT_PENDING)
        code='QS-'+secrets.token_hex(5).upper()
        c.execute(insert(records).values(id=d.id,code=code,event=d.event,role=d.role,data=dict(**data,consent=True),created=dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds'),state='جدید',note='',delivery='payment_pending' if paid_request else 'pending',tries=0,due=0,logs=[],cv=blob))
        return registration_result(code,data)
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
    keys=['code','event','role','created','state','delivery','note','name','mobile','email','company','area','position','job','source','expertise','cooperation','kind','message','consent','national_id','payment_amount_toman','payment_status']
    rows=[['کد','همایش','مخاطب','زمان UTC','وضعیت','ارسال','یادداشت','نام','موبایل','ایمیل','سازمان','فعالیت','سمت','شغل','آشنایی','تخصص','همکاری','ارتباط','شرح','رضایت','کد ملی','مبلغ ثبت‌نام (تومان)','وضعیت پرداخت']]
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

# Custom questionnaires and live sessions are independent of registration exports.
from sqlalchemy.exc import IntegrityError
from typing import Literal
studio=Table('studio',meta,C('slug',ForeignKey('events.slug'),primary_key=True),C('draft',JSON),C('current',String(24)),C('live',String(24)))
live_drafts=Table('live_drafts',meta,C('slug',ForeignKey('events.slug'),primary_key=True),C('draft',JSON))
runs=Table('runs',meta,C('id',String(24),primary_key=True),C('slug',String(80),index=True),C('mode',String(8)),C('started',String(32)),C('config',JSON))
answers=Table('answers',meta,C('run',ForeignKey('runs.id'),primary_key=True),C('device',String(32),primary_key=True),C('at',String(32)),C('role',String(100)),C('values_json',JSON))
class Question(BaseModel):
    id:str=Field(pattern='^[a-z0-9-]{1,48}$')
    title:str=Field(min_length=1,max_length=500)
    type:Literal['text','long','radio','check','select','score','yes']
    options:list[str]=Field(default=[],max_length=40)
    style:Literal['card','plain','line']='card'
    required:bool=True
    role:str=''
    hint:str=Field(default='',max_length=400)
class Design(BaseModel):
    intro:bool=True
    roleStyle:Literal['list','grid']='list'
    nextLabel:str=Field(default='ادامه',min_length=1,max_length=90)
    backLabel:str=Field(default='بازگشت',min_length=1,max_length=90)
    start:str=Field(min_length=1,max_length=90)
    roleTitle:str=Field(min_length=1,max_length=150)
    roles:list[str]=Field(max_length=20)
    end:str=Field(min_length=1,max_length=300)
    questions:list[Question]=Field(min_length=1,max_length=80)
    submit:str=Field(min_length=1,max_length=90)
    def validate_path(self):
        def valid(items):
            return len(set(items))==len(items) and all(x.strip() and len(x)<=100 for x in items)
        if not valid(self.roles) or len({q.id for q in self.questions})!=len(self.questions):raise HTTPException(422,'نقش یا شناسه تکراری است')
        for q in self.questions:
            if not q.title.strip() or (q.role and q.role not in self.roles):raise HTTPException(422,'عنوان یا نقش سؤال را بررسی کنید')
            if q.type in ['radio','check','select'] and (len(q.options)<2 or not valid(q.options)):raise HTTPException(422,'هر سؤال انتخابی به حداقل دو گزینه متفاوت نیاز دارد')
def now():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec='milliseconds')
@app.get('/api/admin/studio/{slug}',dependencies=auth)
def read_design(slug:str,mode:Literal['form','live']='form'):
    event(slug)
    with engine.connect() as c:
        row=c.execute(select(studio).where(studio.c.slug==slug)).first()
        history=c.execute(select(runs).where(runs.c.slug==slug,runs.c.mode==mode).order_by(runs.c.started.desc())).all()
        data=dict(row._mapping) if row else {}
        if mode=='live':
            # Keep former run snapshots; never import registration questions.
            data['draft']=c.scalar(select(live_drafts.c.draft).where(live_drafts.c.slug==slug))
            if data['draft'] is None and history:
                latest=history[0].config
                data['draft']={**latest,'roles':[],'intro':False,'questions':[dict(q,role='') for q in latest['questions']]}
        return dict(**data,history=[dict(id=r.id,mode=r.mode,started=r.started,title=r.config['questions'][0]['title']) for r in history])
@app.post('/api/admin/studio/{slug}/{action}',dependencies=auth)
def publish(slug:str,action:Literal['save','publish','reset','open','close'],design:dict|None=None,qid:str='',mode:Literal['form','live']|None=None):
    mode=mode or ('live' if action in ('open','close') else 'form')
    if (action in ('open','close') and mode!='live') or (action in ('publish','reset') and mode!='form'):
        raise HTTPException(422,'عملیات برای این بخش مجاز نیست')
    with engine.begin() as c:
        if not c.scalar(select(events.c.slug).where(events.c.slug==slug).with_for_update()):raise HTTPException(404)
        key=studio.c.slug==slug
        if not c.scalar(select(studio.c.slug).where(key)):c.execute(insert(studio).values(slug=slug))
        if action in ('reset','close'):
            c.execute(update(studio).where(key).values(**{'current' if action=='reset' else 'live':None}))
            return True
        if not design:raise HTTPException(422)
        if mode=='live':
            if not isinstance(design.get('questions'),list) or not all(isinstance(q,dict) for q in design['questions']):raise HTTPException(422,'سؤال نامعتبر است')
            design={**design,'intro':False,'roles':[],'questions':[dict(q,role='') for q in design['questions']]}
        try:design=Design.model_validate(design)
        except ValueError:raise HTTPException(422,"فیلدهای خالی یا نامعتبر را بررسی کنید")
        design.validate_path()
        config=design.model_dump()
        if mode=='live':
            if c.scalar(select(live_drafts.c.slug).where(live_drafts.c.slug==slug)):
                c.execute(update(live_drafts).where(live_drafts.c.slug==slug).values(draft=config))
            else:
                c.execute(insert(live_drafts).values(slug=slug,draft=config))
        else:
            c.execute(update(studio).where(key).values(draft=config))
        if action=='save':return True
        live=action=='open'
        if live:
            qs=[q for q in config['questions'] if q['id']==qid]
            if not qs:raise HTTPException(422,'سؤال پیدا نشد')
            config=dict(config,questions=[dict(qs[0],role='',required=True)],roles=[],intro=False,end='پاسخ شما ثبت شد. منتظر سؤال بعدی بمانید.')
        elif any(not any(not q.role or q.role==r for q in design.questions) for r in design.roles or ['']):
            raise HTTPException(422,'برای هر مسیر حداقل یک سؤال قرار دهید')
        uid=secrets.token_hex(12)
        c.execute(insert(runs).values(id=uid,slug=slug,mode='live' if live else 'form',started=now(),config=config))
        c.execute(update(studio).where(key).values(**{'live' if live else 'current':uid}))
        return uid
@app.get('/api/path/{slug}/{mode}')
def path(slug:str,mode:Literal['live','form']):
    info=event(slug)
    with engine.connect() as c:
        uid=c.scalar(select(studio.c.live if mode=='live' else studio.c.current).where(studio.c.slug==slug))
        if not uid or (mode=='form' and not info['active']):return None
        config=c.scalar(select(runs.c.config).where(runs.c.id==uid))
        if mode=='live':
            config=anonymous_config(config)
        return dict(id=uid,config=config)
def anonymous_config(config):
    # Older saved live rounds may contain role-based settings; keep history in
    # storage but never require identity or role from live participants.
    return dict(config,roles=[],intro=False,questions=[dict(q,role='') for q in config['questions']])
class Submission(BaseModel):
    device:str=Field(pattern='^[a-f0-9]{32}$')
    role:str=Field(default='',max_length=100)
    answers:dict[str,str|list[str]]
@app.post('/api/respond/{uid}')
def respond(uid:str,d:Submission):
    with engine.begin() as c:
        r=c.execute(select(runs).where(runs.c.id==uid)).first()
        if not r:raise HTTPException(404)
        info=c.scalar(select(events.c.info).where(events.c.slug==r.slug).with_for_update(read=True))
        if r.mode=='form' and not info['active']:raise HTTPException(409,'پذیرش بسته است')
        active=c.scalar(select(studio.c.live if r.mode=='live' else studio.c.current).where(studio.c.slug==r.slug).with_for_update(read=True))
        if active!=uid:raise HTTPException(409,'این نوبت بسته شده است. صفحه را تازه کنید.')
        config=anonymous_config(r.config) if r.mode=='live' else r.config
        if d.role not in (config['roles'] or ['']):raise HTTPException(422,'نقش معتبر نیست')
        clean={}
        for q in config['questions']:
            if q['role'] and q['role']!=d.role:continue
            val=d.answers.get(q['id'])
            if isinstance(val,str):val=val.strip()
            if not val and not q['required']:continue
            t=q['type']
            opts={'yes':['بله','خیر'],'score':list('۱۲۳۴۵')}.get(t,q['options'])
            valid=isinstance(val,str) and bool(val) and (len(val)<=(2000 if t=='long' else 250) if t in ['text','long'] else val in opts)
            if t=='check':valid=isinstance(val,list) and bool(val) and len(set(val))==len(val) and set(val)<=set(opts)
            if not valid:raise HTTPException(422,'پاسخ را بررسی کنید — '+q['title'])
            clean[q['id']]=val
        try:c.execute(insert(answers).values(run=uid,device=d.device,role=d.role,at=now(),values_json=clean))
        except IntegrityError:raise HTTPException(409,'پاسخ این مرورگر قبلاً ثبت شده است.')
    return True
@app.get('/api/admin/results/{uid}',dependencies=auth)
def results(uid:str):
    with engine.connect() as c:
        run=c.execute(select(runs).where(runs.c.id==uid)).first()
        if not run:raise HTTPException(404)
        config=anonymous_config(run.config) if run.mode=='live' else run.config
        return dict(config=config,rows=[dict(at=r.at,role='' if run.mode=='live' else r.role,answers=r.values_json) for r in c.execute(select(answers).where(answers.c.run==uid).order_by(answers.c.at.desc()))])


# V4.6: additive run-of-show control table and private routes.
from event_control import install as install_event_control
install_event_control(app, engine, meta, events, auth)


# V4.9: moderated question queue (registered before the presentation integration).
from panel_questions import install as install_panel_questions
install_panel_questions(app, engine, meta, events, auth)

# V5.0: independent workshop state, snapshot runs and responses.
from workshops import install as install_workshops
install_workshops(app, engine, meta, events, auth)

# V5.1: independent event evaluation.
from evaluation import install as install_evaluation
install_evaluation(app, engine, meta, events, auth)

# V5.2: resource library and explicit publication.
from resources import install as install_resources
install_resources(app, engine, meta, events, auth)

# V5.3: reception roster and independently gated self-reporting.
from attendance import install as install_attendance
install_attendance(app, engine, meta, events, auth)

# V4.7: private display selection and public projector projection.
from presentation import install as install_presentation
install_presentation(app, engine, meta, events, studio, runs, answers, auth, origin, anonymous_config)
