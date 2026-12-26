'use client'
import ThemedSelect from './ThemedSelect'
import {useEffect,useState,useRef} from 'react'
import {api,deviceId,readLocal,writeLocal} from './common'
import EventArtwork from './event-artwork'
export const kinds:Record<string,string>={text:'پاسخ کوتاه',long:'پاسخ تشریحی',radio:'تک‌انتخابی',check:'چندانتخابی',select:'فهرست کشویی',score:'امتیاز ۱ تا ۵',yes:'بله یا خیر'}
export const options=(q:any):string[]=>q.type==='yes'?['بله','خیر']:q.type==='score'?Array.from('۱۲۳۴۵'):q.options
export function Box({q,value,set}:{q:any,value:any,set:(v:any)=>void}){
 const opts=options(q)||[],multi=q.type==='check'
 return <section className={'question '+q.style}><h2>{q.title}{q.required?' *':''}</h2>{q.hint&&<p>{q.hint}</p>}
 {q.type==='text'?<input aria-label={q.title} maxLength={250} value={value||''} onChange={a=>set(a.target.value)}/>:q.type==='long'?<textarea aria-label={q.title} rows={5} maxLength={2000} value={value||''} onChange={a=>set(a.target.value)}/>:q.type==='select'?<ThemedSelect aria-label={q.title} value={value||''} onChange={a=>set(a.target.value)}><option value="">انتخاب کنید</option>{opts.map((x,i)=><option key={i}>{x}</option>)}</ThemedSelect>:<div className={'question-options '+(q.type==='score'?'question-options--score':q.type==='yes'?'question-options--binary':'question-options--list')} role="group" aria-label={q.title} dir={q.type==='score'?'ltr':undefined}>{opts.map((x,i)=>{
 const on=multi?(Array.isArray(value)&&value.includes(x)):value===x
 const indicator=q.type==='radio'||q.type==='check'
 return <button key={i} type="button" aria-pressed={!!on} className="choice" onClick={()=>set(multi?(on?value.filter((v:string)=>v!==x):[...(Array.isArray(value)?value:[]),x]):on?'':x)}>
 {indicator&&<span aria-hidden="true" className={'choice-indicator'+(multi?' choice-indicator--check':'')}>{on?(multi?'✓':'●'):''}</span>}
 <span className="choice-label" dir="auto">{x}</span>
 </button>})}</div>}
 </section>
}
export function Path({event,run,preview=false}:{event:any,run:any,preview?:boolean}){
 const cfg=run.config, device=useRef('')
 const [start,S]=useState(cfg.intro),[role,R]=useState(''),[i,I]=useState(0),[a,A]=useState<any>({}),[done,D]=useState(false),[busy,B]=useState(false),[error,X]=useState('')
 useEffect(()=>{if(!preview)D(!!readLocal('sent-'+run.id))},[run.id,preview])
 const questions=cfg.questions.filter((q:any)=>!q.role||q.role===role),q=questions[i],last=i===questions.length-1
 async function next(){
 if(busy)return; X('')
 if(!last){I(i+1);return}
 if(preview){D(true);return}
 B(true)
 try{
 if(!device.current)device.current=readLocal('device-'+run.id)||deviceId();writeLocal('device-'+run.id,device.current)
 await api('respond/'+run.id,{device:device.current,role,answers:a});D(true);writeLocal('sent-'+run.id,'1')
 }catch(e:any){if(e.message==='پاسخ این مرورگر قبلاً ثبت شده است.'){D(true);writeLocal('sent-'+run.id,'1')}else X(e.message)}finally{B(false)}
 }
 return <div className="public" style={{background:'radial-gradient(ellipse at 38% 36%, '+event.color+', #02191d 88%)'}}>
 {done?<main className="flow"><strong>{event.title}</strong><div className="success-mark" aria-hidden="true">✓</div><h1 role="status">{cfg.end}</h1></main>:start?<section className="hero"><div className="brand">{event.logo&&<img src={event.logo} width="58" alt=""/>}{event.organizer}</div><div className="partner">{event.partner}</div><EventArtwork partner={event.partner} preview={preview}/><div className="copy"><h1>{event.title}</h1><h2>{event.slogan}</h2><p>{event.description}</p></div><div><button className="gold" onClick={()=>S(false)}>{cfg.start}</button></div></section>:
 <main className="flow"><strong>{event.title}</strong>
 {(cfg.intro||role||i>0)&&<button className="back" disabled={busy} onClick={()=>{X('');if(i)I(i-1);else if(role){R('');A({})}else S(true)}}>{cfg.backLabel||"بازگشت"}</button>}
 {cfg.roles.length>0&&!role?<><h1>{cfg.roleTitle}</h1><div className={cfg.roleStyle==="grid"?"role-grid":""}>{cfg.roles.map((r:string)=><button className="choice" key={r} onClick={()=>R(r)}>{r}</button>)}</div></>:q?<>{questions.length>1&&<><p className="step-label">سؤال {(i+1).toLocaleString('fa-IR')} از {questions.length.toLocaleString('fa-IR')}</p><progress aria-label="پیشرفت پاسخ‌گویی" value={i+1} max={questions.length}/></>}<Box q={q} value={a[q.id]} set={v=>A({...a,[q.id]:v})}/>
 <button className="gold" disabled={busy||q.required&&!(Array.isArray(a[q.id])?a[q.id].length:a[q.id]?.trim())} onClick={next}>{busy?'در حال ارسال…':last?cfg.submit:(cfg.nextLabel||'ادامه')}</button></>:<p>سؤالی برای این نقش وجود ندارد.</p>}
 <p role="alert">{error}</p></main>}</div>
}
