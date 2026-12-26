'use client'
import {useEffect,useRef,useState} from 'react'
import {api} from '../common'
export type WorkshopSummary={id:string,title:string,started_at:number,duration_minutes:number,closed_at:number|null}
export type WorkshopCounts={roles:Record<string,number>,total:number,follow_up:number}
export type WorkshopStatus={revision:number,active:WorkshopSummary|null,counts:WorkshopCounts}
export const workshopRoles:Record<string,string>={individual:'فراگیران',organization:'سازمان‌ها',teacher:'استادان و خبرگان'}
export function WorkshopMetrics({counts}:{counts:WorkshopCounts}){
 return <div className="workshop-metrics">{Object.entries(workshopRoles).map(([k,label])=><div key={k}><small>{label}</small><b>{(counts.roles[k]||0).toLocaleString('fa-IR')}</b></div>)}<div><small>کل پاسخ‌ها</small><b>{counts.total.toLocaleString('fa-IR')}</b></div></div>
}
export default function WorkshopQuick({slug,active}:{slug:string,active:boolean}){
 const [data,D]=useState<WorkshopStatus>(),[busy,B]=useState(false),[error,E]=useState(''),[refresh,F]=useState(0)
 const sending=useRef(false)
 const path='admin/workshop/'+encodeURIComponent(slug)
 useEffect(()=>{
  if(!active||!slug||busy)return
  let alive=true,t:ReturnType<typeof setTimeout>
  async function poll(){
   try{const x=await api(path+'/status');if(alive&&!sending.current){D(x);E('')}}
   catch(e:any){if(alive&&!sending.current)E(e.message)}
   finally{if(alive)t=setTimeout(poll,3500)}
  }
  poll();return()=>{alive=false;clearTimeout(t)}
 },[slug,active,busy,refresh])
 async function change(){
  if(!data||sending.current)return
  const opening=!data.active
  if(!confirm(opening?'کارگاه با آخرین طرح ذخیره‌شده (یا الگوی اولیه) آغاز شود؟':'پذیرش برگه‌های کارگاه بسته شود؟'))return
  sending.current=true;B(true);E('')
  try{D(await api(path,{revision:data.revision,action:opening?'open':'close'}))}
  catch(e:any){E(e.message)}
  finally{sending.current=false;B(false);F(n=>n+1)}
 }
 return <section className="panel workshop-quick">
  <div className="row"><h2 style={{flex:1}}>کنترل فعالیت کارگاهی</h2><a href={'/admin?section=workshop&event='+encodeURIComponent(slug)}>طراحی و نتایج کارگاه</a></div>
  {data?<><div className="row"><strong>{data.active?'کارگاه فعال: '+data.active.title:'کارگاه بسته است'}</strong><button disabled={busy} className={data.active?'alt':''} onClick={change}>{data.active?'پایان پذیرش برگه‌ها':'آغاز کارگاه'}</button></div>{data.active&&<WorkshopMetrics counts={data.counts}/>}</>:<p role="status">در حال دریافت وضعیت کارگاه…</p>}
  {error&&<p role="alert">{error}</p>}
 </section>
}
