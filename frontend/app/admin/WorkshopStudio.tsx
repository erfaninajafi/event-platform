'use client'
import {useEffect,useRef,useState} from 'react'
import {api,deviceId} from '../common'
import ThemedSelect from '../ThemedSelect'
import {kinds} from '../questionnaire'
import {WorkshopMetrics,workshopRoles,type WorkshopSummary,type WorkshopStatus,type WorkshopCounts} from './WorkshopQuick'

type Q={id:string,title:string,type:string,options:string[],required:boolean,style:string,hint:string}
type Form={role:string,title:string,questions:Q[]}
type Draft={title:string,duration_minutes:number,forms:Form[]}
type State=WorkshopStatus&{draft:Draft,history:WorkshopSummary[]}
type Row={id:string,role:string,answers:Record<string,string|string[]>,consent:boolean,contact:{name?:string,mobile?:string},created_at:number}
type Results={run:WorkshopSummary&{config:Draft},counts:WorkshopCounts,rows:Row[],total:number,page_size:number}
const fa=(n:number)=>n.toLocaleString('fa-IR')
const date=(n:number)=>new Date(n*1000).toLocaleString('fa-IR',{timeZone:'Asia/Tehran'})
export default function WorkshopStudio({events,active}:{events:any[],active:boolean}){
 const [slug,G]=useState(''),[state,S]=useState<State>(),[draft,D]=useState<Draft>(),[role,R]=useState('individual'),[dirty,Y]=useState(false),[busy,B]=useState(false),[error,E]=useState(''),[notice,N]=useState('')
 const [run,U]=useState(''),[filter,F]=useState('all'),[follow,H]=useState('all'),[offset,P]=useState(0),[result,Z]=useState<{key:string,value:Results}>(),[resultError,X]=useState('')
 const [refresh,V]=useState(0),[rev,Rev]=useState<number>()
 const mutable=useRef(false),dirtyRef=useRef(false),selectedRef=useRef('')
 const base='admin/workshop/'+encodeURIComponent(slug)
 const queryKey=JSON.stringify([slug,run,filter,follow,offset])
 const results=result?.key===queryKey?result.value:undefined
 function edit(d:Draft){D(d);Y(true);dirtyRef.current=true;N('')}
 function receive(x:State,replace:boolean){
  S(x)
  if(replace){D(x.draft);Rev(x.revision);Y(false);dirtyRef.current=false}
  if(!x.history.some(h=>h.id===selectedRef.current)){
   const id=x.active?.id||x.history[0]?.id||'';U(id);selectedRef.current=id;P(0)
  }
 }
 useEffect(()=>{
  if(active&&events.length&&!events.some(e=>e.slug===slug)){
   const requested=new URLSearchParams(location.search).get('event')
   G(events.find(e=>e.slug===requested)?.slug||events[0].slug)
  }
 },[events,active,slug])
 useEffect(()=>{
  if(!active||!slug||busy)return
  let alive=true,t:ReturnType<typeof setTimeout>
  async function poll(){
   try{const x:State=await api(base);if(alive&&!mutable.current){receive(x,!dirtyRef.current);E('')}}
   catch(e:any){if(alive&&!mutable.current)E(e.message)}
   finally{if(alive)t=setTimeout(poll,4000)}
  }
  poll();return()=>{alive=false;clearTimeout(t)}
 },[active,slug,busy,refresh])
 useEffect(()=>{
  if(!active||!slug||!run)return
  let alive=true,t:ReturnType<typeof setTimeout>
  async function poll(){
   try{const value=await api(base+'/run/'+run+'?'+new URLSearchParams({role:filter,follow,offset:String(offset)}));if(alive){Z({key:queryKey,value});X('')}}
   catch(e:any){if(alive)X(e.message)}
   finally{if(alive)t=setTimeout(poll,4000)}
  }
  poll();return()=>{alive=false;clearTimeout(t)}
 },[slug,active,run,filter,follow,offset,refresh])
 useEffect(()=>{if(!dirty)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[dirty])
 function selectEvent(s:string){
  if(dirty&&!confirm('تغییرات ذخیره‌نشده کنار گذاشته شود؟'))return
  dirtyRef.current=false;Y(false);D(undefined);S(undefined);Rev(undefined);selectedRef.current='';U('');P(0);Z(undefined);E('');N('');G(s)
 }
 function selectRun(id:string){selectedRef.current=id;U(id);P(0)}
 const form=draft?.forms.find(f=>f.role===role)
 function editForm(p:Partial<Form>){if(draft)edit({...draft,forms:draft.forms.map(f=>f.role===role?{...f,...p}:f)})}
 function editQuestion(index:number,p:Partial<Q>){if(form)editForm({questions:form.questions.map((q,i)=>i===index?{...q,...p}:q)})}
 function move(i:number,j:number){if(!form||j<0||j>=form.questions.length)return;const qs=[...form.questions];qs.splice(j,0,qs.splice(i,1)[0]);editForm({questions:qs})}
 async function command(action:'save'|'open'|'close'){
  if(!state||!draft||mutable.current||rev===undefined)return
  if(action==='open'&&dirty){E('ابتدا طرح کارگاه را ذخیره کنید');return}
  if(action==='open'&&!confirm('یک نوبت جدید با آخرین طرح ذخیره‌شده آغاز شود؟'))return
  if(action==='close'&&!confirm('پذیرش این نوبت بسته شود؟'))return
  mutable.current=true;B(true);E('');N('')
  try{
   const body={action,revision:action==='save'?rev:state.revision,...(action==='save'?{draft}:{})}
   await api(base,body)
   const x:State=await api(base)
   receive(x,action==='save'||!dirtyRef.current)
   if(action==='close'&&dirtyRef.current&&rev===state.revision&&x.revision===state.revision+1)Rev(x.revision)
   if(action==='open'&&x.active)selectRun(x.active.id)
   N(action==='save'?'طرح ذخیره شد.':action==='open'?'کارگاه آغاز شد.':'پذیرش کارگاه پایان یافت.')
  }catch(e:any){E(e.message)}
  finally{mutable.current=false;B(false);V(n=>n+1)}
 }
 const conflict=dirty&&rev!==state?.revision
 return <div className="workshop-admin">
  <section className="panel">
   <div className="row"><h2 style={{flex:1}}>مدیریت کارگاه‌های نشست</h2><button className="alt" disabled={busy||!slug} onClick={()=>{if(dirty&&!confirm('تغییرات ذخیره‌نشده کنار گذاشته شود؟'))return;dirtyRef.current=false;Y(false);V(n=>n+1)}}>به‌روزرسانی طرح</button></div>
   <label>همایش<ThemedSelect value={slug} disabled={busy} onChange={e=>selectEvent(e.target.value)}><option value="" disabled>انتخاب همایش</option>{events.map(e=><option key={e.slug} value={e.slug}>{e.title}</option>)}</ThemedSelect></label>
   {state&&<><div className="row"><strong>{state.active?'کارگاه فعال: '+state.active.title:'کارگاه بسته است'}</strong><button className={state.active?'alt':''} disabled={busy||(!state.active&&dirty)} onClick={()=>command(state.active?'close':'open')}>{state.active?'پایان پذیرش':'آغاز کارگاه'}</button><a href={'/workshop/'+slug} target="_blank" rel="noopener noreferrer">صفحه کارگاه</a></div>{state.active&&<WorkshopMetrics counts={state.counts}/>}</>}
   {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  </section>
  {draft&&form&&<section className="panel workshop-editor">
   <h2>طراحی برگه‌های کارگاهی</h2>
   <p>تغییرات این طرح فقط بر نوبت‌های بعدی اثر دارد. الگوی اولیه از سه برگه سناریوی نشست تهیه شده است.</p>
   <label>عنوان کارگاه<input value={draft.title} maxLength={150} disabled={busy} onChange={e=>edit({...draft,title:e.target.value})}/></label>
   <label>زمان پیشنهادی تکمیل (دقیقه)<input type="number" min={1} max={120} value={draft.duration_minutes} disabled={busy} onChange={e=>edit({...draft,duration_minutes:Number(e.target.value)})}/></label>
   <div className="row">{Object.entries(workshopRoles).map(([k,v])=><button type="button" className={role===k?'':'alt'} key={k} aria-pressed={role===k} disabled={busy} onClick={()=>R(k)}>{v}</button>)}</div>
   <label>عنوان برگه<input value={form.title} maxLength={150} disabled={busy} onChange={e=>editForm({title:e.target.value})}/></label>
   <div className="workshop-question-list">{form.questions.map((q,i)=><details key={q.id} className="workshop-question-edit"><summary>{fa(i+1)}. {q.title||'سؤال تازه'}</summary>
    <div className="workshop-question-fields">
     <label>عنوان سؤال<textarea rows={2} maxLength={500} value={q.title} disabled={busy} onChange={e=>editQuestion(i,{title:e.target.value})}/></label>
     <label>نوع پاسخ<ThemedSelect value={q.type} disabled={busy} onChange={e=>editQuestion(i,{type:e.target.value})}>{Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}</ThemedSelect></label>
     {['radio','check','select'].includes(q.type)&&<label>گزینه‌ها (هر گزینه در یک خط)<textarea rows={4} value={q.options.join('\n')} disabled={busy} onChange={e=>editQuestion(i,{options:e.target.value.split('\n')})}/></label>}
     <label>راهنمای سؤال<input value={q.hint} maxLength={400} disabled={busy} onChange={e=>editQuestion(i,{hint:e.target.value})}/></label>
     <label><input type="checkbox" checked={q.required} disabled={busy} onChange={e=>editQuestion(i,{required:e.target.checked})}/> پاسخ الزامی</label>
     <div className="row"><button className="alt" disabled={busy||i===0} onClick={()=>move(i,i-1)}>بالاتر</button><button className="alt" disabled={busy||i===form.questions.length-1} onClick={()=>move(i,i+1)}>پایین‌تر</button><button className="alt" disabled={busy||form.questions.length<=1} onClick={()=>{if(confirm('سؤال از طرح حذف شود؟'))editForm({questions:form.questions.filter((_,j)=>j!==i)})}}>حذف</button></div>
    </div>
   </details>)}</div>
   <div className="row"><button className="alt" disabled={busy||form.questions.length>=20} onClick={()=>editForm({questions:[...form.questions,{id:deviceId(),title:'',type:'long',options:[],required:true,style:'card',hint:''}]})}>افزودن سؤال</button><button disabled={busy||!dirty||conflict} onClick={()=>command('save')}>ذخیره طرح</button>{dirty&&<span>تغییرات ذخیره‌نشده</span>}</div>
   {conflict&&<p role="alert">طرح یا وضعیت کارگاه در بخش دیگری تغییر کرده است. قبل از ذخیره، طرح را به‌روزرسانی کنید.</p>}
  </section>}
  <section className="panel">
   <h2>نتایج و تاریخچه کارگاه</h2>
   {state?.history.length?<><label>نوبت کارگاه<ThemedSelect value={run} onChange={e=>selectRun(e.target.value)}>{state.history.map(h=><option key={h.id} value={h.id}>{h.title} · {date(h.started_at)} · {h.closed_at?'پایان‌یافته':'فعال'}</option>)}</ThemedSelect></label>
    <div className="row"><label>مسیر<ThemedSelect value={filter} onChange={e=>{F(e.target.value);P(0)}}><option value="all">همه مسیرها</option>{Object.entries(workshopRoles).map(([k,v])=><option key={k} value={k}>{v}</option>)}</ThemedSelect></label><label>رضایت پیگیری<ThemedSelect value={follow} onChange={e=>{H(e.target.value);P(0)}}><option value="all">همه</option><option value="yes">رضایت داده‌اند</option><option value="no">بدون رضایت</option></ThemedSelect></label></div>
    {results?<><WorkshopMetrics counts={results.counts}/><div className="row"><span>{fa(results.counts.follow_up)} نفر مایل به پیگیری</span><a href={'/api/'+base+'/run/'+run+'/csv?'+new URLSearchParams({role:filter,follow})} download>دانلود CSV نتایج فیلترشده</a></div>
     {!results.rows.length&&<p className="empty-state">پاسخی در این فهرست ثبت نشده است.</p>}
     {results.rows.map(row=><details key={row.id} className="workshop-result"><summary>{workshopRoles[row.role]} · {date(row.created_at)} {row.consent?' · مایل به پیگیری':''}</summary>
      {row.consent&&<p>نام: {row.contact.name} · همراه: <span dir="ltr">{row.contact.mobile}</span></p>}
      <dl>{results.run.config.forms.find(f=>f.role===row.role)?.questions.map(q=><div key={q.id}><dt>{q.title}</dt><dd dir="auto">{Array.isArray(row.answers[q.id])?(row.answers[q.id] as string[]).join('، '):row.answers[q.id]||'—'}</dd></div>)}</dl>
     </details>)}
     <div className="row"><button className="alt" disabled={offset===0} onClick={()=>P(n=>Math.max(0,n-results.page_size))}>قبلی</button><span>{fa(results.total)} پاسخ فیلترشده</span><button className="alt" disabled={offset+results.page_size>=results.total} onClick={()=>P(n=>n+results.page_size)}>بعدی</button></div>
    </>:<p role="status">در حال دریافت نتایج…</p>}{resultError&&<p role="alert">{resultError}</p>}
   </>:<p className="empty-state">هنوز نوبتی برای کارگاه ایجاد نشده است.</p>}
  </section>
 </div>
}
