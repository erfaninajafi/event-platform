'use client'
import {useEffect,useRef,useState} from 'react'
import {api} from '../common'
type Asset={stage_id:string,id:string,kind:string,filename:string,size:number}
export default function StageMedia({slug,stage,active,disabled}:{slug:string,stage:string,active:boolean,disabled:boolean}){
 const [asset,A]=useState<Asset>(),[picked,P]=useState<File>(),[busy,B]=useState(false),[error,E]=useState(''),[progress,G]=useState<number|null>(null),[loaded,L]=useState(false)
 const input=useRef<HTMLInputElement>(null),request=useRef<XMLHttpRequest|null>(null),alive=useRef(true)
 const base='admin/stage-media/'+encodeURIComponent(slug)
 useEffect(()=>{alive.current=true;let done=false;L(false);api(base).then(d=>{if(!done){A(d.items.find((i:Asset)=>i.stage_id===stage));L(true)}}).catch(e=>{if(!done)E(e.message)})
  return()=>{done=true;alive.current=false;request.current?.abort()}},[base,stage])
 function upload(){
  if(!picked||busy||disabled||active||!loaded)return
  const kind=picked.name.split('.').pop()?.toLowerCase(),max=(kind==='pdf'?25:256)*1048576
  if(!['mp4','webm','pdf'].includes(kind||'')||picked.size>max){E('فایل یا حجم آن مجاز نیست.');return}
  if(asset&&!confirm('فایل قبلی با فایل جدید جایگزین شود؟'))return
  B(true);E('');G(0)
  const form=new FormData();form.append('file',picked)
  const xhr=new XMLHttpRequest();request.current=xhr
  xhr.open('POST','/api/'+base+'/'+encodeURIComponent(stage)+'/upload');xhr.setRequestHeader('X-Event','1');xhr.responseType='json'
  xhr.upload.onprogress=e=>{if(e.lengthComputable&&alive.current)G(Math.round(e.loaded/e.total*100))}
  xhr.onload=()=>{if(!alive.current)return;if(xhr.status>=200&&xhr.status<300){A(xhr.response);P(undefined);if(input.current)input.current.value=''}else E(typeof xhr.response?.detail==='string'?xhr.response.detail:'بارگذاری انجام نشد. حجم و اتصال را بررسی کنید.')}
  xhr.onerror=()=>{if(alive.current)E('ارتباط هنگام بارگذاری قطع شد.')}
  xhr.onloadend=()=>{if(alive.current){B(false);G(null)}request.current=null}
  xhr.send(form)
 }
 async function remove(){if(!asset||busy||active||disabled||!confirm('فایل ارائه این بخش حذف شود؟'))return;B(true);E('')
  try{await api(base+'/'+encodeURIComponent(stage)+'/remove',{});A(undefined)}catch(e:any){E(e.message)}finally{B(false)}}
 return <div className="stage-media-admin"><strong>فایل ارائه بخش (اشتراک دستی)</strong>
  {!loaded&&!error&&<p>در حال دریافت وضعیت فایل…</p>}
  {asset?<p>{asset.filename} · {(asset.size/1048576).toLocaleString('fa-IR',{maximumFractionDigits:2})} مگابایت <a href={'/api/'+base+'/'+encodeURIComponent(stage)+'/preview'} target="_blank" rel="noopener noreferrer">پیش‌نمایش خصوصی</a></p>:loaded?<p>هنوز فایل ارائه متصل نشده است.</p>:null}
  {active?<p>تا پایان بخش، فایل قابل تغییر نیست.</p>:<><label>انتخاب MP4، WebM (تا ۲۵۶ مگابایت) یا PDF (تا ۲۵ مگابایت)<input ref={input} type="file" accept=".mp4,.webm,.pdf,video/mp4,video/webm,application/pdf" disabled={busy||disabled||!loaded} onChange={e=>P(e.target.files?.[0])}/></label>
  <div className="row"><button type="button" className="alt" onClick={upload} disabled={!picked||busy||disabled||!loaded}>{busy?'در حال انجام…':asset?'جایگزینی فایل':'بارگذاری فایل'}</button>{asset&&<button type="button" className="alt" onClick={remove} disabled={busy||disabled}>حذف فایل</button>}</div></>}
  {progress!==null&&<div><progress max={100} value={progress}/><small>{progress===100?'در حال ذخیره فایل…':progress.toLocaleString('fa-IR')+'٪'}</small></div>}{error&&<p role="alert">{error}</p>}
 </div>
}
