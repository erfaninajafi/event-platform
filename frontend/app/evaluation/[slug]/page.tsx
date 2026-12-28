'use client'
import {useParams} from 'next/navigation'
import {useEffect,useRef,useState} from 'react'
import {api,deviceId,readLocal,writeLocal} from '../../common'
import ThemedSelect from '../../ThemedSelect'
type Run={id:string,title:string,config:{metrics:Record<string,string>}}
const labels=['بسیار کم','کم','متوسط','زیاد','بسیار زیاد']
function Survey({slug,run,connected}:{slug:string,run:Run,connected:boolean}){
 const [ratings,R]=useState<Record<string,number>>({}),[role,U]=useState('unspecified'),[benefit,F]=useState(''),[improvement,I]=useState(''),[done,D]=useState(false),[busy,B]=useState(false),[error,E]=useState('')
 const sending=useRef(false),device=useRef('')
 useEffect(()=>{D(!!readLocal('evaluation-sent-'+run.id))},[run.id])
 async function send(){
  if(sending.current||!connected||Object.keys(ratings).length!==Object.keys(run.config.metrics).length)return
  sending.current=true;B(true);E('')
  try{
   if(!device.current){device.current=readLocal('evaluation-device-'+run.id)||deviceId();writeLocal('evaluation-device-'+run.id,device.current)}
   await api('evaluation/'+encodeURIComponent(slug)+'/'+run.id+'/submit',{device:device.current,role,ratings,benefit,improvement})
   writeLocal('evaluation-sent-'+run.id,'1');D(true)
  }catch(e:any){if(e.message==='پاسخ این مرورگر قبلاً ثبت شده است.'){writeLocal('evaluation-sent-'+run.id,'1');D(true)}else E(e.message)}
  finally{sending.current=false;B(false)}
 }
 if(done)return <section className="evaluation-card"><h1>از بازخورد شما سپاسگزاریم</h1><p>ارزیابی شما ثبت شده است.</p><a href={'/join/'+encodeURIComponent(slug)}>بازگشت به نشست</a></section>
 return <form className="evaluation-card" onSubmit={e=>{e.preventDefault();send()}}>
  <h1>{run.title}</h1><p>به هر شاخص از ۱ (بسیار کم) تا ۵ (بسیار زیاد) امتیاز دهید. نام و شماره تماس دریافت نمی‌شود.</p>
  <progress max={Object.keys(run.config.metrics).length} value={Object.keys(ratings).length} aria-label="پیشرفت ارزیابی"/>
  <fieldset disabled={busy||!connected}>
   <label>نوع مخاطب (اختیاری)<ThemedSelect value={role} onChange={e=>U(e.target.value)}><option value="unspecified">بدون اعلام</option><option value="individual">فراگیر</option><option value="organization">نماینده سازمان</option><option value="teacher">استاد یا خبره</option><option value="other">سایر</option></ThemedSelect></label>
   {Object.entries(run.config.metrics).map(([id,title])=><fieldset className="evaluation-question" key={id}><legend>{title}</legend><div className="evaluation-scale">{labels.map((label,i)=><label key={i} className={ratings[id]===i+1?'evaluation-selected':''}><input type="radio" name={id} value={i+1} checked={ratings[id]===i+1} onChange={()=>R(v=>({...v,[id]:i+1}))} required/><b>{(i+1).toLocaleString('fa-IR')}</b><small>{label}</small></label>)}</div></fieldset>)}
   <label>مهم‌ترین دستاورد شما از نشست (اختیاری)<textarea rows={3} maxLength={1000} value={benefit} onChange={e=>F(e.target.value)}/></label>
   <label>پیشنهاد برای بهبود نشست‌های آینده (اختیاری)<textarea rows={3} maxLength={1000} value={improvement} onChange={e=>I(e.target.value)}/></label>
   <p>لطفاً اطلاعات هویتی و تماس یا اطلاعات محرمانه را در پاسخ‌های متنی وارد نکنید.</p>
  </fieldset>
  {error&&<p role="alert">{error}</p>}
  <button type="submit" disabled={busy||!connected||Object.keys(ratings).length!==Object.keys(run.config.metrics).length}>{busy?'در حال ثبت…':'ثبت ارزیابی'}</button>
 </form>
}
export default function EvaluationPage(){
 const {slug}=useParams<{slug:string}>()
 const [data,S]=useState<Run|null|undefined>(),[error,E]=useState(false)
 useEffect(()=>{let alive=true,t:ReturnType<typeof setTimeout>;S(undefined);E(false);async function poll(){try{const d=await api('evaluation/'+encodeURIComponent(slug));if(alive){S(d.run);E(false)}}catch{if(alive)E(true)}finally{if(alive)t=setTimeout(poll,2500)}}poll();return()=>{alive=false;clearTimeout(t)}},[slug])
 return <main className="audience-shell evaluation-shell" dir="rtl"><a className="workshop-back" href={'/join/'+encodeURIComponent(slug)}>بازگشت به درگاه مشارکت</a>{error&&<p role="alert">اتصال برقرار نیست؛ در حال تلاش مجدد.</p>}{data?<Survey key={data.id} slug={slug} run={data} connected={!error}/>:<section className="evaluation-card"><h1>{data===undefined?'در حال دریافت ارزیابی…':'ارزیابی در حال حاضر فعال نیست'}</h1><p>پس از فعال‌سازی، فرم به‌صورت خودکار نمایش داده می‌شود.</p></section>}</main>
}
