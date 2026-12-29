'use client'
import ThemedSelect from '../../ThemedSelect'
import {useEffect,useState,useRef} from 'react'
import {api,roles} from '../../common'
import {Path,kinds,options} from '../../questionnaire'
const uid=()=>Math.random().toString(36).slice(2)+Date.now().toString(36)
const question=()=>({id:uid(),title:'',hint:'',type:'text',required:true,style:'card',role:'',options:['گزینه اول','گزینه دوم']})
const initial=()=>({intro:true,roleStyle:"list",nextLabel:"ادامه",backLabel:"بازگشت",start:'شروع ثبت درخواست',roleTitle:'در چه نقشی هستید؟',roles:Object.values(roles),submit:'ارسال پاسخ',end:'از همراهی شما سپاسگزاریم.',questions:[{...question(),title:'مهم‌ترین چالش شما در حوزه کیفیت چیست؟',type:'long'}]})
const lines=(s:string)=>s.split('\n').map(x=>x.trim()).filter(Boolean)
function Results({id,live,anonymous}:{id:string,live:boolean,anonymous:boolean}){
 const [res,S]=useState<any>(),[search,Q]=useState(''),[err,X]=useState(''),[large,L]=useState(false)
 useEffect(()=>{let mounted=true,t:any
 async function poll(){try{const data=await api('admin/results/'+id);if(mounted){S(data);X('')}}catch(e:any){if(mounted)X(e.message)}finally{if(mounted&&live)t=setTimeout(poll,2300)}}
 poll();return()=>{mounted=false;clearTimeout(t)}},[id,live])
 if(!res)return <p>{err||'دریافت پاسخ‌ها…'}</p>
 const rows=res.rows.filter((r:any)=>JSON.stringify(Object.values(r.answers)).includes(search)||(!anonymous&&r.role.includes(search)))
 function csv(){
 const quote=(s:any)=>'"'+String(s??'').replace(/^([\s]*[=@+\-])/,"'$1").replaceAll('"','""')+'"'
 const data=[['زمان',...(anonymous?[]:['نقش']),...res.config.questions.map((q:any)=>q.title)],...rows.map((r:any)=>[r.at,...(anonymous?[]:[r.role]),...res.config.questions.map((q:any)=>r.answers[q.id])])]
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+data.map(row=>row.map(quote).join(',')).join('\r\n')],{type:'text/csv'}));a.download=id+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
 }
 return <section><p role="alert">{err}</p><div className="row"><h2>{res.rows.length.toLocaleString('fa-IR')} پاسخ {live?'· به‌روزرسانی خودکار':''}</h2><button onClick={csv}>خروجی CSV</button><button className="alt" onClick={()=>L(!large)}>{large?'اندازه عادی':'درشت‌خوانی'}</button></div>
 <input aria-label="جستجو در پاسخ‌ها" placeholder={anonymous?"جستجو در پاسخ‌ها":"جستجو در پاسخ‌ها یا نقش"} value={search} onChange={a=>Q(a.target.value)}/>
 {res.config.questions.map((q:any)=><div className="block" key={q.id}><h2>{q.title}</h2>{!['text','long'].includes(q.type)&&options(q).map(v=>{
 const count=rows.filter((r:any)=>[r.answers[q.id]].flat().includes(v)).length
 return <div key={v}>{v} · {count.toLocaleString('fa-IR')} ({Math.round(count/(rows.length||1)*100).toLocaleString('fa-IR')}٪)<progress aria-label={v} max={rows.length||1} value={count}/></div>})}</div>)}
 {!rows.length&&<p className="empty-state">{res.rows.length?'پاسخی با این جستجو یافت نشد.':'هنوز پاسخی دریافت نشده است.'}</p>}{rows.map((r:any,i:number)=><div className="block" key={i}><small>{!anonymous&&((r.role||'بدون نقش')+' · ')}{new Date(r.at).toLocaleString('fa-IR')}</small>{res.config.questions.map((q:any)=>r.answers[q.id]&&<div key={q.id}>{res.config.questions.length>1&&<b>{q.title}</b>}<p className="answer" style={{fontSize:large?30:19}}>{[r.answers[q.id]].flat().join('، ')}</p></div>)}</div>)}</section>
}
export default function Studio({mode,events,active}:{mode:"form"|"live",events:any[],active:boolean}){
 const live=mode==="live"
 const initialDesign=()=>live?{...initial(),intro:false,roles:[],questions:[{...question(),title:"کیفیت برگزاری همایش را چگونه ارزیابی می‌کنید؟",type:"score"}]}:initial()
 const [slug,G]=useState(''),[meta,M]=useState<any>({}),[d,D]=useState<any>(),[msg,X]=useState(''),[busy,B]=useState(false),[selected,S]=useState(''),[tab,T]=useState(0),[preview,P]=useState(0),[previewQ,PQ]=useState(""),[dirty,Y]=useState(false)
 const revision=useRef(0)
 const [questionFocus,FQ]=useState(''),[questionSearch,QS]=useState('')
 const focusedId=d?.questions.find((q:any)=>q.id===questionFocus)?.id||d?.questions[0]?.id||''
 const visibleQuestions=(d?.questions||[]).map((q:any,i:number)=>({q,i})).filter(({q}:any)=>!questionSearch.trim()||[q.title,q.hint,kinds[q.type],q.role].some(v=>String(v||'').toLocaleLowerCase().includes(questionSearch.trim().toLocaleLowerCase())))
 function questionIssue(q:any){
  if(!q.title.trim())return 'عنوان سؤال را وارد کنید.'
  if(!live&&q.role&&!d.roles.includes(q.role))return 'نقش این سؤال در فرم موجود نیست.'
  if(['radio','check','select'].includes(q.type)){
   const opts=q.options||[]
   if(opts.length<2)return 'حداقل دو گزینه وارد کنید.'
   if(opts.length>40)return 'حداکثر ۴۰ گزینه مجاز است.'
   if(new Set(opts).size!==opts.length)return 'گزینه تکراری وجود دارد.'
   if(opts.some((v:string)=>!v.trim()||v.length>100))return 'هر گزینه باید بین ۱ تا ۱۰۰ نویسه داشته باشد.'
  }
  return ''
 }
 function focusQuestion(id:string){
  FQ(id)
  if(live){PQ(id);P(n=>n+1)}
 }
 function addQuestion(){
  if(!d||d.questions.length>=80)return
  const q=question()
  edit({questions:[...d.questions,q]});QS('');focusQuestion(q.id)
 }
 function duplicateQuestion(q:any,i:number){
  if(d.questions.length>=80)return
  const copy={...q,id:uid(),options:[...q.options]}
  const qs=[...d.questions];qs.splice(i+1,0,copy)
  edit({questions:qs});QS('');focusQuestion(copy.id)
 }
 function deleteQuestion(i:number){
  if(d.questions.length<=1||!confirm('این سؤال از پیش‌نویس حذف شود؟ تاریخچه اجرا و پاسخ‌های قبلی حفظ می‌شوند.'))return
  const qs=d.questions.filter((q:any,j:number)=>j!==i)
  edit({questions:qs});QS('');focusQuestion(qs[Math.min(i,qs.length-1)].id)
 }

 const history=Array.isArray(meta.history)?meta.history:[]
 const storedQuestions=Array.isArray(meta.draft?.questions)?meta.draft.questions:[]
 function pickRun(m:any,previous=''){
  const rounds=Array.isArray(m.history)?m.history:[]
  const current=live?m.live:m.current
  return rounds.some((h:any)=>h.id===previous)?previous:rounds.some((h:any)=>h.id===current)?current:rounds[0]?.id||''
 }
 async function refreshHistory(){
  if(!slug||busy)return
  B(true)
  try{
   const m=await api('admin/studio/'+slug+'?mode='+mode)
   M(m);S(previous=>pickRun(m,previous));X('وضعیت و تاریخچه به‌روز شد.')
  }catch(e:any){X(e.message)}finally{B(false)}
 }
 async function load(s:string){
 B(true);try{const m=await api('admin/studio/'+s+'?mode='+mode);G(s);M(m);D(m.draft||initialDesign());S(pickRun(m));FQ('');QS('');PQ("");P(n=>n+1);revision.current++;Y(false);X('')}catch(e:any){X(e.message)}finally{B(false)}
 }
 useEffect(()=>{if(active&&events.length&&!events.some(e=>e.slug===slug))load(events[0].slug)},[events,slug,active])
 useEffect(()=>{if(!dirty)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=true};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[dirty])
 function edit(p:any){revision.current++;D({...d,...p});Y(true);X('')}
 function patch(i:number,p:any){edit({questions:d.questions.map((q:any,j:number)=>i===j?{...q,...p}:q)})}
 function move(i:number,j:number){if(j<0||j>=d.questions.length)return;const qs=[...d.questions];const q=qs.splice(i,1)[0];qs.splice(j,0,q);edit({questions:qs});focusQuestion(q.id)}
 async function action(act:string,qid=''){
 if(busy)return
 if(!['close','reset'].includes(act)){
  const invalid=d.questions.find((q:any)=>questionIssue(q))
  if(invalid){T(0);QS('');focusQuestion(invalid.id);X(questionIssue(invalid));return}
 }
 if(act==='publish'&&!confirm('مسیر جدید جای فرم فعلی در لینک اصلی قرار بگیرد؟ پاسخ‌ها در بخش نتایج ذخیره می‌شوند.'))return
 if(act==='open'&&meta.live&&!confirm('نوبت قبلی بسته و نوبت جدید برای همه باز شود؟'))return
 const savedRevision=revision.current
 B(true);try{
 const id=await api('admin/studio/'+slug+'/'+act+'?mode='+mode+'&qid='+qid,['close','reset'].includes(act)?{}:d)
 const m=await api('admin/studio/'+slug+'?mode='+mode);M(m)
 if(!['close','reset'].includes(act)&&revision.current===savedRevision)Y(false)
 if(typeof id==='string'){S(id);if(act==='open'||act==='publish')T(1)}
 else S(previous=>pickRun(m,previous))
 X(({save:'پیش‌نویس ذخیره شد',open:'سؤال برای همه باز شد',publish:'مسیر منتشر شد',reset:'فرم قبلی فعال شد',close:'دریافت پاسخ متوقف شد'} as any)[act])
 }catch(e:any){X(e.message)}finally{B(false)}
 }
 const ev=events.find(e=>e.slug===slug)
 const livePreview=live&&d?{...d,questions:[d.questions.find((q:any)=>q.id===previewQ)||d.questions[0]],end:"پاسخ شما ثبت شد. منتظر سؤال بعدی بمانید."}:d
 return <div className="studio"><section className="panel"><h2>{live?"تعامل و نظرسنجی داخل همایش":"طراحی فرم ثبت درخواست بعد از همایش"}</h2><p>{live?"مخاطبان بدون نام و بدون انتخاب نقش پاسخ می‌دهند.":"این مسیر مستقل از تعامل زنده است."}</p>
 <ThemedSelect aria-label="همایش" disabled={busy} value={slug} onChange={e=>{if(!dirty||confirm('تغییرات ذخیره‌نشده کنار گذاشته شود؟'))load(e.target.value)}}><option value="" disabled>انتخاب همایش</option>{events.map(e=><option key={e.slug} value={e.slug}>{e.title}</option>)}</ThemedSelect>
 {!d&&events.length>0&&<p role="status">{busy?'در حال دریافت بانک سؤال…':'بانک سؤال دریافت نشده است.'}</p>}
 {!d&&events.length>0&&!busy&&<button className="alt" onClick={()=>load(events[0].slug)}>تلاش مجدد</button>}
 {d&&<><div className="row" aria-label="وضعیت بانک و تاریخچه">
 <div className="metric">سؤال‌های موجود در پیش‌نویس<b>{d.questions.length.toLocaleString('fa-IR')}</b></div>
 <div className="metric">سؤال‌های بازیابی‌شده از سرور<b>{storedQuestions.length.toLocaleString('fa-IR')}</b></div>
 <div className="metric">{live?'نوبت‌های اجراشده':'نسخه‌های منتشرشده'}<b>{history.length.toLocaleString('fa-IR')}</b></div>
 </div><p role="status">{dirty?'تغییرات ذخیره‌نشده دارید.':meta.draft?'پیش‌نویس سرور بارگیری شده است.':'نمونه اولیه هنوز ذخیره نشده است.'}</p><div className="row">{(live?['طراحی سؤال‌ها','اجرای زنده و نتایج']:['طراحی مسیر ثبت درخواست','نتایج فرم سفارشی']).map((v,i)=><button className={tab===i?'':'alt'} key={v} onClick={()=>T(i)}>{v}</button>)}<button disabled={busy} onClick={()=>action('save')}>ذخیره پیش‌نویس{dirty?' •':''}</button><button className="alt" disabled={busy} onClick={refreshHistory}>به‌روزرسانی وضعیت و تاریخچه</button></div></>}</section>
 {msg&&<div className="notice" role="status">{msg}</div>}
 {d&&ev&&<section className="panel">{!live&&!ev.active&&<p role="alert">ثبت درخواست در تنظیمات بسته است.</p>}
 {tab===0?<div className="editor"><div>{!live&&<><h2>مسیر ورود</h2>
 <label><input type="checkbox" checked={d.intro} onChange={a=>edit({intro:a.target.checked})}/> نمایش صفحه معرفی</label>
 {d.intro&&<label>متن دکمه ورود<input value={d.start} onChange={a=>edit({start:a.target.value})}/></label>}
 <label>عنوان انتخاب نقش<input value={d.roleTitle} onChange={a=>edit({roleTitle:a.target.value})}/></label>
 <label>نقش‌ها، هرکدام در یک خط (برای حذف مرحله خالی بگذارید)<textarea key={slug} rows={4} defaultValue={d.roles.join('\n')} onChange={a=>edit({roles:lines(a.target.value)})}/></label>
 <label>چیدمان انتخاب نقش<ThemedSelect value={d.roleStyle||"list"} onChange={a=>edit({roleStyle:a.target.value})}><option value="list">فهرست عمودی</option><option value="grid">کارت‌های شبکه‌ای</option></ThemedSelect></label><div className="row"><label>متن دکمه ادامه<input value={d.nextLabel||"ادامه"} onChange={a=>edit({nextLabel:a.target.value})}/></label><label>متن دکمه بازگشت<input value={d.backLabel||"بازگشت"} onChange={a=>edit({backLabel:a.target.value})}/></label></div></>}<section className="question-workspace" aria-label="ویرایش بانک سؤال">
 <div className="question-bank">
 <div className="question-bank-heading"><h2>بانک سؤال</h2><button disabled={busy||d.questions.length>=80} onClick={addQuestion}>+ افزودن سؤال</button></div>
 <label>جستجو در سؤال‌ها<input type="search" value={questionSearch} placeholder="عنوان، راهنما یا نوع پاسخ" onChange={a=>QS(a.target.value)}/></label>
 <p className="question-bank-count">{visibleQuestions.length.toLocaleString('fa-IR')} از {d.questions.length.toLocaleString('fa-IR')} سؤال</p>
 <div className="question-bank-list" role="group" aria-label="انتخاب سؤال برای ویرایش">
 {visibleQuestions.map(({q,i}:any)=><button type="button" className="question-bank-item" key={q.id} aria-pressed={q.id===focusedId} onClick={()=>focusQuestion(q.id)}>
 <span className="question-bank-index">{(i+1).toLocaleString('fa-IR')}</span>
 <span className="question-bank-description"><b>{q.title||'سؤال بدون عنوان'}</b><small>{kinds[q.type]||q.type}{!live&&q.role?' · '+q.role:''}</small>{questionIssue(q)&&<small className="question-bank-warning">نیازمند تکمیل</small>}</span>
 </button>)}
 {!visibleQuestions.length&&<p className="empty-state">سؤالی با این جستجو یافت نشد.</p>}
 </div></div>
 {d.questions.map((q:any,i:number)=>q.id===focusedId?<section className="question-edit-card" key={q.id} aria-label="ویرایش سؤال انتخاب‌شده">
 <div className="question-edit-heading"><h2>ویرایش سؤال {(i+1).toLocaleString('fa-IR')}</h2><small>{kinds[q.type]||q.type}</small></div>
 {questionIssue(q)&&<p className="question-edit-warning" role="status">{questionIssue(q)}</p>}
 <label>صورت سؤال<textarea maxLength={500} value={q.title} onChange={a=>patch(i,{title:a.target.value})}/></label>
 <label>متن راهنما<input maxLength={400} value={q.hint} onChange={a=>patch(i,{hint:a.target.value})}/></label>
 <div className="row"><label>نوع پاسخ<ThemedSelect value={q.type} onChange={a=>patch(i,{type:a.target.value})}>{Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}</ThemedSelect></label>
 <label>ظاهر باکس<ThemedSelect value={q.style} onChange={a=>patch(i,{style:a.target.value})}><option value="card">کارت شیشه‌ای</option><option value="plain">ساده</option><option value="line">خط طلایی</option></ThemedSelect></label></div>
 {['radio','check','select'].includes(q.type)&&<label>گزینه‌ها، هرکدام در یک خط<textarea defaultValue={q.options.join('\n')} onChange={a=>patch(i,{options:lines(a.target.value)})}/></label>}
 {!live&&<label>نمایش در فرم ثبت درخواست برای<ThemedSelect value={q.role} onChange={a=>patch(i,{role:a.target.value})}><option value="">همه</option>{q.role&&!d.roles.includes(q.role)&&<option value={q.role}>نقش حذف شده، اصلاح کنید</option>}{d.roles.map((r:string,j:number)=><option key={j}>{r}</option>)}</ThemedSelect></label>}
 {!live&&<label><input type="checkbox" checked={q.required} onChange={a=>patch(i,{required:a.target.checked})}/> پاسخ الزامی</label>}
 <div className="question-edit-actions">
 <button className="alt" disabled={busy||!i} aria-label={'انتقال سؤال '+(i+1)+' به بالا'} onClick={()=>move(i,i-1)}>↑ بالاتر</button>
 <button className="alt" aria-label={'انتقال سؤال '+(i+1)+' به پایین'} disabled={busy||i===d.questions.length-1} onClick={()=>move(i,i+1)}>↓ پایین‌تر</button>
 <button disabled={busy||d.questions.length>=80} className="alt" onClick={()=>duplicateQuestion(q,i)}>تکثیر</button>
 <button className="question-delete alt" disabled={busy||d.questions.length===1} onClick={()=>deleteQuestion(i)}>حذف از پیش‌نویس</button>
 </div>
 </section>:null)}
 </section>
 <label>دکمه ارسال<input value={d.submit} onChange={a=>edit({submit:a.target.value})}/></label>{!live&&<><label>پیام پایان<textarea value={d.end} onChange={a=>edit({end:a.target.value})}/></label>
 <p>پرسش‌نامه سفارشی در نتایج سؤال‌ساز ذخیره می‌شود و به ExAcd ارسال نمی‌شود. فرم اصلی قبلی همچنان قابل بازگردانی است.</p><p>مسیر فعال · {meta.current?'پرسش‌نامه سفارشی':'فرم ثبت درخواست اولیه'}</p>
 <button disabled={busy} onClick={()=>action('publish')}>انتشار در لینک اصلی</button>
 {meta.current&&<button disabled={busy} onClick={()=>action('reset')}>بازگردانی فرم اولیه</button>}<a target="_blank" rel="noopener noreferrer" href={'/e/'+slug}>مشاهده صفحه اصلی</a></>}</div>
 <div className="view"><h2>{live?"پیش‌نمایش سؤال روی موبایل":"آزمایش مسیر روی موبایل"}</h2>{live&&<ThemedSelect aria-label="سؤال پیش‌نمایش" value={d.questions.some((q:any)=>q.id===previewQ)?previewQ:d.questions[0].id} onChange={a=>focusQuestion(a.target.value)}>{d.questions.map((q:any)=><option key={q.id} value={q.id}>{q.title||"سؤال تازه"}</option>)}</ThemedSelect>}<button onClick={()=>P(preview+1)}>شروع مجدد پیش‌نمایش</button><div className="preview"><Path key={slug+':'+preview+':'+d.intro+':'+d.questions.map((q:any)=>q.id+q.type+q.role).join()+':'+d.roles.join()} event={ev} run={{config:livePreview}} preview/></div></div></div>:
 <>{live&&<><div className="monitor"><h2>اتاق همایش · {ev.title}</h2><p>QR را یک‌بار نمایش دهید. هر سؤال زنده برای همه باز می‌شود و انتخاب نقش ندارد.</p>
 <label>نشانی ورود شرکت‌کنندگان<input readOnly dir="ltr" value={typeof window==='undefined'?'':window.location.origin+'/join/'+slug} onFocus={e=>e.target.select()}/></label><img width={170} src={'/api/presentation/'+slug+'/qr/join'} alt="QR واحد درگاه نشست"/><div className="row"><a href={'/api/presentation/'+slug+'/qr/join'} download={slug+'-audience-qr.png'}>دانلود QR واحد نشست</a><a href={'/join/'+slug} target="_blank" rel="noopener noreferrer">درگاه شرکت‌کنندگان</a></div>
 <h2>{meta.live?'در حال اجرا · '+(history.find((h:any)=>h.id===meta.live)?.title||'نوبت فعال'):'در انتظار شروع'}</h2>
 {meta.live&&<button disabled={busy} className="alt" onClick={()=>action('close')}>بستن سؤال</button>}</div>
 <h2>بانک سؤال‌های قابل اجرا ({d.questions.length.toLocaleString('fa-IR')})</h2>
 <p>شروع نوبت، پیش‌نویس فعلی را نیز ذخیره می‌کند. تاریخچه پاسخ‌ها تنها پس از اجرا تشکیل می‌شود.</p>
 {d.questions.map((q:any,index:number)=><div className="row block" key={q.id}><div style={{flex:1,minWidth:0}}><b>{q.title||'سؤال بدون عنوان'}</b><p>{kinds[q.type]||q.type} · سؤال {(index+1).toLocaleString('fa-IR')}</p></div><button disabled={busy||!q.title.trim()} onClick={()=>action('open',q.id)}>شروع نوبت جدید</button></div>)}</>}
 {!live&&<div className="block"><h2>بانک سؤال‌های پیش‌نویس</h2><p>ذخیره پیش‌نویس به‌معنی انتشار نیست. پرسش‌نامه پس از انتشار در تاریخچه زیر ظاهر می‌شود.</p><ol>{d.questions.map((q:any)=><li key={q.id}>{q.title||'سؤال بدون عنوان'} · {kinds[q.type]||q.type}</li>)}</ol><button className="alt" onClick={()=>T(0)}>بازگشت به طراحی و انتشار</button></div>}

 <h2>تاریخچه اجرا و پاسخ‌های خصوصی مدیر</h2>
 {!history.length?<p className="empty-state">{live?'هنوز هیچ نوبت زنده‌ای اجرا نشده است. برای دریافت پاسخ، یک سؤال از بانک بالا اجرا کنید.':'هنوز پرسش‌نامه سفارشی منتشر نشده است. برای دریافت پاسخ، از بخش طراحی آن را منتشر کنید.'}</p>:<>
 <label>انتخاب نوبت ({history.length.toLocaleString('fa-IR')})<ThemedSelect aria-label="انتخاب نوبت پاسخ‌ها" value={selected} onChange={a=>S(a.target.value)}><option value="">انتخاب نوبت</option>{history.map((h:any)=><option key={h.id} value={h.id}>{h.id===(live?meta.live:meta.current)?'فعال · ':''}{new Date(h.started).toLocaleString('fa-IR')} · {h.title}</option>)}</ThemedSelect></label>
 {selected&&history.some((h:any)=>h.id===selected)?<Results key={selected} id={selected} live={active&&(live?meta.live===selected:meta.current===selected)} anonymous={live}/>:<p className="empty-state">برای مشاهده پاسخ‌ها یک نوبت انتخاب کنید.</p>}</>}</>}
 </section>}</div>
}
