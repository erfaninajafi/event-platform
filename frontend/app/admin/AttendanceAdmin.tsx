'use client'
import {useEffect,useRef,useState} from 'react'
import {api} from '../common'
import ThemedSelect from '../ThemedSelect'
import {AttendanceFields,emptyPerson,Person,roles,interests,statuses} from '../AttendanceFields'
type Row=Person&{id:string,status:string,source:string,revision:number,reported_at:number|null,confirmed_at:number|null}
type Data={gate:{open:boolean,revision:number},items:Row[],counts:Record<string,number>,confirmed_roles:Record<string,number>,limit:number}
type ImportResult={new:number,existing:number,total:number,preview:boolean}
const fa=(n:number)=>n.toLocaleString('fa-IR')
const date=(n:number|null)=>n===null?'—':new Date(n*1000).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'})
const normalize=(v:string)=>v.replace(/[۰-۹]/g,x=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(x))).replace(/[٠-٩]/g,x=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(x))).replace(/ي/g,'ی').replace(/ك/g,'ک').toLowerCase()
function Manager({slug,active}:{slug:string,active:boolean}){
 const base='admin/attendance/'+encodeURIComponent(slug)
 const [data,D]=useState<Data>(),[person,P]=useState(emptyPerson),[confirmNow,C]=useState(false),[editing,E]=useState<Row>(),[busy,B]=useState(false),[error,X]=useState(''),[notice,N]=useState(''),[query,Q]=useState(''),[filter,F]=useState('all'),[role,R]=useState('all'),[page,G]=useState(0),[csv,V]=useState(''),[preview,I]=useState<ImportResult>()
 const lock=useRef(false),seq=useRef(0)
 async function load(){const id=++seq.current;try{const d=await api(base);if(id===seq.current){D(d);X('')}}catch(e:any){if(id===seq.current)X(e.message)}}
 useEffect(()=>{if(!active||busy)return;load();const t=setInterval(load,5000);return()=>{clearInterval(t);seq.current++}},[active,slug,busy])
 function reset(){P(emptyPerson());E(undefined);C(false)}
 async function run(fn:()=>Promise<any>,msg:string,clear=false){
  if(lock.current)return
  lock.current=true;B(true);X('');N('')
  try{await fn();if(clear)reset();N(msg);await load()}catch(e:any){X(e.message)}finally{lock.current=false;B(false)}
 }
 async function save(){
  if(editing)await run(()=>api(base+'/'+editing.id+'/edit',{...person,revision:editing.revision}),'مشخصات به‌روز شد.',true)
  else await run(()=>api(base+'/add',{...person,confirm:confirmNow}),confirmNow?'حضور تأیید شد.':'به فهرست اولیه اضافه شد.',true)
 }
 async function action(row:Row,act:'confirm'|'undo'|'delete'){
  if(act!=='confirm'&&!confirm(act==='delete'?'رکورد حذف شود؟':'تأیید حضور لغو شود؟'))return
  await run(()=>api(base+'/'+row.id+'/action',{action:act,revision:row.revision}),act==='confirm'?'حضور تأیید شد.':act==='undo'?'تأیید لغو شد.':'رکورد حذف شد.',editing?.id===row.id)
 }
 async function importData(dry:boolean){
  if(!dry&&(!preview||!confirm('ردیف‌های جدید به فهرست اولیه اضافه شوند؟')))return
  await run(async()=>{const r=await api(base+'/import',{csv_text:csv,preview:dry});I(r);if(!dry)V('')},dry?'پیش‌نمایش آماده است.':'فهرست اولیه وارد شد.')
 }
 const filtered=data?.items.filter(r=>(filter==='all'||r.status===filter)&&(role==='all'||r.role===role)&&normalize([r.name,r.mobile,r.organization].join(' ')).includes(normalize(query.trim())))||[]
 const pageCount=Math.max(1,Math.ceil(filtered.length/30)),at=Math.min(page,pageCount-1)
 return <section className="panel attendance-admin" dir="rtl"><div className="row"><h2 style={{flex:1}}>پذیرش و مدیریت حضور</h2><a href={'/attendance/'+encodeURIComponent(slug)} target="_blank" rel="noopener noreferrer">صفحه اعلام حضور</a><button type="button" className="alt" disabled={busy} onClick={load}>به‌روزرسانی</button></div>
 {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
 {data&&<><div className="row"><div className="metric">فهرست اولیه<b>{fa(data.counts.invited)}</b></div><div className="metric">منتظر تأیید<b>{fa(data.counts.reported)}</b></div><div className="metric">حضور تأییدشده<b>{fa(data.counts.confirmed)}</b></div></div>
 <div className="row"><button disabled={busy} onClick={()=>{if(confirm(data.gate.open?'اعلام حضور آنلاین بسته شود؟':'اعلام حضور آنلاین باز شود؟'))run(()=>api(base+'/gate',{revision:data.gate.revision,open:!data.gate.open}),'وضعیت پذیرش به‌روز شد.')}}>{data.gate.open?'بستن اعلام حضور آنلاین':'باز کردن اعلام حضور آنلاین'}</button><span>وضعیت آنلاین: {data.gate.open?'باز':'بسته'}</span><a href={'/api/'+base+'/csv?state='+filter} download>خروجی CSV (به تفکیک وضعیت)</a></div>
 <details><summary>حاضران تأییدشده به تفکیک گروه</summary><div className="row">{Object.entries(data.confirmed_roles).map(([k,n])=><div key={k} className="metric">{roles[k]}<b>{fa(n)}</b></div>)}</div></details>
 </>}
 <form className="attendance-editor" onSubmit={e=>{e.preventDefault();save()}}><h3>{editing?'ویرایش مشخصات حضور':'ثبت فرد در پذیرش'}</h3>
 <AttendanceFields value={person} change={p=>P(v=>({...v,...p}))} disabled={busy||!data}/>
 {!editing&&<label className="attendance-consent"><input type="checkbox" checked={confirmNow} disabled={busy} onChange={e=>C(e.target.checked)}/> حضور فیزیکی فرد را بررسی و تأیید کرده‌ام.</label>}
 <div className="row"><button type="submit" disabled={busy||!data}>{editing?'ذخیره تغییرات':'ثبت فرد'}</button>{editing&&<button type="button" className="alt" onClick={reset} disabled={busy}>انصراف</button>}</div></form>
 <details className="attendance-editor"><summary>وارد کردن فهرست اولیه از CSV</summary><p>CSV UTF-8 با سرستون زیر؛ حداکثر ۲۰۰ ردیف در هر بار. اطلاعات موجود بازنویسی نمی‌شود.</p><code dir="ltr" className="attendance-csv-header">name,mobile,role,organization,interest</code>
 <p>کدهای role: individual, organization, teacher, institute, other. کدهای interest: individual, teaching, workforce, system, other, unspecified.</p>
 <label>متن فایل CSV<textarea dir="auto" rows={5} value={csv} maxLength={128000} disabled={busy} onChange={e=>{V(e.target.value);I(undefined)}}/></label>
 <div className="row"><button type="button" className="alt" disabled={busy||!data||!csv.trim()} onClick={()=>importData(true)}>بررسی پیش‌نمایش</button><button type="button" disabled={busy||!preview?.preview||!csv.trim()} onClick={()=>importData(false)}>تأیید ورود فهرست</button></div>
 {preview&&<p role="status">{preview.preview?'پیش‌نمایش:':'نتیجه:'} {fa(preview.new)} ردیف جدید، {fa(preview.existing)} ردیف از قبل موجود.</p>}</details>
 <div className="row"><label>جستجوی نام، موبایل یا سازمان<input type="search" value={query} onChange={e=>{Q(e.target.value);G(0)}}/></label><label>وضعیت<ThemedSelect value={filter} onChange={e=>{F(e.target.value);G(0)}}><option value="all">همه</option>{Object.entries(statuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}</ThemedSelect></label><label>گروه<ThemedSelect value={role} onChange={e=>{R(e.target.value);G(0)}}><option value="all">همه</option>{Object.entries(roles).map(([k,v])=><option key={k} value={k}>{v}</option>)}</ThemedSelect></label></div>
 <p>{fa(filtered.length)} رکورد مطابق فیلتر</p><div className="table-scroll" tabIndex={0} role="region" aria-label="فهرست حضور"><table><thead><tr><th>نام و همراه</th><th>گروه و سازمان</th><th>علاقه‌مندی</th><th>وضعیت</th><th>زمان اعلام / تأیید</th><th>عملیات</th></tr></thead><tbody>
 {filtered.slice(at*30,at*30+30).map(r=><tr key={r.id}><td><b>{r.name}</b><br/><span dir="ltr">{r.mobile}</span></td><td>{roles[r.role]}<br/>{r.organization}</td><td>{interests[r.interest]}</td><td><span className={'attendance-state attendance-'+r.status}>{statuses[r.status]}</span></td><td>{date(r.reported_at)}<br/>{date(r.confirmed_at)}</td><td><div className="row"><button type="button" disabled={busy} className={r.status==='confirmed'?'alt':''} onClick={()=>action(r,r.status==='confirmed'?'undo':'confirm')}>{r.status==='confirmed'?'لغو تأیید':'تأیید حضور'}</button><button type="button" className="alt" disabled={busy} onClick={()=>{E(r);P({name:r.name,mobile:r.mobile,role:r.role,organization:r.organization,interest:r.interest});X('')}}>ویرایش</button>{r.status!=='confirmed'&&<button type="button" className="alt" disabled={busy} onClick={()=>action(r,'delete')}>حذف</button>}</div></td></tr>)}
 </tbody></table></div><div className="row"><button type="button" className="alt" disabled={!at} onClick={()=>G(at-1)}>قبلی</button><span>{fa(at+1)} / {fa(pageCount)}</span><button type="button" className="alt" disabled={at+1>=pageCount} onClick={()=>G(at+1)}>بعدی</button></div>
 </section>
}
export default function AttendanceAdmin({events,active}:{events:any[],active:boolean}){
 const [selected,S]=useState('')
 const slug=events.some(e=>e.slug===selected)?selected:events[0]?.slug||''
 return <><section className="panel"><label>همایش<ThemedSelect value={slug} onChange={e=>S(e.target.value)}>{events.map(e=><option key={e.slug} value={e.slug}>{e.title}</option>)}</ThemedSelect></label></section>{slug&&<Manager key={slug} slug={slug} active={active}/>}</>
}
