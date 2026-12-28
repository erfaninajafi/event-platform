'use client'
import {useParams} from 'next/navigation'
import {useEffect,useState} from 'react'
import {api} from '../../common'
import ThemedSelect from '../../ThemedSelect'
const categories:Record<string,string>={intro:'معرفی و راهنما',slides:'اسلاید و ارائه',learning:'منابع یادگیری',cooperation:'مسیرهای همکاری',reports:'گزارش و جمع‌بندی',other:'سایر'}
type Item={id:string,title:string,description:string,category:string,kind:'pdf'|'link',url:string,filename:string,size:number}
export default function ResourcesPage(){
 const {slug}=useParams<{slug:string}>()
 const [data,D]=useState<Item[]>(),[error,E]=useState(false),[filter,F]=useState('all'),[query,Q]=useState('')
 useEffect(()=>{let alive=true,t:ReturnType<typeof setTimeout>;D(undefined);E(false);F('all');Q('')
  async function poll(){try{const d=await api('resources/'+encodeURIComponent(slug));if(alive){D(d.items);E(false)}}catch{if(alive){E(true);D(undefined)}}finally{if(alive)t=setTimeout(poll,5000)}}poll();return()=>{alive=false;clearTimeout(t)}},[slug])
 const items=data?.filter(i=>(filter==='all'||filter===i.category)&&[i.title,i.description].some(s=>s.toLocaleLowerCase('fa').includes(query.trim().toLocaleLowerCase('fa'))))||[]
 return <main className="audience-shell resource-shell" dir="rtl"><a className="workshop-back" href={'/join/'+encodeURIComponent(slug)}>بازگشت به درگاه مشارکت</a><header className="resource-header"><h1>مستندات و منابع نشست</h1><p>منابع منتشرشده توسط برگزارکننده</p></header>
  {error?<p role="alert">اتصال برقرار نیست؛ در حال تلاش مجدد.</p>:!data?<p>در حال دریافت منابع…</p>:!data.length?<p>هنوز منبعی منتشر نشده است.</p>:<><label>جستجوی منابع<input type="search" value={query} onChange={e=>Q(e.target.value)} placeholder="عنوان یا توضیحات"/></label><label>دسته‌بندی<ThemedSelect value={filter} onChange={e=>F(e.target.value)}><option value="all">همه منابع</option>{Object.entries(categories).filter(([k])=>data.some(i=>i.category===k)).map(([k,v])=><option key={k} value={k}>{v}</option>)}</ThemedSelect></label>
  {!items.length&&<p>منبعی مطابق جستجو یافت نشد.</p>}{items.map(i=><article className="resource-item" key={i.id}><div className="resource-meta"><span>{categories[i.category]}</span><b>{i.kind==='pdf'?'PDF':'پیوند خارجی'}</b></div><h2>{i.title}</h2>{i.description&&<p>{i.description}</p>}{i.kind==='pdf'&&<small>{(i.size/1048576).toLocaleString('fa-IR',{maximumFractionDigits:2})} مگابایت</small>}<a className="resource-download" href={i.kind==='pdf'?'/api/resources/'+encodeURIComponent(slug)+'/'+i.id+'/download':i.url} target={i.kind==='link'?'_blank':undefined} rel={i.kind==='link'?'noopener noreferrer':undefined}>{i.kind==='pdf'?'دریافت PDF':'باز کردن پیوند'} <span aria-hidden="true">←</span></a></article>)}</>}
 </main>
}
