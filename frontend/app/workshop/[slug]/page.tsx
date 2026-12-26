'use client'
import {useParams} from 'next/navigation'
import {useEffect,useRef,useState} from 'react'
import {api,deviceId,readLocal,writeLocal} from '../../common'
import {Box} from '../../questionnaire'

type Q={id:string,title:string,type:string,options:string[],required:boolean,style:string,hint:string}
type Sheet={role:string,title:string,questions:Q[]}
type Run={id:string,title:string,started_at:number,duration_minutes:number,config:{title:string,forms:Sheet[]}}
type Value=string|string[]
const roles:Record<string,string>={individual:'فراگیر',organization:'نماینده سازمان',teacher:'استاد یا خبره'}
const filled=(v:Value|undefined)=>Array.isArray(v)?v.length>0:!!v?.trim()

function WorkshopForm({slug,run,enabled,connected}:{slug:string,run:Run,enabled:boolean,connected:boolean}){
 const [role,R]=useState(''),[answers,A]=useState<Record<string,Value>>({}),[consent,C]=useState(false),[name,N]=useState(''),[mobile,M]=useState(''),[done,D]=useState(false),[busy,B]=useState(false),[error,E]=useState('')
 const device=useRef(''),sending=useRef(false)
 useEffect(()=>{D(!!readLocal('workshop-sent-'+run.id))},[run.id])
 const form=run.config.forms.find(f=>f.role===role)
 const complete=form?.questions.filter(q=>filled(answers[q.id])).length||0
 const missing=form?.questions.some(q=>q.required&&!filled(answers[q.id]))
 function reset(){if(sending.current)return;if(Object.keys(answers).length&&!confirm('پاسخ‌های فعلی پاک و مسیر عوض شود؟'))return;R('');A({});E('')}
 async function submit(){
  if(!enabled||!connected||!form||missing||sending.current)return
  sending.current=true;B(true);E('')
  try{
   if(!device.current){device.current=readLocal('workshop-device-'+run.id)||deviceId();writeLocal('workshop-device-'+run.id,device.current)}
   await api('workshop/'+encodeURIComponent(slug)+'/'+run.id+'/submit',{role,answers,device:device.current,consent,name:consent?name:'',mobile:consent?mobile:''})
   writeLocal('workshop-sent-'+run.id,'1');D(true);N('');M('')
  }catch(e:any){
   if(e.message==='پاسخ این مرورگر قبلاً ثبت شده است.'){writeLocal('workshop-sent-'+run.id,'1');D(true)}
   else E(e.message)
  }finally{sending.current=false;B(false)}
 }
 if(done)return <main className="workshop-form"><div className="success-mark" aria-hidden="true">✓</div><h1>برگه کارگاهی شما ثبت شد</h1><p>از مشارکت شما سپاسگزاریم.</p><a className="workshop-back" href={'/join/'+encodeURIComponent(slug)}>بازگشت به درگاه مشارکت نشست</a></main>
 if(!enabled)return <main className="workshop-form"><h1>پذیرش این نوبت کارگاه پایان یافته است</h1><a className="workshop-back" href={'/join/'+encodeURIComponent(slug)}>بازگشت به نشست</a></main>
 return <main className="workshop-form">
  {!form?<><h1>برگه کارگاهی مناسب خود را انتخاب کنید</h1><p>می‌توانید فعالیت را به‌صورت فردی یا گروهی تکمیل کنید.</p>
   <div className="workshop-role-grid">{run.config.forms.map(f=><button type="button" className="workshop-role" key={f.role} disabled={!connected} onClick={()=>R(f.role)}><strong>{roles[f.role]}</strong><span>{f.title}</span><span aria-hidden="true">←</span></button>)}</div>
  </>:<>
   <button type="button" className="back" onClick={reset} disabled={busy}>تغییر مسیر</button>
   <h1>{form.title}</h1>
   <p className="workshop-progress">{complete.toLocaleString('fa-IR')} از {form.questions.length.toLocaleString('fa-IR')} پاسخ تکمیل شده</p>
   <progress aria-label="پیشرفت تکمیل برگه" value={complete} max={form.questions.length}/>
   <form onSubmit={e=>{e.preventDefault();submit()}}>
    {form.questions.map(q=><Box key={q.id} q={q} value={answers[q.id]} set={v=>{if(!busy){A(a=>({...a,[q.id]:v}));E('')}}}/>)}
    <section className="workshop-contact">
     <h2>پیگیری پس از نشست (اختیاری)</h2>
     <label className="workshop-consent"><input type="checkbox" checked={consent} disabled={busy} onChange={e=>{C(e.target.checked);if(!e.target.checked){N('');M('')}}}/> مایلم تیم پذیرش و توسعه بازار با من درباره این برگه کارگاهی تماس بگیرد.</label>
     {consent&&<><label>نام و نام خانوادگی<input value={name} onChange={e=>N(e.target.value)} disabled={busy} required maxLength={120} autoComplete="name"/></label><label>شماره همراه<input value={mobile} onChange={e=>M(e.target.value)} disabled={busy} required inputMode="tel" dir="ltr" maxLength={20} autoComplete="tel"/></label></>}
     <p>بدون رضایت، اطلاعات تماس ثبت نمی‌شود. پاسخ‌ها صرفاً برای بررسی خصوصی مدیران نشست ذخیره می‌شوند.</p>
    </section>
    {error&&<p role="alert">{error}</p>}
    <button className="gold" disabled={!connected||!enabled||busy||!!missing||consent&&(!name.trim()||!mobile.trim())}>{busy?'در حال ثبت…':'ثبت برگه کارگاهی'}</button>
   </form>
  </>}
 </main>
}

export default function WorkshopPage(){
 const {slug}=useParams<{slug:string}>()
 const [data,D]=useState<{run:Run|null,server_time:number}>(),[last,L]=useState<Run>(),[error,E]=useState(false)
 useEffect(()=>{
  let alive=true,t:ReturnType<typeof setTimeout>
  D(undefined);L(undefined);E(false)
  async function poll(){
   try{const x=await api('workshop/'+encodeURIComponent(slug));if(alive){D(x);if(x.run)L(x.run);E(false)}}
   catch{if(alive)E(true)}finally{if(alive)t=setTimeout(poll,2600)}
  }
  poll();return()=>{alive=false;clearTimeout(t)}
 },[slug])
 const run=data?.run||last
 return <div className="public workshop-public">
  <header className="workshop-header"><a href={'/join/'+encodeURIComponent(slug)}>→ بازگشت به نشست</a><strong>{run?.title||'کارگاه نشست'}</strong></header>
  {error&&<div className="audience-offline" role="alert">ارتباط قطع شده؛ در حال تلاش مجدد…</div>}
  {run?<WorkshopForm key={run.id} slug={slug} run={run} enabled={data?.run?.id===run.id} connected={!error}/>:<main className="workshop-form"><h1>{data?'کارگاه در حال حاضر فعال نیست':error?'منتظر اتصال باشید':'در حال دریافت کارگاه…'}</h1><p>با آغاز کارگاه، برگه‌های کارگاهی در همین صفحه در دسترس خواهند بود.</p></main>}
 </div>
}
