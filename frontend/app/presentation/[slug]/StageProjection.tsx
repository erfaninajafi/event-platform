'use client'
import {useEffect,useRef,useState} from 'react'
import PdfStageViewer from './PdfStageViewer'
type Asset={id:string,kind:'pdf'|'mp4'|'webm',url:string}
type Stage={id:string,title:string,planned:string,minutes:number,public_speaker?:string,public_summary?:string}
function Video({url}:{url:string}){
 const ref=useRef<HTMLVideoElement>(null),[blocked,B]=useState(false),[error,E]=useState(false)
 useEffect(()=>{const video=ref.current;if(video){video.play().catch(()=>B(true))}},[url])
 return <div className="stage-video-wrap"><video ref={ref} src={url} controls playsInline preload="metadata" onPlay={()=>B(false)} onError={()=>E(true)}/>
 {blocked&&!error&&<button className="stage-video-play" onClick={()=>ref.current?.play().then(()=>B(false)).catch(()=>B(true))}>پخش ویدئو با صدا</button>}
 {error&&<p role="alert">پخش این فایل ممکن نیست. فرمت و کدک ویدئو را بررسی کنید.</p>}</div>
}
export default function StageProjection({stage,media,hasMedia,remaining,started}:{stage?:Stage|null,media?:Asset|null,hasMedia?:boolean,remaining:number,started?:number|null}){
 if(!stage)return <div className="presentation-centered"><h1>منتظر آغاز بخش بعدی باشید</h1></div>
 const a=Math.max(0,Math.floor(Math.abs(remaining))),clock=String(Math.floor(a/60)).padStart(2,'0')+':'+String(a%60).padStart(2,'0')
 return <div className={'stage-deck'+(media||hasMedia?' stage-deck-media':'')}>
  <div className="stage-deck-heading"><div><h1>{stage.title}</h1>{stage.public_speaker&&<h2>{stage.public_speaker}</h2>}{stage.public_summary&&<p>{stage.public_summary}</p>}</div><div className="stage-deck-time"><span>{remaining<0?'زمان اضافه':'زمان باقی‌مانده'}</span><strong dir="ltr">{remaining<0?'+':''}{clock}</strong><small>{stage.planned} · {stage.minutes.toLocaleString('fa-IR')} دقیقه</small></div></div>
  {hasMedia&&!media&&<div className="stage-resource-waiting"><strong>منبع ارائه آماده است</strong><p>در انتظار اشتراک منبع توسط مدیر نشست</p></div>}
  {media&&<div className="stage-deck-player" key={stage.id+'-'+started+'-'+media.id}>{media.kind==='pdf'?<PdfStageViewer url={media.url}/>:<Video url={media.url}/>}</div>}
 </div>
}
