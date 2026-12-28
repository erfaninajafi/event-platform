'use client'
import {useEffect,useRef,useState} from 'react'
import {api} from '../common'
import ThemedSelect from '../ThemedSelect'
const categories:Record<string,string>={intro:'معرفی و راهنما',slides:'اسلاید و ارائه',learning:'منابع یادگیری',cooperation:'مسیرهای همکاری',reports:'گزارش و جمع‌بندی',other:'سایر'}
type Item={id:string,title:string,description:string,category:string,order:number,kind:'pdf'|'link',url:string,filename:string,size:number,published:boolean,revision:number}
type Data={items:Item[],used:number,max_total:number,max_file:number,max_items:number}
type Form={title:string,description:string,category:string,order:number,url:string,kind:'pdf'|'link'}
const fresh=():Form=>({title:'',description:'',category:'intro',order:100,url:'',kind:'pdf'})
const mb=(n:number)=>(n/1048576).toLocaleString('fa-IR',{maximumFractionDigits:2})
function Manager({slug,active}:{slug:string,active:boolean}){
 const [data,D]=useState<Data>(),[draft,F]=useState<Form>(fresh),[editing,E]=useState<Item>(),[file,Q]=useState<File>(),[busy,B]=useState(false),[error,X]=useState(''),[notice,N]=useState(''),[filter,K]=useState('all')
 const fileRef=useRef<HTMLInputElement>(null),lock=useRef(false),seq=useRef(0)
 const base='admin/resources/'+encodeURIComponent(slug)
 async function load(){const id=++seq.current;try{const d=await api(base);if(id===seq.current){D(d);X('')}}catch(e:any){if(id===seq.current)X(e.message)}}
 useEffect(()=>{if(active)load();return()=>{seq.current++}},[active,slug])
 function patch(p:Partial<Form>){F(v=>({...v,...p}));X('');N('')}
 function reset(){F(fresh());E(undefined);Q(undefined);if(fileRef.current)fileRef.current.value=''}
 async function run(fn:()=>Promise<any>,message:string,clear=false){
  if(lock.current)return
  lock.current=true;B(true);X('');N('')
  try{await fn();if(clear)reset();N(message);await load()}catch(e:any){X(e.message)}finally{lock.current=false;B(false)}
 }
 async function save(){
  if(!draft.title.trim()||(!editing&&draft.kind==='pdf'&&!file))return
  const details={title:draft.title,description:draft.description,category:draft.category,order:draft.order}
  if(editing){await run(()=>api(base+'/'+editing.id+'/edit',{...details,revision:editing.revision,url:draft.kind==='link'?draft.url:''}),'مشخصات ذخیره شد.',true);return}
  if(draft.kind==='link'){await run(()=>api(base+'/link',{...details,url:draft.url}),'پیوند به‌صورت پیش‌نویس ثبت شد.',true);return}
  if(!file)return
  if(file.size>10*1048576){X('حداکثر حجم فایل ۱۰ مگابایت است.');return}
  const body=new FormData();Object.entries(details).forEach(([k,v])=>body.append(k,String(v)));body.append('file',file)
  await run(()=>api(base+'/upload',body),'فایل به‌صورت پیش‌نویس ثبت شد.',true)
 }
 function action(item:Item,act:'publish'|'hide'|'delete'){
  if(!confirm(act==='publish'?'این منبع برای همه مخاطبان منتشر شود؟':act==='hide'?'دسترسی عمومی این منبع بسته شود؟':'این پیش‌نویس برای همیشه حذف شود؟'))return
  run(()=>api(base+'/'+item.id+'/action',{action:act,revision:item.revision}),act==='delete'?'منبع حذف شد.':'وضعیت انتشار تغییر کرد.',editing?.id===item.id)
 }
 const items=data?.items.filter(i=>filter==='all'||(filter==='published'?i.published:!i.published))||[]
 return <section className="panel resource-manager"><div className="row"><h2 style={{flex:1}}>مرکز مستندات نشست</h2><a href={'/resources/'+encodeURIComponent(slug)} target="_blank" rel="noopener noreferrer">صفحه عمومی</a><button type="button" className="alt" disabled={busy} onClick={load}>به‌روزرسانی</button></div>
  {data&&<div className="row"><div className="metric">منابع<b>{data.items.length.toLocaleString('fa-IR')} / {data.max_items.toLocaleString('fa-IR')}</b></div><div className="metric">منتشرشده<b>{data.items.filter(x=>x.published).length.toLocaleString('fa-IR')}</b></div><div className="metric">فضا (مگابایت)<b>{mb(data.used)} / {mb(data.max_total)}</b></div></div>}
  {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  <form className="resource-editor" onSubmit={e=>{e.preventDefault();save()}}>
   <h3>{editing?'ویرایش مشخصات منبع':'افزودن منبع'}</h3>
   <fieldset disabled={busy||!data}>
    <label>نوع منبع<ThemedSelect disabled={!!editing} value={draft.kind} onChange={e=>{patch({kind:e.target.value as Form['kind'],url:''});Q(undefined)}}><option value="pdf">فایل PDF</option><option value="link">پیوند HTTPS</option></ThemedSelect></label>
    <label>عنوان<input required maxLength={150} value={draft.title} onChange={e=>patch({title:e.target.value})}/></label>
    <label>توضیحات<textarea maxLength={1000} rows={3} value={draft.description} onChange={e=>patch({description:e.target.value})}/></label>
    <div className="row"><label>دسته‌بندی<ThemedSelect value={draft.category} onChange={e=>patch({category:e.target.value})}>{Object.entries(categories).map(([k,v])=><option key={k} value={k}>{v}</option>)}</ThemedSelect></label><label>ترتیب (کمتر، زودتر)<input type="number" min={0} max={999} required value={draft.order} onChange={e=>patch({order:Number(e.target.value)})}/></label></div>
    {draft.kind==='link'?<label>نشانی HTTPS<input required type="url" dir="ltr" maxLength={1000} value={draft.url} onChange={e=>patch({url:e.target.value})}/></label>:editing?<p>فایل: {editing.filename} — برای جایگزینی، فایل جدید اضافه کنید.</p>:<label>فایل PDF (حداکثر ۱۰ مگابایت)<input ref={fileRef} required type="file" accept=".pdf,application/pdf" onChange={e=>Q(e.target.files?.[0])}/></label>}
    <div className="row"><button type="submit">{busy?'در حال ثبت…':editing?'ذخیره تغییرات':'ذخیره پیش‌نویس'}</button>{editing&&<button type="button" className="alt" onClick={reset}>انصراف</button>}</div>
   </fieldset>
  </form>
  <div className="row"><h3 style={{flex:1}}>فهرست منابع</h3><ThemedSelect value={filter} onChange={e=>K(e.target.value)}><option value="all">همه</option><option value="published">منتشرشده</option><option value="draft">پیش‌نویس / مخفی</option></ThemedSelect></div>
  {!items.length&&<p>منبعی برای نمایش وجود ندارد.</p>}
  {items.map(i=><article className="resource-item" key={i.id}><div className="resource-meta"><span>{categories[i.category]} · {i.kind==='pdf'?'PDF':'پیوند'}</span><b className={i.published?'resource-published':'resource-draft'}>{i.published?'منتشرشده':'مخفی'}</b></div><h3>{i.title}</h3>{i.description&&<p>{i.description}</p>}{i.kind==='pdf'&&<small>{i.filename} · {mb(i.size)} مگابایت</small>}
  <div className="row"><a href={i.kind==='pdf'?'/api/'+base+'/'+i.id+'/download':i.url} target="_blank" rel="noopener noreferrer">{i.kind==='pdf'?'دریافت فایل':'باز کردن پیوند'}</a><button type="button" className="alt" disabled={busy} onClick={()=>{E(i);F({title:i.title,description:i.description,category:i.category,order:i.order,kind:i.kind,url:i.url});Q(undefined);X('')}}>ویرایش</button><button type="button" disabled={busy} onClick={()=>action(i,i.published?'hide':'publish')}>{i.published?'توقف انتشار':'انتشار'}</button>{!i.published&&<button type="button" className="alt" disabled={busy} onClick={()=>action(i,'delete')}>حذف</button>}</div></article>)}
 </section>
}
export default function ResourcesAdmin({events,active}:{events:any[],active:boolean}){
 const [selected,S]=useState('')
 const slug=events.some(e=>e.slug===selected)?selected:events[0]?.slug||''
 return <><section className="panel"><label>همایش<ThemedSelect value={slug} onChange={e=>S(e.target.value)} disabled={false}>{events.map(e=><option key={e.slug} value={e.slug}>{e.title}</option>)}</ThemedSelect></label></section>{slug&&<Manager key={slug} slug={slug} active={active}/>}</>
}
