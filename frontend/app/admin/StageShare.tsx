'use client'
import {useEffect,useState} from 'react'
import {api} from '../common'
import PdfStageViewer from '../presentation/[slug]/PdfStageViewer'
type Asset={stage_id:string,id:string,kind:'pdf'|'mp4'|'webm',filename:string,size:number}
type Listing={items:Asset[],active_id:string|null,shared_media_id:string|null}
export default function StageShare({slug,stage,active,disabled,onChanged}:{slug:string,stage:string,active:boolean,disabled:boolean,onChanged:()=>void}){
 const [data,D]=useState<Listing>(),[busy,B]=useState(false),[preview,P]=useState(false),[error,E]=useState(''),[pollError,PE]=useState(''),[notice,N]=useState('')
 const base='admin/stage-media/'+encodeURIComponent(slug),path=base+'/'+encodeURIComponent(stage)
 useEffect(()=>{
  if(!active||busy)return
  let alive=true,t:ReturnType<typeof setTimeout>
  async function refresh(){
   try{const d=await api(base);if(alive){D(d);PE('')}}catch(e:any){if(alive)PE(e.message)}
   finally{if(alive)t=setTimeout(refresh,2500)}
  }
  refresh()
  return()=>{alive=false;clearTimeout(t)}
 },[base,active,busy])
 const file=data?.items.find(i=>i.stage_id===stage)
 const shared=!!file&&data?.shared_media_id===file.id&&data.active_id===stage
 const ready=!!file&&data?.active_id===stage
 async function change(action:'share'|'hide'){
  if(!ready||busy||disabled)return
  B(true);E('');N('')
  try{
   await api(path+'/'+action,{})
   D(await api(base))
   N(action==='share'?'منبع برای نمایشگر سالن منتشر شد.':'اشتراک منبع متوقف شد.')
   onChanged()
  }catch(e:any){E(e.message)}finally{B(false)}
 }
 return <section className="panel stage-share-control">
  <div className="row"><h2>منبع ارائه بخش جاری</h2>{file&&<span className={'stage-share-status'+(shared?' is-shared':'')}>{shared?'در حال اشتراک':'آماده اشتراک'}</span>}</div>
  {!data&&!error&&<p role="status">در حال بررسی فایل بخش…</p>}
  {data&&!file&&<p>فایلی برای این بخش متصل نشده است. در ویرایش برنامه، فایل ارائه را بارگذاری کنید.</p>}
  {file&&<><p dir="auto" className="stage-share-filename">{file.filename} · {(file.size/1048576).toLocaleString('fa-IR',{maximumFractionDigits:2})} مگابایت</p>
   <div className="row">
    <button type="button" disabled={!ready||busy||disabled||shared} onClick={()=>change('share')}>اشتراک منبع</button>
    <button type="button" className="alt" disabled={!ready||busy||disabled||!shared} onClick={()=>change('hide')}>توقف اشتراک</button>
    <button type="button" className="alt" onClick={()=>P(v=>!v)}>{preview?'بستن پیش‌نمایش':'پیش‌نمایش خصوصی'}</button>
   </div>
   {preview&&<div className="stage-share-preview" key={file.id}>{file.kind==='pdf'?<PdfStageViewer url={'/api/'+path+'/preview'}/>:<video src={'/api/'+path+'/preview'} controls playsInline preload="metadata"/>}</div>}
   {preview&&<a href={'/api/'+path+'/preview'} target="_blank" rel="noopener noreferrer">باز کردن فایل در تب جدا</a>}
  </>}
  {(error||pollError)&&<p role="alert">{error||pollError}</p>}{notice&&<p role="status">{notice}</p>}
 </section>
}
