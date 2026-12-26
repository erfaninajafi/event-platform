'use client'
import {useEffect,useRef,useState} from 'react'
import {api} from '../common'
import ThemedSelect from '../ThemedSelect'

type Status='pending'|'approved'|'answered'|'rejected'
type Filter=Status|'all'
type Action='approve'|'reject'|'answer'|'reopen'|'prioritize'|'deprioritize'
type Q={id:string,text:string,status:Status,priority:number,revision:number,created_at:number,updated_at:number,answered_at:number|null,history:{action:string,at:number}[]}
type Queue={settings:{open:boolean,revision:number},counts:Record<Status,number>,questions:Q[],total:number,page_size:number,display:{mode:string,question_id:string,revision:number}}
const labels:Record<Filter,string>={pending:'در انتظار بررسی',approved:'تأییدشده',answered:'پاسخ‌داده‌شده',rejected:'ردشده',all:'همه'}
const actions:Record<string,string>={submit:'دریافت سؤال',approve:'تأیید',reject:'رد',answer:'ثبت پاسخ شفاهی',reopen:'بازگشت به بررسی',prioritize:'اولویت بالا',deprioritize:'اولویت عادی',publish:'انتشار روی نمایشگر'}
const time=(n:number)=>new Date(n*1000).toLocaleString('fa-IR',{timeZone:'Asia/Tehran',hour:'2-digit',minute:'2-digit',month:'short',day:'numeric'})
const fa=(n:number)=>n.toLocaleString('fa-IR')

export default function PanelQuestions({events,active}:{events:any[],active:boolean}){
 const [slug,G]=useState(''),[status,S]=useState<Filter>('pending'),[offset,P]=useState(0),[search,QSearch]=useState(''),[draft,F]=useState('')
 const [loaded,L]=useState<{key:string,value:Queue}>(),[busy,B]=useState(false),[error,E]=useState(''),[notice,N]=useState(''),[refresh,R]=useState(0)
 const mutating=useRef(false)
 const key=JSON.stringify([slug,status,offset,search])
 const data=loaded?.key===key?loaded.value:undefined
 const base='admin/qa/'+encodeURIComponent(slug)
 useEffect(()=>{
  if(active&&events.length&&!events.some(e=>e.slug===slug)){G(events[0].slug);P(0);S('pending')}
 },[events,active,slug])
 useEffect(()=>{
  if(!active||!slug||busy)return
  let alive=true,t:ReturnType<typeof setTimeout>
  async function poll(){
   try{
    const value:Queue=await api(base+'?'+new URLSearchParams({status,offset:String(offset),search}))
    if(alive&&!mutating.current){L({key,value});E('')}
   }catch(e:any){if(alive&&!mutating.current)E(e.message)}
   finally{if(alive)t=setTimeout(poll,3500)}
  }
  poll()
  return()=>{alive=false;clearTimeout(t)}
 },[active,slug,status,offset,search,busy,refresh])
 async function change(fn:()=>Promise<any>,message:string){
  if(mutating.current||!data)return
  mutating.current=true;B(true);E('');N('')
  try{await fn();L(undefined);N(message)}
  catch(e:any){E(e.message)}
  finally{mutating.current=false;B(false);R(n=>n+1)}
 }
 function moderate(q:Q,action:Action){
  if(action==='reject'&&!confirm('این سؤال رد شود؟'))return
  change(()=>api(base+'/question/'+q.id,{revision:q.revision,action}),'وضعیت سؤال ذخیره شد.')
 }
 function publish(q:Q){
  if(!data||q.status!=='approved'||!confirm('متن این سؤال روی نمایشگر عمومی سالن منتشر شود؟'))return
  change(()=>api('admin/presentation/'+encodeURIComponent(slug),{revision:data.display.revision,mode:'panel_question',question_id:q.id}),'سؤال روی نمایشگر منتشر شد.')
 }
 function returnQR(){
  if(!data)return
  change(()=>api('admin/presentation/'+encodeURIComponent(slug),{revision:data.display.revision,mode:'qr_join'}),'QR واحد روی نمایشگر منتشر شد.')
 }
 return <div className="qa-admin">
  <section className="panel">
   <div className="row"><h2 style={{flex:1}}>پرسش و پاسخ پنل تخصصی</h2><button className="alt" disabled={busy||!slug} onClick={()=>R(n=>n+1)}>به‌روزرسانی</button></div>
   <label>انتخاب همایش<ThemedSelect value={slug} disabled={busy} onChange={e=>{G(e.target.value);S('pending');P(0);F('');QSearch('');E('');N('')}}><option value="" disabled>انتخاب همایش</option>{events.map(e=><option key={e.slug} value={e.slug}>{e.title}</option>)}</ThemedSelect></label>
   {data&&<div className="qa-settings">
    <div><strong>{data.settings.open?'پذیرش سؤال باز است':'پذیرش سؤال بسته است'}</strong><p>ارسال سؤال مستقل از پرسش‌های زنده و ثبت درخواست است.</p></div>
    <button className={data.settings.open?'alt':''} disabled={busy} onClick={()=>{if(data.settings.open&&!confirm('پذیرش سؤال‌های جدید بسته شود؟'))return;change(()=>api(base+'/settings',{revision:data.settings.revision,open:!data.settings.open}),data.settings.open?'پذیرش سؤال بسته شد.':'پذیرش سؤال باز شد.')}}>{data.settings.open?'بستن پذیرش':'باز کردن پذیرش'}</button>
   </div>}
   {slug&&<div className="qa-links"><a href={'/join/'+slug} target="_blank" rel="noopener noreferrer">درگاه مخاطبان</a><a href={'/presentation/'+slug} target="_blank" rel="noopener noreferrer">نمایشگر سالن</a>{data?.display.mode==='panel_question'&&<button className="alt" disabled={busy} onClick={returnQR}>انتشار QR واحد</button>}</div>}
   {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  </section>
  <section className="panel">
   <h2>صف سؤال‌ها</h2>
   <div className="qa-filters" role="group" aria-label="وضعیت سؤال‌ها">{(Object.keys(labels) as Filter[]).map(s=><button type="button" className={s===status?'':'alt'} key={s} disabled={busy} aria-pressed={s===status} onClick={()=>{S(s);P(0);N('')}}>{labels[s]}{data?' · '+fa(s==='all'?Object.values(data.counts).reduce((a,b)=>a+b,0):data.counts[s]):''}</button>)}</div>
   <form className="qa-search" onSubmit={e=>{e.preventDefault();QSearch(draft.trim());P(0)}}>
    <input aria-label="جستجوی متن سؤال" placeholder="جستجو در متن سؤال…" maxLength={100} value={draft} onChange={e=>F(e.target.value)}/>
    <button type="submit" className="alt" disabled={busy}>جستجو</button>{search&&<button type="button" className="alt" disabled={busy} onClick={()=>{F('');QSearch('');P(0)}}>پاک کردن</button>}
   </form>
   {!data?<p role="status">{error?'صف در دسترس نیست.':'در حال دریافت صف…'}</p>:<>
    {!data.questions.length&&<p className="empty-state">سؤالی در این فهرست وجود ندارد.</p>}
    <div className="qa-list">{data.questions.map(q=><article key={q.id} className={'qa-card'+(q.priority?' qa-card-priority':'')}>
      <div className="qa-card-meta"><span className={'qa-status qa-status-'+q.status}>{labels[q.status]}</span>{q.priority===1&&<span className="qa-priority">اولویت بالا</span>}{q.status==='approved'&&data.display.mode==='panel_question'&&data.display.question_id===q.id&&<span className="qa-on-screen">در حال نمایش</span>}<time>{time(q.created_at)}</time></div>
      <p className="qa-question-text" dir="auto">{q.text}</p>
      <div className="qa-card-actions">
       {q.status==='pending'&&<button type="button" disabled={busy} onClick={()=>moderate(q,'approve')}>تأیید سؤال</button>}
       {(q.status==='pending'||q.status==='approved')&&<><button type="button" className="alt" disabled={busy} onClick={()=>moderate(q,q.priority?'deprioritize':'prioritize')}>{q.priority?'اولویت عادی':'اولویت بالا'}</button><button type="button" className="alt qa-reject" disabled={busy} onClick={()=>moderate(q,'reject')}>رد سؤال</button></>}
       {q.status==='approved'&&<><button type="button" disabled={busy} onClick={()=>publish(q)}>انتشار روی نمایشگر</button><button type="button" className="alt" disabled={busy} onClick={()=>moderate(q,'answer')}>پاسخ داده شد</button></>}
       {(q.status==='answered'||q.status==='rejected')&&<button type="button" className="alt" disabled={busy} onClick={()=>moderate(q,'reopen')}>بازگشت به بررسی</button>}
      </div>
      <details className="qa-history"><summary>تاریخچه سؤال</summary><ul>{q.history.map((h,i)=><li key={i}>{actions[h.action]||h.action} · {time(h.at)}</li>)}</ul></details>
    </article>)}</div>
    <div className="qa-pagination"><button className="alt" disabled={busy||offset===0} onClick={()=>P(n=>Math.max(0,n-data.page_size))}>قبلی</button><span>{fa(data.total)} سؤال · صفحه {fa(Math.floor(offset/data.page_size)+1)}</span><button className="alt" disabled={busy||offset+data.page_size>=data.total} onClick={()=>P(n=>n+data.page_size)}>بعدی</button></div>
   </>}
  </section>
 </div>
}
