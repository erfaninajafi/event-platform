'use client'
import {useParams} from 'next/navigation'
import {useEffect,useState} from 'react'
import {api} from '../../common'
import {Path} from '../../questionnaire'
export default function Live(){
 const {slug}=useParams(),[event,E]=useState<any>(),[run,R]=useState<any>(),[error,X]=useState(false)
 useEffect(()=>{let active=true,t:any
 async function poll(){try{const [e,r]=await Promise.all([api('event/'+slug),api('path/'+slug+'/live')]);if(active){E(e);R(r);X(false)}}catch{if(active)X(true)}finally{if(active)t=setTimeout(poll,2500)}}
 poll();return()=>{active=false;clearTimeout(t)}},[slug])
 return <>{error&&<div className="connection-warning" role="alert">ارتباط قطع شده؛ در حال تلاش برای اتصال دوباره…</div>}{event&&run?<Path key={run.id} event={event} run={run}/>:<main className="flow waiting"><strong>{event?.title}</strong><span className="waiting-dot" aria-hidden="true"/><h1 role="status">{!event?'در حال اتصال…':'منتظر سؤال بعدی باشید'}</h1><p>سؤال روی همین صفحه نمایش داده می‌شود. نیازی به ثبت نام یا انتخاب نقش نیست.</p></main>}</>
}
