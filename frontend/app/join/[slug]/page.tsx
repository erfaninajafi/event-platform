'use client'
import {useParams} from 'next/navigation'
import {useEffect,useState} from 'react'
import {api} from '../../common'
import {Path} from '../../questionnaire'
import AudienceQuestions from '../../AudienceQuestions'

type Audience={event:{title:string,organizer:string,partner:string,slogan:string,description:string,color:string,logo:string,active:boolean},registration_open:boolean,qa_open:boolean,attendance_open:boolean,resources_available:boolean,evaluation:{id:string,title:string}|null,workshop:{id:string,title:string,duration_minutes:number}|null,run:{id:string,config:any}|null}

export default function AudiencePage(){
 const {slug}=useParams<{slug:string}>()
 const [data,D]=useState<Audience>(),[error,E]=useState(false),[retry,R]=useState(0)
 useEffect(()=>{
  let alive=true, timer:ReturnType<typeof setTimeout>
  async function poll(){
   try{
    const next:Audience=await api('audience/'+encodeURIComponent(slug))
    if(alive){D(next);E(false)}
   }catch{if(alive)E(true)}
   finally{if(alive)timer=setTimeout(poll,2500)}
  }
  poll()
  return()=>{alive=false;clearTimeout(timer)}
 },[slug,retry])
 useEffect(()=>{D(undefined);E(false)},[slug])
 const registration='/e/'+encodeURIComponent(slug)+'?from=join'
 return <div className="audience-shell" dir="rtl">
  <header className="audience-header">
   <img src="/0.png" alt="" width={48} height={48}/>
   <div><strong>{data?.event.title||'درگاه مشارکت نشست'}</strong><p>{data?.event.organizer}</p></div>
  </header>
  {error&&<div className="audience-offline" role="alert">ارتباط با سامانه برقرار نیست؛ در حال تلاش مجدد… <button type="button" onClick={()=>R(n=>n+1)}>تلاش مجدد</button></div>}
  {!data?<main className="audience-wait"><h1>{error?'منتظر اتصال به سامانه باشید':'در حال دریافت اطلاعات نشست…'}</h1></main>:<>
   <nav className="audience-actions" aria-label="فعالیت‌های نشست">
    <div className="audience-live-state" role="status"><span className={'audience-dot'+(!error&&data.run?' audience-dot--active':'')}/>{error?'اتصال قطع شده':data.run?'پرسش زنده فعال است':'منتظر پرسش بعدی'}</div>
    {data.registration_open&&!error?<a className="audience-register" href={registration}>ثبت درخواست <span aria-hidden="true">←</span></a>:<span className="audience-register-closed">پذیرش درخواست {error?'قابل بررسی نیست':'بسته است'}</span>}
   </nav>
   {data.workshop&&!error&&<section className="audience-workshop"><a href={'/workshop/'+encodeURIComponent(slug)}><span>{data.workshop.title}<small>تکمیل برگه کارگاهی</small></span><span aria-hidden="true">←</span></a></section>}
   {data.evaluation&&!error&&<section className="audience-workshop"><a href={'/evaluation/'+encodeURIComponent(slug)}><span>{data.evaluation.title}<small>ثبت بازخورد پایان نشست</small></span><span aria-hidden="true">←</span></a></section>}
   {data.resources_available&&!error&&<section className="audience-workshop"><a href={'/resources/'+encodeURIComponent(slug)}><span>مستندات و منابع نشست<small>دریافت منابع منتشرشده</small></span><span aria-hidden="true">←</span></a></section>}
   {data.attendance_open&&!error&&<section className="audience-workshop"><a href={'/attendance/'+encodeURIComponent(slug)}><span>اعلام حضور در نشست<small>پذیرش اولیه و مراجعه به مسئول سالن</small></span><span aria-hidden="true">←</span></a></section>}
   <AudienceQuestions key={slug} slug={slug} enabled={data.qa_open} connected={!error}/>
   {data.run?<div className="audience-live">
     <Path key={data.run.id} event={data.event} run={data.run}/>
    </div>:<main className="audience-wait">
     <div className="audience-wait-icon" aria-hidden="true"><span/><span/><span/></div>
     <h1>منتظر آغاز پرسش بعدی باشید</h1>
     <p>با فعال شدن پرسش توسط مجری، همین صفحه به‌صورت خودکار به‌روز می‌شود.</p>
     <p className="audience-wait-hint">برای شرکت در فعالیت‌های نشست نیازی به اسکن دوباره QR نیست.</p>
    </main>}
  </>}
 </div>
}
