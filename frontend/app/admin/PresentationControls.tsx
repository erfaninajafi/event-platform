'use client'
import ThemedSelect from '../ThemedSelect'
import {useEffect,useState} from 'react'
import {api} from '../common'
const modes=[
 ['welcome','خوشامدگویی'],['stage','بخش جاری'],['break','استراحت'],['agenda','برنامه نشست'],['timer','عنوان بخش جاری و شمارش معکوس'],
 ['poll','پرسش زنده و QR'],['results','نتایج تجمیعی نظرسنجی'],['workshop','کارگاه و میزان مشارکت'],
 ['qr_join','QR واحد درگاه نشست'],['blank','صفحه سیاه'],
]
type DisplayState={revision:number,mode:string,run_id:string}
type Run={id:string,title:string,started:string}
export default function PresentationControls({slug,active,controlRevision}:{slug:string,active:boolean,controlRevision?:number}){
 const [state,S]=useState<DisplayState>(),[runs,R]=useState<Run[]>([]),[mode,M]=useState('welcome'),[runId,I]=useState(''),[busy,B]=useState(false),[error,E]=useState(''),[notice,N]=useState(''),[refresh,F]=useState(0)
 useEffect(()=>{
  if(!active)return
  let alive=true
  B(true);E('');N('')
  api('admin/presentation/'+slug).then(data=>{
   if(alive){S(data.state);R(data.eligible_runs);M(['panel_question','qr_live','qr_register'].includes(data.state.mode)?'qr_join':data.state.mode);I(data.state.run_id||'')}
  }).catch(e=>{if(alive)E(e.message)}).finally(()=>{if(alive)B(false)})
  return()=>{alive=false}
 },[slug,active,refresh,controlRevision])
 async function publish(){
  if(!state||busy||mode==='results'&&!runId)return
  if(mode==='results'&&!confirm('نتایج تجمیعی این نوبت روی نمایشگر عمومی نشان داده شود؟'))return
  B(true);E('');N('')
  try{const next=await api('admin/presentation/'+slug,{revision:state.revision,mode,run_id:mode==='results'?runId:''});S(next);N('نمایشگر به‌روزرسانی شد.')}
  catch(e:any){E(e.message)}finally{B(false)}
 }
 return <section className="panel presentation-controls">
  <div className="row"><h2 style={{flex:1}}>کنترل نمایشگر سالن</h2><a href={'/presentation/'+slug} target="_blank" rel="noopener noreferrer">باز کردن نمایشگر سالن</a><button className="alt" disabled={busy} onClick={()=>F(n=>n+1)}>به‌روزرسانی وضعیت</button></div>
  <p>با شروع هر بخش، اطلاعات بخش نمایش داده می‌شود. برای نمایش فایل، در بخش «منبع ارائه بخش جاری» دکمه «اشتراک منبع» را بزنید. انتخاب حالت دیگری یا آغاز بخش بعدی، اشتراک قبلی را متوقف می‌کند. برای توقف زمان‌سنج، دکمه شروع استراحت در اتاق کنترل را بزنید؛ انتخاب نمای استراحت به‌تنهایی تایمر را متوقف نمی‌کند.</p>
  <div className="presentation-audience-links">
   <a href={'/join/'+slug} target="_blank" rel="noopener noreferrer">باز کردن درگاه مخاطبان</a>
   <a href={'/api/presentation/'+slug+'/qr/join'} download={slug+'-audience-qr.png'}>دانلود QR واحد نشست</a>
  </div>
  <p>برای نمایش QR واحد، حالت مربوط را انتخاب کنید و دکمه «انتشار روی نمایشگر» را بزنید. انتشار سؤال پنل از بخش «پرسش و پاسخ پنل» انجام می‌شود.</p>
  {state&&<><p>حالت منتشرشده: <b>{state.mode==='panel_question'?'سؤال منتخب پنل تخصصی':['qr_live','qr_register'].includes(state.mode)?'QR واحد درگاه نشست':modes.find(([key])=>key===state.mode)?.[1]||state.mode}</b></p>
  <div className="presentation-control-grid" role="group" aria-label="انتخاب حالت نمایشگر">
   {modes.map(([key,label])=><button type="button" className={mode===key?'':'alt'} key={key} aria-pressed={mode===key} disabled={busy} onClick={()=>M(key)}>{label}</button>)}
  </div>
  {mode==='results'&&<label>نوبت نظرسنجی برای نمایش عمومی<ThemedSelect value={runId} disabled={busy} onChange={e=>I(e.target.value)}><option value="">انتخاب نوبت</option>{runs.map(r=><option key={r.id} value={r.id}>{r.title} · {new Date(r.started).toLocaleString('fa-IR')}</option>)}</ThemedSelect><small>فقط سؤال‌های انتخابی و شمارش تجمیعی نمایش داده می‌شوند؛ پاسخ‌های تشریحی و مشخصات افراد قابل انتشار نیستند.</small></label>}
  <button disabled={busy||mode==='results'&&!runs.some(r=>r.id===runId)} onClick={publish}>انتشار روی نمایشگر</button></>}
  {!state&&!error&&<p role="status">در حال دریافت تنظیمات نمایشگر…</p>}
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 </section>
}
