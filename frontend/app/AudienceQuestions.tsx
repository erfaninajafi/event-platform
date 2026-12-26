'use client'
import {useRef,useState} from 'react'
import {api,deviceId,readLocal,writeLocal} from './common'

export default function AudienceQuestions({slug,enabled,connected}:{slug:string,enabled:boolean,connected:boolean}){
 const [expanded,O]=useState(false),[text,T]=useState(''),[busy,B]=useState(false),[error,E]=useState(''),[sent,S]=useState(false)
 const deviceRef=useRef('')
 const pending=useRef<{text:string,id:string}|null>(null)
 async function submit(){
  if(!enabled||!connected||busy||text.trim().length<3)return
  B(true);E('')
  try{
   const key='qa-device-'+slug
   let device=deviceRef.current||readLocal(key)
   if(!device||!(/^[a-f0-9]{32}$/.test(device))){device=deviceId();writeLocal(key,device)}
   deviceRef.current=device
   const value=text.trim()
   if(!pending.current||pending.current.text!==value)pending.current={text:value,id:deviceId()}
   await api('qa/'+encodeURIComponent(slug),{text:value,device,request_id:pending.current.id})
   pending.current=null;T('');S(true)
  }catch(e:any){E(e.message||'ارسال سؤال انجام نشد.')}
  finally{B(false)}
 }
 if(!enabled&&!expanded)return null
 return <section className="audience-qa" aria-label="پرسش و پاسخ پنل تخصصی">
  <button type="button" className="audience-qa-trigger" aria-expanded={expanded} onClick={()=>O(v=>!v)}><span>ارسال سؤال برای پنل تخصصی</span><span aria-hidden="true">{expanded?'−':'+'}</span></button>
  {expanded&&<div className="audience-qa-body">
   {!connected||!enabled?<p role="status">{connected?'پذیرش سؤال در حال حاضر بسته است.':'ارتباط قطع شده؛ پس از اتصال دوباره تلاش کنید.'}</p>:null}
   {sent?<div className="audience-qa-success" role="status"><strong>سؤال شما دریافت شد.</strong><p>مجری پس از بررسی، سؤال را برای طرح در پنل انتخاب می‌کند.</p><button type="button" onClick={()=>{S(false);E('')}} disabled={!enabled||!connected}>ارسال سؤال دیگر</button></div>:<form onSubmit={e=>{e.preventDefault();submit()}}>
    <label htmlFor="audience-qa-text">سؤال شما</label>
    <textarea id="audience-qa-text" rows={4} maxLength={600} minLength={3} required value={text} disabled={busy} onChange={e=>{T(e.target.value);E('')}} placeholder="سؤال خود را کوتاه و روشن بنویسید…"/>
    <div className="audience-qa-guidance"><small>نام، شماره تماس یا اطلاعات خصوصی وارد نکنید؛ سؤال تأییدشده ممکن است روی نمایشگر سالن دیده شود.</small><span>{text.length.toLocaleString('fa-IR')} / ۶۰۰</span></div>
    <button className="gold" disabled={busy||!enabled||!connected||text.trim().length<3}>{busy?'در حال ارسال…':'ارسال سؤال'}</button>
   </form>}
   {error&&<p role="alert">{error}</p>}
  </div>}
 </section>
}
