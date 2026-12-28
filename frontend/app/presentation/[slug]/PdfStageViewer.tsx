'use client'
import {useEffect,useRef,useState} from 'react'

async function detail(response:Response){
 const body=await response.json().catch(()=>({}))
 return typeof body.detail==='string'?body.detail:'دریافت فایل انجام نشد.'
}
export default function PdfStageViewer({url}:{url:string}){
 const [pages,C]=useState(0),[page,P]=useState(1),[fit,F]=useState(true),[image,I]=useState(''),[metaError,ME]=useState(''),[pageError,PE]=useState(''),[retry,R]=useState(0)
 const viewport=useRef<HTMLDivElement>(null)
 useEffect(()=>{
  const controller=new AbortController()
  C(0);P(1);ME('')
  async function load(){
   try{
    const response=await fetch(url+'/pdf-info',{cache:'no-store',signal:controller.signal})
    if(!response.ok)throw Error(await detail(response))
    const data=await response.json()
    if(!Number.isInteger(data.pages)||data.pages<1)throw Error('تعداد صفحات معتبر نیست.')
    if(!controller.signal.aborted)C(data.pages)
   }catch(e:any){if(!controller.signal.aborted)ME(e.message||'PDF باز نشد.')}
  }
  load()
  return()=>controller.abort()
 },[url,retry])
 useEffect(()=>{
  if(!pages)return
  const controller=new AbortController();let objectUrl=''
  I('');PE('')
  if(viewport.current)viewport.current.scrollTo(0,0)
  async function load(){
   try{
    const response=await fetch(url+'/pdf-page/'+page,{cache:'no-store',signal:controller.signal})
    if(!response.ok)throw Error(await detail(response))
    const blob=await response.blob()
    if(controller.signal.aborted)return
    if(blob.type!=='image/png')throw Error('تصویر صفحه معتبر نیست.')
    objectUrl=URL.createObjectURL(blob);I(objectUrl)
   }catch(e:any){if(!controller.signal.aborted)PE(e.message||'صفحه PDF باز نشد.')}
  }
  load()
  return()=>{controller.abort();if(objectUrl)URL.revokeObjectURL(objectUrl)}
 },[url,pages,page,retry])
 function navigate(n:number){if(n>=1&&n<=pages&&n!==page){I('');PE('');P(n)}}
 function toggleFit(){F(v=>!v);if(viewport.current)viewport.current.scrollTo(0,0)}
 const error=metaError||pageError
 return <div className="stage-pdf-viewer">
  <div ref={viewport} className={'stage-pdf-viewport'+(fit?'':' is-width')} aria-label="صفحه PDF">
   {error?<div className="stage-pdf-state" role="alert"><p>{error}</p><button type="button" className="alt" onClick={()=>R(n=>n+1)}>تلاش مجدد</button><a href={url} target="_blank" rel="noopener noreferrer">باز کردن PDF</a></div>:
    image?<img src={image} alt={'صفحه '+page+' از '+pages} onError={()=>PE('تصویر صفحه باز نشد.')}/>:<p className="stage-pdf-state" role="status">در حال آماده‌سازی PDF…</p>}
  </div>
  <div className="stage-pdf-toolbar" role="group" aria-label="کنترل صفحات PDF">
   <button type="button" className="alt" disabled={page<=1||!pages} onClick={()=>navigate(page-1)} aria-label="صفحه قبلی">قبلی</button>
   <span className="stage-pdf-count" dir="ltr">{page.toLocaleString('fa-IR')} / {pages?pages.toLocaleString('fa-IR'):'—'}</span>
   <button type="button" className="alt" disabled={!pages||page>=pages} onClick={()=>navigate(page+1)} aria-label="صفحه بعدی">بعدی</button>
   <button type="button" className="alt stage-pdf-fit" disabled={!pages} aria-pressed={fit} onClick={toggleFit}>{fit?'اندازه عرض':'صفحه کامل'}</button>
  </div>
 </div>
}
