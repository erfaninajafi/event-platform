'use client'
import {useEffect,useState} from 'react'
import {api} from '../common'
import ThemedSelect from '../ThemedSelect'
type Run={id:string,title:string,started_at:number,closed_at:number|null}
type State={revision:number,active:Run|null,count:number,history:Run[],config:{metrics:Record<string,string>}}
type Result={run:Run&{config:{metrics:Record<string,string>}},total:number,page_size:number,stats:Record<string,{average:number|null,distribution:number[]}>,rows:{role:string,created_at:number,ratings:Record<string,number>,benefit:string,improvement:string}[]}
const roles:Record<string,string>={all:'همه مخاطبان',individual:'فراگیر',organization:'نماینده سازمان',teacher:'استاد یا خبره',other:'سایر',unspecified:'بدون اعلام'}
const fa=(n:number)=>n.toLocaleString('fa-IR')
const date=(n:number)=>new Date(n*1000).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'})
export function EvaluationPanel({slug,active,compact=false}:{slug:string,active:boolean,compact?:boolean}){
 const [state,S]=useState<State>(),[uid,U]=useState(''),[role,R]=useState('all'),[offset,O]=useState(0),[result,T]=useState<Result>(),[busy,B]=useState(false),[error,E]=useState(''),[refresh,F]=useState(0)
 useEffect(()=>{if(!active||!slug||busy)return;let alive=true,t:ReturnType<typeof setTimeout>;async function poll(){try{const d=await api('admin/evaluation/'+encodeURIComponent(slug));if(alive){S(d);E('')}}catch(e:any){if(alive)E(e.message)}finally{if(alive)t=setTimeout(poll,4000)}}poll();return()=>{alive=false;clearTimeout(t)}},[slug,active,busy,refresh])
 useEffect(()=>{if(compact||!active||!uid||!slug||busy)return;let alive=true,t:ReturnType<typeof setTimeout>;async function poll(){try{const r=await api('admin/evaluation/'+encodeURIComponent(slug)+'/run/'+uid+'?role='+role+'&offset='+offset);if(alive)T(r)}catch(e:any){if(alive)E(e.message)}finally{if(alive)t=setTimeout(poll,4000)}}poll();return()=>{alive=false;clearTimeout(t)}},[slug,active,compact,uid,role,offset,busy,refresh])
 async function action(act:'open'|'close'){
  if(!state||busy||error)return
  if(!confirm(act==='open'?'نوبت جدید ارزیابی برای مخاطبان باز شود؟':'پذیرش ارزیابی بسته شود؟ پاسخ‌های قبلی محفوظ می‌مانند.'))return
  B(true);E('')
  try{const d=await api('admin/evaluation/'+encodeURIComponent(slug),{action:act,revision:state.revision});S({...state,...d});if(d.active){U(d.active.id);O(0);T(undefined)}}catch(e:any){E(e.message)}finally{B(false);F(v=>v+1)}
 }
 return <section className="panel evaluation-admin" dir="rtl"><div className="row"><h2 style={{flex:1}}>ارزیابی اثربخشی نشست</h2><button className="alt" disabled={busy} onClick={()=>F(x=>x+1)}>به‌روزرسانی</button></div>
  {error&&<p role="alert">{error}</p>}
  {state?<><div className="row"><div className="metric">وضعیت<b>{state.active?'فعال':'بسته'}</b></div><div className="metric">پاسخ نوبت فعال<b>{fa(state.count)}</b></div><button disabled={busy||!!error} onClick={()=>action(state.active?'close':'open')}>{state.active?'پایان ارزیابی':'آغاز ارزیابی جدید'}</button><a href={'/evaluation/'+encodeURIComponent(slug)} target="_blank" rel="noopener noreferrer">صفحه مخاطب</a>{compact&&<a href="/admin?section=evaluation">نتایج و تاریخچه</a>}</div>
  {!compact&&<><details><summary>شاخص‌های فرم ارزیابی</summary><ul>{Object.values(state.config.metrics).map(v=><li key={v}>{v}</li>)}</ul><p>دو سؤال متنی اختیاری درباره دستاورد و پیشنهاد بهبود نیز وجود دارد.</p></details>
  <div className="row"><label>نوبت ارزیابی<ThemedSelect value={uid} onChange={e=>{U(e.target.value);O(0);T(undefined)}}><option value="">انتخاب نوبت</option>{state.history.map(h=><option key={h.id} value={h.id}>{date(h.started_at)} — {h.closed_at?'پایان یافته':'فعال'}</option>)}</ThemedSelect></label><label>گروه مخاطب<ThemedSelect value={role} onChange={e=>{R(e.target.value);O(0);T(undefined)}}>{Object.entries(roles).map(([k,v])=><option key={k} value={k}>{v}</option>)}</ThemedSelect></label>{uid&&<a href={'/api/admin/evaluation/'+encodeURIComponent(slug)+'/run/'+uid+'/csv?role='+role} download>خروجی CSV</a>}</div>
  {result&&<><h3>نتایج تجمیعی · {fa(result.total)} پاسخ</h3><div className="evaluation-metrics">{Object.entries(result.run.config.metrics).map(([id,title])=>{const s=result.stats[id];return <div key={id} className="evaluation-metric"><h4>{title}</h4><strong>{s.average===null?'بدون پاسخ':fa(s.average)+' از ۵'}</strong>{s.distribution.map((n,i)=><div className="evaluation-bar" key={i}><span>{fa(i+1)}</span><progress max={result.total||1} value={n}/><span>{fa(n)}</span></div>)}</div>})}</div>
  <h3>پاسخ‌های خصوصی</h3>{!result.rows.length&&<p>پاسخی برای نمایش نیست.</p>}{result.rows.map((r,i)=><article className="evaluation-response" key={offset+i}><b>{roles[r.role]} · {date(r.created_at)}</b><p>{Object.entries(r.ratings).map(([k,n])=>result.run.config.metrics[k]+': '+fa(n)).join(' — ')}</p>{r.benefit&&<p>دستاورد: {r.benefit}</p>}{r.improvement&&<p>پیشنهاد: {r.improvement}</p>}</article>)}<div className="row"><button className="alt" disabled={!offset} onClick={()=>{O(Math.max(0,offset-result.page_size));T(undefined)}}>قبلی</button><button className="alt" disabled={offset+result.page_size>=result.total} onClick={()=>{O(offset+result.page_size);T(undefined)}}>بعدی</button></div></>}
  </>}</>:<p>در حال دریافت وضعیت…</p>}
 </section>
}
export default function EvaluationAdmin({events,active}:{events:any[],active:boolean}){
 const [selected,S]=useState('')
 const slug=events.some(e=>e.slug===selected)?selected:events[0]?.slug||''
 return <><section className="panel"><label>همایش<ThemedSelect value={slug} onChange={e=>S(e.target.value)}>{events.map(e=><option key={e.slug} value={e.slug}>{e.title}</option>)}</ThemedSelect></label></section>{slug&&<EvaluationPanel key={slug} slug={slug} active={active}/>}</>
}
