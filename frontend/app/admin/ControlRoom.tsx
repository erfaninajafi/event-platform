'use client'
import ThemedSelect from '../ThemedSelect'
import {useEffect,useState} from 'react'
import {api} from '../common'
import PresentationControls from './PresentationControls'
import StageMedia from './StageMedia'
import StageShare from './StageShare'
import WorkshopQuick from './WorkshopQuick'
import {EvaluationPanel} from './EvaluationAdmin'

type Stage={id:string,title:string,planned:string,minutes:number,owner:string,note:string,resource:string,public_speaker?:string,public_summary?:string}
type History={stage_id:string,title:string,started_at:number,ended_at:number,planned_minutes:number,paused_seconds?:number}
type Control={revision:number,stages:Stage[],active_id:string|null,started_at:number|null,history:History[],server_time:number,break_started_at?:number|null,paused_seconds?:number}
const id=()=>Math.random().toString(36).slice(2)+Date.now().toString(36)
const fa=(n:number)=>n.toLocaleString('fa-IR')
const clock=(s:number)=>{const a=Math.max(0,Math.floor(s));return String(Math.floor(a/60)).padStart(2,'0')+':'+String(a%60).padStart(2,'0')}
const actual=(s:number)=>new Date(s*1000).toLocaleTimeString('fa-IR',{timeZone:'Asia/Tehran',hour:'2-digit',minute:'2-digit'})
const endTime=(s:Stage)=>{const [h,m]=s.planned.split(':').map(Number);const n=(h*60+m+s.minutes)%1440;return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')}
const template=():Stage[]=>([
 ['08:30',30,'پذیرش و آماده‌سازی ذهنی مخاطبان','تیم پذیرش','پوستر، فیلم کوتاه و تعامل اولیه'],
 ['09:00',7,'افتتاحیه و ایجاد دغدغه','مجری و دبیر انجمن','تیزر اول و نظرسنجی افتتاحیه'],
 ['09:07',15,'از دانستن تا توانستن','دکتر وفایی','سخنرانی علمی و داستانی'],
 ['09:22',20,'معرفی راه‌حل و معماری نظام','دکتر وفایی','فیلم دوم و پاورپوینت'],
 ['09:42',30,'تجربه مسیر یک فراگیر','تیم نمایش سامانه','مطالعه موردی و نمایش ExAcd؛ فیلم پشتیبان آماده باشد'],
 ['10:12',10,'پذیرایی و شبکه‌سازی','رابطان مخاطبان','تعامل فردی، سازمانی و استادان'],
 ['10:22',25,'دانشگاه درون‌سازمانی و گردش دانش','تیم ارائه سازمانی','فیلم سوم و ارائه مسئله‌محور'],
 ['10:47',20,'کارگاه تجربه و شناخت نیازها','تسهیلگر','سه نوع برگه کارگاهی'],
 ['11:07',25,'پنل تخصصی و پرسش و پاسخ','مجری و اعضای پنل','پرسش‌های اولویت‌بندی‌شده'],
 ['11:32',15,'مسیرهای ورود و همکاری','مسئول پذیرش','مسیرهای فراگیران، سازمان‌ها و استادان'],
 ['11:47',3,'جمع‌بندی و پایان رسمی','سخنران و مجری','نمایش نتیجه افتتاحیه و فیلم پایانی'],
 ['11:50',10,'ثبت درخواست و مذاکرات اولیه','رابطان پذیرش','QR ثبت درخواست و تعیین اقدام بعدی'],
] as [string,number,string,string,string][]).map(([planned,minutes,title,owner,note])=>({id:id(),planned,minutes,title,owner,note,resource:''}))

export default function ControlRoom({events,active}:{events:any[],active:boolean}){
 const [mediaStage,MS]=useState(''),[mediaRevision,MR]=useState(0)
 const [slug,G]=useState(''),[state,S]=useState<Control>(),[draft,D]=useState<Stage[]>([]),[dirty,Y]=useState(false),[busy,B]=useState(false),[msg,M]=useState(''),[err,E]=useState(''),[editing,Q]=useState(false),[offset,O]=useState(0),[tick,T]=useState(0)
 function receive(data:Control,replaceDraft:boolean){
  S(data);O(data.server_time-Math.floor(Date.now()/1000));T(Math.floor(Date.now()/1000))
  if(replaceDraft){D(data.stages);Y(false)}
 }
 async function load(s:string,replaceDraft=true){
  if(!s)return;B(true);E('');M('')
  try{const data=await api('admin/control/'+s);G(s);receive(data,replaceDraft)}
  catch(e:any){E(e.message)}finally{B(false)}
 }
 useEffect(()=>{if(active&&events.length&&!events.some(e=>e.slug===slug))load(events[0].slug)},[active,events,slug])
 useEffect(()=>{if(!active)return;T(Math.floor(Date.now()/1000));const t=setInterval(()=>T(Math.floor(Date.now()/1000)),500);return()=>clearInterval(t)},[active])
 useEffect(()=>{if(!dirty)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[dirty])
 function edit(stages:Stage[]){D(stages);Y(true);M('');E('')}
 function patch(i:number,p:Partial<Stage>){edit(draft.map((s,j)=>i===j?{...s,...p}:s))}
 function move(i:number,j:number){if(j<0||j>=draft.length)return;const stages=[...draft];stages.splice(j,0,stages.splice(i,1)[0]);edit(stages)}
 useEffect(()=>{
  if(!active||!slug||busy||dirty)return
  let alive=true,t:ReturnType<typeof setTimeout>
  async function poll(){
   try{const data=await api('admin/control/'+slug);if(alive)receive(data,data.revision!==state?.revision)}
   catch{/* Keep last state; manual refresh remains available. */}
   finally{if(alive)t=setTimeout(poll,2300)}
  }
  t=setTimeout(poll,2300)
  return()=>{alive=false;clearTimeout(t)}
 },[active,slug,busy,dirty,state?.revision])
 async function action(act:'save'|'start'|'finish'|'break'|'resume',stage_id=''){
  if(!state||busy)return
  if(act!=='save'&&dirty){E('ابتدا تغییرات برنامه را ذخیره کنید.');return}
  if(act==='save'&&draft.some(s=>!s.title.trim()||!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(s.planned)||!Number.isInteger(s.minutes)||s.minutes<1||s.minutes>240)){E('عنوان، زمان یا مدت یکی از بخش‌ها نامعتبر است.');return}
  if(act==='start'&&state.active_id&&!confirm('بخش فعلی پایان یابد و بخش جدید آغاز شود؟'))return
  if(act==='finish'&&!confirm('بخش فعلی پایان یابد؟'))return
  B(true);E('');M('')
  try{const data=await api('admin/control/'+slug+'/'+act,{revision:state.revision,...(act==='save'?{stages:draft}:{stage_id})});receive(data,true);M(act==='save'?'برنامه ذخیره شد.':act==='start'?'بخش آغاز شد و نمایشگر به‌روزرسانی شد.':act==='break'?'استراحت آغاز شد.':act==='resume'?'اجرای نشست ادامه یافت.':'زمان پایان ثبت شد.')}
  catch(e:any){E(e.message)}finally{B(false)}
 }
 const current=state?.stages.find(s=>s.id===state?.active_id)
 const resting=state?.break_started_at!=null
 const elapsed=current&&state?.started_at!=null?Math.max(0,(state.break_started_at??tick+offset)-state.started_at-(state.paused_seconds||0)):0
 const remaining=current?current.minutes*60-elapsed:0
 const finished=new Set(state?.history.map(h=>h.stage_id)||[])
 const next=current&&state?state.stages[state.stages.findIndex(s=>s.id===current.id)+1]:state?.stages.find(s=>!finished.has(s.id))
 return <div className="control-room">
  <section className="panel"><div className="row"><h2 style={{flex:1}}>مدیریت اجرای نشست</h2><button className="alt" disabled={busy||!slug} onClick={()=>{if(!dirty||confirm('تغییرات ذخیره‌نشده کنار گذاشته شود؟'))load(slug)}}>به‌روزرسانی وضعیت</button></div>
  <label>همایش<ThemedSelect disabled={busy} value={slug} onChange={e=>{if(!dirty||confirm('تغییرات ذخیره‌نشده کنار گذاشته شود؟'))load(e.target.value)}}><option value="" disabled>انتخاب همایش</option>{events.map(e=><option key={e.slug} value={e.slug}>{e.title}</option>)}</ThemedSelect></label>
  {err&&<p role="alert">{err}</p>}{msg&&<p role="status">{msg}</p>}
  {!state&&<p role="status">{busy?'در حال دریافت برنامه…':'برنامه دریافت نشده است.'}</p>}
  {!state&&!busy&&events.length>0&&<button onClick={()=>load(events[0].slug)}>تلاش مجدد</button>}
  {state&&<div className="row"><button disabled={busy} className={editing?'':'alt'} onClick={()=>Q(!editing)}>{editing?'بازگشت به اجرای نشست':'ویرایش برنامه'}</button>{dirty&&<p role="status">تغییرات ذخیره‌نشده</p>}{dirty&&<button disabled={busy} onClick={()=>action('save')}>ذخیره برنامه</button>}</div>}
  </section>
  {state&&<><PresentationControls key={slug} slug={slug} active={active} controlRevision={state.revision+mediaRevision}/><WorkshopQuick key={slug+"-workshop"} slug={slug} active={active}/><EvaluationPanel key={slug+"-evaluation"} slug={slug} active={active} compact/><section className="panel control-current">
   <div className="control-current-main"><p>بخش جاری</p><h2>{current?.title||'در انتظار شروع'}</h2>{current&&<><p>{current.owner||'مسئول تعیین نشده'} · {current.planned} تا {endTime(current)}</p><p>{current.note}</p>{current.resource&&<a href={current.resource} target="_blank" rel="noopener noreferrer">باز کردن منبع ارائه</a>}<p>شروع واقعی: {actual(state.started_at!)}</p></>}</div>
   {current&&<div className="control-timing"><div><p>{remaining<0?'زمان اضافه':'زمان باقی‌مانده'}</p><strong dir="ltr" className={remaining<0?'control-overdue':''}>{remaining<0?'+':''}{clock(Math.abs(remaining))}</strong></div><div><p>زمان سپری‌شده</p><b dir="ltr">{clock(elapsed)}</b></div><progress aria-label="پیشرفت زمان ارائه" max={current.minutes*60} value={Math.min(elapsed,current.minutes*60)}/><button disabled={busy||dirty||resting} onClick={()=>action('finish')}>پایان بخش</button></div>}
   <div className="control-next"><p>بخش اجرا نشده بعدی</p><h3>{next?.title||'—'}</h3>{next&&<p>{next.planned} · {fa(next.minutes)} دقیقه</p>}</div>
   <div className="control-break-actions"><p>{resting?'استراحت فعال است؛ تایمر و شروع خودکار متوقف‌اند. کنترل دستی نمایشگر آزاد است.':'با پایان تایمر، بخش بعدی خودکار آغاز می‌شود.'}</p><button disabled={busy||dirty} onClick={()=>action(resting?'resume':'break')}>{resting?'پایان استراحت و ادامه نشست':'شروع استراحت'}</button></div>
  </section>
  {current&&<StageShare key={slug+":"+current.id+":"+state.started_at} slug={slug} stage={current.id} active={active} disabled={busy||dirty||resting} onChanged={()=>MR(n=>n+1)}/>}
  {editing?<section className="panel"><div className="row"><h2 style={{flex:1}}>طراحی برنامه نشست</h2><button className="alt" disabled={busy||state.stages.length>0||draft.length>0} onClick={()=>edit(template())}>بارگذاری الگوی نشست ۱۰ دی</button><button disabled={busy||draft.length>=60} onClick={()=>edit([...draft,{id:id(),title:'',planned:'09:00',minutes:10,owner:'',note:'',resource:''}])}>افزودن بخش</button></div>
  <fieldset disabled={busy} className="control-stage-editor">{draft.map((s,i)=><details className="control-stage" key={s.id}><summary><span dir="ltr">{s.planned}</span> · {s.title||'بخش تازه'} · {fa(s.minutes)} دقیقه</summary>
   <label>عنوان<input value={s.title} maxLength={150} onChange={e=>patch(i,{title:e.target.value})}/></label>
   <div className="row"><label>زمان برنامه<input type="time" dir="ltr" value={s.planned} onChange={e=>patch(i,{planned:e.target.value})}/></label><label>مدت (دقیقه)<input type="number" min={1} max={240} value={s.minutes} onChange={e=>patch(i,{minutes:Number(e.target.value)})}/></label></div>
   <label>مسئول اجرا<input maxLength={120} value={s.owner} onChange={e=>patch(i,{owner:e.target.value})}/></label>
   <label>یادداشت اجرایی (خصوصی)<textarea rows={3} maxLength={1000} value={s.note} onChange={e=>patch(i,{note:e.target.value})}/></label>
   <label>نام سخنران برای نمایش عمومی (اختیاری)<input maxLength={150} value={s.public_speaker||""} onChange={e=>patch(i,{public_speaker:e.target.value})}/></label>
   <label>توضیح عمومی بخش (اختیاری)<textarea rows={2} maxLength={400} value={s.public_summary||""} onChange={e=>patch(i,{public_summary:e.target.value})}/></label>
   <label>لینک خصوصی منبع (فقط مدیر)<input dir="ltr" maxLength={500} value={s.resource} onChange={e=>patch(i,{resource:e.target.value})}/></label>
   {state.stages.some(x=>x.id===s.id)?<><button type="button" className="alt" onClick={()=>MS(mediaStage===s.id?'':s.id)}>{mediaStage===s.id?'بستن مدیریت فایل':'مدیریت فایل ارائه'}</button>{mediaStage===s.id&&<StageMedia key={slug+'-'+s.id} slug={slug} stage={s.id} active={state.active_id===s.id} disabled={busy||dirty}/>}</>:<p>برای بارگذاری فایل ابتدا برنامه را ذخیره کنید.</p>}
   <div className="row"><button className="alt" disabled={!i} onClick={()=>move(i,i-1)}>بالاتر</button><button className="alt" disabled={i===draft.length-1} onClick={()=>move(i,i+1)}>پایین‌تر</button><button className="alt" disabled={finished.has(s.id)||s.id===state.active_id} onClick={()=>{if(confirm('بخش از پیش‌نویس حذف شود؟'))edit(draft.filter((_,j)=>j!==i))}}>حذف</button></div>
  </details>)}</fieldset>
  <button disabled={busy||!dirty} onClick={()=>action('save')}>ذخیره برنامه</button>
  {!draft.length&&<p className="empty-state">برای آغاز، الگوی نشست را بارگذاری کنید یا بخش جدید اضافه کنید.</p>}
  </section>:<section className="panel"><h2>برنامه اجرایی نشست</h2>{!state.stages.length&&<p className="empty-state">هنوز برنامه ذخیره نشده است. ابتدا از بخش ویرایش برنامه، الگو را بارگذاری یا برنامه جدید طراحی کنید.</p>}
  {state.stages.map(s=><div className={'control-stage-row'+(s.id===state.active_id?' control-stage-active':'')} key={s.id}><div className="control-stage-time" dir="ltr">{s.planned}<small>{endTime(s)}</small></div><div className="control-stage-info"><b>{s.title}</b><p>{s.owner||'مسئول تعیین نشده'} · {fa(s.minutes)} دقیقه</p>{s.note&&<small>{s.note}</small>}{s.resource&&<p><a href={s.resource} target="_blank" rel="noopener noreferrer">منبع ارائه</a></p>}</div><div className="control-stage-actions"><small>{s.id===state.active_id?'در حال اجرا':finished.has(s.id)?'اجراشده':'در انتظار'}</small><button disabled={busy||dirty||resting||s.id===state.active_id} className={finished.has(s.id)?'alt':''} onClick={()=>action('start',s.id)}>{finished.has(s.id)?'اجرای مجدد':'شروع بخش'}</button></div></div>)}</section>}
  <section className="panel"><h2>تاریخچه اجرای بخش‌ها</h2>{!state.history.length?<p className="empty-state">هنوز بخشی پایان نیافته است.</p>:<div className="table-scroll"><table><thead><tr><th>عنوان</th><th>شروع واقعی</th><th>پایان واقعی</th><th>مدت واقعی</th><th>اختلاف با مدت برنامه</th></tr></thead><tbody>{[...state.history].reverse().map((h,i)=><tr key={h.stage_id+'-'+h.started_at+'-'+i}><td>{h.title}</td><td>{actual(h.started_at)}</td><td>{actual(h.ended_at)}</td><td dir="ltr">{clock(h.ended_at-h.started_at-(h.paused_seconds||0))}</td><td dir="ltr">{h.ended_at-h.started_at-(h.paused_seconds||0)>=h.planned_minutes*60?'+':'−'}{clock(Math.abs(h.ended_at-h.started_at-(h.paused_seconds||0)-h.planned_minutes*60))}</td></tr>)}</tbody></table></div>}</section>
  </>}
 </div>
}
