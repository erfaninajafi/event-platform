'use client'
import Link from 'next/link'
import {useParams} from 'next/navigation'
import {useEffect,useState} from 'react'
import {api} from '../../common'
import {Path} from '../../questionnaire'
import AudienceQuestions from '../../AudienceQuestions'
import {AudienceIcon,audienceLinks} from '../../AudienceNavigation'

type Audience={event:{title:string,organizer:string,partner:string,slogan:string,description:string,color:string,logo:string,active:boolean},registration_open:boolean,qa_open:boolean,attendance_open:boolean,resources_available:boolean,evaluation:{id:string,title:string}|null,workshop:{id:string,title:string,duration_minutes:number}|null,run:{id:string,config:any}|null}
type Card={title:string,description:string,href:string,icon:Parameters<typeof AudienceIcon>[0]['kind'],available?:boolean}

function PortalCard({card,connected}:{card:Card,connected:boolean}){
 const hasStatus=card.available!==undefined
 const body=<><span className="event-portal-icon"><AudienceIcon kind={card.icon}/></span><span className="event-portal-card-copy"><strong>{card.title}</strong><small>{card.description}</small>{hasStatus&&<span className={'event-portal-status'+(connected&&card.available?' is-open':'')}><i aria-hidden="true"/>{!connected?'وضعیت نامشخص':card.available?'فعال است':'فعلاً غیرفعال'}</span>}</span><span className="event-portal-arrow" aria-hidden="true">←</span></>
 return card.href.startsWith('#')?<a className="event-portal-card" href={card.href}>{body}</a>:<Link className="event-portal-card" href={card.href} prefetch={false}>{body}</Link>
}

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
 const links=audienceLinks(slug), connected=!!data&&!error
 const main:Card[]=[
  {title:'نمایش نشست',description:'بخش جاری، ارائه‌ها و نمایشگر سالن',href:links.presentation,icon:'screen'},
  {title:'ثبت درخواست',description:'ثبت درخواست فردی، سازمانی یا همکاری',href:links.registration,icon:'form',available:!!data?.registration_open},
  {title:'تعامل زنده',description:'پاسخ به پرسش‌ها و نظرسنجی‌های نشست',href:'#live-participation',icon:'live',available:!!data?.run},
 ]
 const activities:Card[]=[
  {title:'اعلام حضور',description:'پذیرش و ثبت حضور در نشست',href:links.attendance,icon:'attendance',available:!!data?.attendance_open},
  {title:'پرسش و پاسخ پنل',description:'ارسال سؤال برای مجری نشست',href:'#panel-participation',icon:'qa',available:!!data?.qa_open},
  {title:'کارگاه‌ها',description:data?.workshop?.title||'تکمیل برگه کارگاهی',href:links.workshop,icon:'workshop',available:!!data?.workshop},
  {title:'مستندات و منابع',description:'دریافت منابع منتشرشده',href:links.resources,icon:'resources',available:!!data?.resources_available},
  {title:'ارزیابی نشست',description:data?.evaluation?.title||'ثبت بازخورد و ارزیابی',href:links.evaluation,icon:'evaluation',available:!!data?.evaluation},
 ]
 return <div className="audience-shell event-portal" dir="rtl">
  <header className="event-portal-header">
   <img src={data?.event.logo||'/0.png'} alt="" width={64} height={64}/>
   <div><p>{data?.event.organizer||'درگاه مخاطبان'}</p><h1>{data?.event.title||'درگاه نشست'}</h1>{data?.event.slogan&&<small>{data.event.slogan}</small>}</div>
  </header>
  {error&&<div className="audience-offline" role="alert">ارتباط با سامانه برقرار نیست؛ در حال تلاش مجدد… <button type="button" onClick={()=>R(n=>n+1)}>تلاش مجدد</button></div>}
  <div className="event-portal-content">
   <section aria-labelledby="event-main-links"><h2 id="event-main-links">مسیرهای اصلی نشست</h2><div className="event-portal-grid event-portal-grid-primary">{main.map(card=><PortalCard key={card.icon} card={card} connected={connected}/>)}</div></section>
   <section aria-labelledby="event-activity-links"><h2 id="event-activity-links">فعالیت‌های نشست</h2><div className="event-portal-grid">{activities.map(card=><PortalCard key={card.icon} card={card} connected={connected}/>)}</div></section>
   <section id="panel-participation" className="event-portal-inline" aria-labelledby="event-panel-title"><h2 id="event-panel-title">پرسش و پاسخ پنل</h2>
    {!data?.qa_open&&<p role="status">{connected?'پذیرش سؤال فعلاً بسته است.': 'منتظر دریافت وضعیت پرسش و پاسخ باشید.'}</p>}
    <AudienceQuestions key={slug} slug={slug} enabled={!!data?.qa_open} connected={connected}/>
   </section>
   <section id="live-participation" className="event-portal-inline" aria-labelledby="event-live-title"><h2 id="event-live-title">تعامل زنده نشست</h2>
    {data?.run?<div className="audience-live"><Path key={data.run.id} event={data.event} run={data.run}/></div>:<div className="event-portal-wait" role="status"><span className="audience-dot"/><div><strong>{connected?'منتظر آغاز پرسش بعدی باشید':'در حال دریافت وضعیت نشست…'}</strong><p>پرسش جدید به‌صورت خودکار در همین قسمت نمایش داده می‌شود.</p></div></div>}
   </section>
  </div>
 </div>
}
