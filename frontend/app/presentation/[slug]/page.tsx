'use client'
import {useParams} from 'next/navigation'
import {useEffect,useState} from 'react'
import {api} from '../../common'
import StageProjection from './StageProjection'
type Stage={id:string,title:string,planned:string,minutes:number,active?:boolean,public_speaker?:string,public_summary?:string}
type Question={title:string,type:string,options:string[]}
type Payload={mode:string,server_time:number,event:{title:string,organizer:string,partner:string,slogan:string},content:{paused_seconds?:number,break_started_at?:number|null,has_media?:boolean,media?:{id:string,kind:"pdf"|"mp4"|"webm",url:string}|null,workshop?:{id:string,title:string,duration_minutes:number,started_at:number}|null,counts?:Record<string,number>,panel_question?:{text:string}|null,stage?:Stage|null,started_at?:number|null,stages?:Stage[],question?:Question|null,results?:{label:string,count:number}[],total?:number,url?:string,qr?:string}}
const fa=(n:number)=>n.toLocaleString('fa-IR')
const clock=(s:number)=>{const a=Math.max(0,Math.floor(s));return String(Math.floor(a/60)).padStart(2,'0')+':'+String(a%60).padStart(2,'0')}
export default function Presentation(){
 const {slug}=useParams<{slug:string}>()
 const [data,D]=useState<Payload>(),[error,E]=useState(false),[offset,O]=useState(0),[tick,T]=useState(0)
 useEffect(()=>{
  let alive=true,t:ReturnType<typeof setTimeout>
  async function poll(){
   try{const value=await api('presentation/'+slug);if(alive){D(value);O(value.server_time-Math.floor(Date.now()/1000));T(Math.floor(Date.now()/1000));E(false)}}
   catch{if(alive)E(true)}
   finally{if(alive)t=setTimeout(poll,2300)}
  }
  D(undefined);E(false);poll()
  return()=>{alive=false;clearTimeout(t)}
 },[slug])
 useEffect(()=>{const t=setInterval(()=>T(Math.floor(Date.now()/1000)),500);return()=>clearInterval(t)},[])
 async function fullscreen(){try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{/* browser may require its own full-screen shortcut */}}
 if(!data)return <main className="presentation-screen presentation-loading"><h1>{error?'ارتباط با نمایشگر برقرار نیست':'در حال اتصال…'}</h1>{error&&<p>در حال تلاش برای اتصال مجدد</p>}</main>
 if(data.mode==='blank')return <main className="presentation-screen presentation-blank"><button className="presentation-fullscreen" onClick={fullscreen}>تمام‌صفحه / خروج</button></main>
 const c=data.content, stage=c.stage
 const remaining=stage&&c.started_at!=null?stage.minutes*60-Math.max(0,(c.break_started_at??tick+offset)-c.started_at-(c.paused_seconds||0)):0
 return <main className={'presentation-screen'+(data.mode==='stage'&&c.media?' presentation-resource-screen':'')}>
  <header className="presentation-brand"><img src="/0.png" alt="" width={64} height={64}/><div><strong>{data.event.title}</strong><p>{data.event.organizer}</p></div><button className="presentation-fullscreen" onClick={fullscreen}>تمام‌صفحه / خروج</button></header>
  {error&&<div className="presentation-network-alert" role="status">ارتباط موقتاً قطع شده است؛ تلاش مجدد</div>}
  <section className={'presentation-body presentation-'+data.mode}>
   {data.mode==='break'&&<div className="presentation-break-screen"><h1>زمان استراحت</h1><p>تا دقایقی دیگر همراه شما خواهیم بود.</p></div>}
   {data.mode==='stage'&&<StageProjection stage={stage} media={c.media} hasMedia={c.has_media} remaining={remaining} started={c.started_at}/>}
   {data.mode==='welcome'&&<div className="presentation-centered"><h1>{data.event.title}</h1><h2>{data.event.slogan}</h2><p>{data.event.partner}</p></div>}
   {data.mode==='agenda'&&<><h1>برنامه نشست</h1>{c.stages?.length?<div className="presentation-agenda-list">{c.stages.map(s=><div key={s.id} className={'presentation-agenda-row'+(s.active?' presentation-stage-active':'')}><span dir="ltr">{s.planned}</span><b>{s.title}</b><small>{fa(s.minutes)} دقیقه</small></div>)}</div>:<p>برنامه نشست هنوز در دسترس نیست.</p>}</>}
   {data.mode==='timer'&&<div className="presentation-centered"><h1>{stage?.title||'منتظر آغاز بخش بعدی باشید'}</h1>{stage&&<><p>{remaining<0?'زمان اضافه':'زمان باقی‌مانده'}</p><strong dir="ltr" className={'presentation-counter'+(remaining<0?' presentation-overdue':'')}>{remaining<0?'+':''}{clock(Math.abs(remaining))}</strong><progress aria-label="پیشرفت زمان بخش" max={stage.minutes*60} value={Math.min(stage.minutes*60,Math.max(0,stage.minutes*60-remaining))}/></>}</div>}
   {data.mode==='workshop'&&<div className="presentation-workshop"><h1>{c.workshop?.title||'کارگاه در حال حاضر فعال نیست'}</h1>{c.workshop&&<><p>{tick+offset>=c.workshop.started_at+c.workshop.duration_minutes*60?'زمان پیشنهادی پایان یافته؛ منتظر اعلام تسهیلگر باشید':'زمان پیشنهادی باقی‌مانده'}</p><strong dir="ltr" className="presentation-counter">{clock(c.workshop.duration_minutes*60-Math.max(0,tick+offset-c.workshop.started_at))}</strong><div className="presentation-workshop-stats">{[['individual','فراگیران'],['organization','سازمان‌ها'],['teacher','استادان و خبرگان']].map(([key,label])=><div key={key}><span>{label}</span><strong>{fa(c.counts?.[key]||0)}</strong></div>)}</div>{c.qr&&<><img className="presentation-large-qr" src={c.qr} alt="QR ورود به کارگاه"/><p dir="ltr" className="presentation-url">{c.url}</p></>}</>}</div>}
   {data.mode==='panel_question'&&<div className="presentation-panel-question"><p>پرسش و پاسخ پنل تخصصی</p><h1 dir="auto">{c.panel_question?.text||'منتظر سؤال بعدی باشید'}</h1></div>}
   {data.mode==='poll'&&<div className="presentation-poll-layout"><div><h1>{c.question?.title||'منتظر پرسش بعدی باشید'}</h1>{!!c.question?.options.length&&<div className="presentation-options">{c.question.options.map(o=><div key={o}>{o}</div>)}</div>}</div>{c.qr&&<div className="presentation-qr-card"><h2>با موبایل پاسخ دهید</h2><img src={c.qr} alt="QR ورود به پرسش زنده"/><p dir="ltr">{c.url}</p></div>}</div>}
   {data.mode==='results'&&<>{c.question&&c.results?<><h1>{c.question.title}</h1><p>{fa(c.total||0)} پاسخ{c.question.type==='check'?' · امکان انتخاب چند گزینه':''}</p><div className="presentation-results-list">{c.results.map(r=>{const percent=Math.round(r.count/(c.total||1)*100);return <div key={r.label} className="presentation-result-row"><div><b>{r.label}</b><span>{fa(r.count)} · {fa(percent)}٪</span></div><div className="presentation-result-track"><div style={{width:percent+'%'}}/></div></div>})}</div>{!c.total&&<p>هنوز پاسخی ثبت نشده است.</p>}</>:<div className="presentation-centered"><h1>نتایج در دسترس نیست</h1></div>}</>}
   {(data.mode==='qr_live'||data.mode==='qr_register'||data.mode==='qr_join')&&<div className="presentation-centered"><h1>{data.mode==='qr_join'?'به درگاه مشارکت نشست بپیوندید':data.mode==='qr_live'?'در تعامل زنده شرکت کنید':'درخواست خود را ثبت کنید'}</h1>{c.qr&&<img className="presentation-large-qr" src={c.qr} alt="QR ورود به سامانه"/>}<p dir="ltr" className="presentation-url">{c.url}</p></div>}
  </section>
 </main>
}
