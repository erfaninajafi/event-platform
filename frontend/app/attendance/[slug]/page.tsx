'use client'
import {useParams} from 'next/navigation'
import {useEffect,useRef,useState} from 'react'
import {api} from '../../common'
import {AttendanceFields,emptyPerson} from '../../AttendanceFields'
export default function AttendancePage(){
 const {slug}=useParams<{slug:string}>()
 const [open,O]=useState<boolean>(),[connected,C]=useState(false),[person,P]=useState(emptyPerson),[consent,K]=useState(false),[done,D]=useState(false),[busy,B]=useState(false),[error,E]=useState('')
 const sending=useRef(false)
 useEffect(()=>{let alive=true,t:ReturnType<typeof setTimeout>;O(undefined);C(false);D(false);P(emptyPerson());K(false);E('')
  async function poll(){try{const d=await api('attendance/'+encodeURIComponent(slug));if(alive){O(d.open);C(true)}}catch{if(alive)C(false)}finally{if(alive)t=setTimeout(poll,3000)}}poll();return()=>{alive=false;clearTimeout(t)}},[slug])
 async function send(){
  if(sending.current||!connected||!open||!consent)return
  sending.current=true;B(true);E('')
  try{await api('attendance/'+encodeURIComponent(slug)+'/checkin',{...person,consent});D(true);P(emptyPerson());K(false)}
  catch(e:any){E(e.message)}finally{B(false);sending.current=false}
 }
 return <main className="audience-shell attendance-shell" dir="rtl"><a className="workshop-back" href={'/join/'+encodeURIComponent(slug)}>بازگشت به درگاه مشارکت</a>
  {done?<section className="attendance-card"><div className="success-mark" aria-hidden="true">✓</div><h1>اعلام حضور دریافت شد</h1><p>برای تأیید نهایی حضور، به مسئول پذیرش مراجعه کنید. این پیام به معنای تأیید حضور یا ثبت درخواست همکاری نیست.</p><a href={'/join/'+encodeURIComponent(slug)}>بازگشت به نشست</a></section>:
  <section className="attendance-card"><h1>اعلام حضور در نشست</h1>{!connected?<p role="status">{open===undefined?'در حال بررسی وضعیت پذیرش…':'اتصال قطع شده؛ در حال تلاش مجدد.'}</p>:!open?<p>اعلام حضور آنلاین در حال حاضر بسته است. برای پذیرش به مسئول سالن مراجعه کنید.</p>:null}
  {open&&<form onSubmit={e=>{e.preventDefault();send()}}><p>اطلاعات اولیه شما صرفاً برای مدیریت حضور در این نشست ثبت می‌شود.</p><AttendanceFields value={person} change={p=>{P(v=>({...v,...p}));E('')}} disabled={busy||!connected}/>
    <label className="attendance-consent"><input type="checkbox" required checked={consent} disabled={busy||!connected} onChange={e=>K(e.target.checked)}/> رضایت دارم اطلاعات فوق برای مدیریت حضور این نشست در اختیار برگزارکننده قرار گیرد.</label>
    {error&&<p role="alert">{error}</p>}<button type="submit" disabled={!connected||busy||!consent}>{busy?'در حال ثبت…':'ثبت اعلام حضور'}</button>
  </form>}</section>}
 </main>
}
