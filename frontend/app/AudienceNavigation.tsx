'use client'
import Link from 'next/link'
import {useParams} from 'next/navigation'
import type {ReactNode} from 'react'

export type AudienceView='join'|'presentation'|'registration'|'activity'

export function audienceLinks(slug:string){
 const event=encodeURIComponent(slug)
 return {
  join:'/join/'+event, presentation:'/presentation/'+event+'?audience=1',
  registration:'/e/'+event, live:'/live/'+event, attendance:'/attendance/'+event,
  workshop:'/workshop/'+event, evaluation:'/evaluation/'+event, resources:'/resources/'+event
 }
}

export function AudienceIcon({kind}:{kind:'home'|'screen'|'form'|'live'|'qa'|'workshop'|'evaluation'|'resources'|'attendance'}){
 const paths:Record<typeof kind,ReactNode>={
  home:<><path d="M3 10.5 12 3l9 7.5V21h-6v-7H9v7H3z"/></>,
  screen:<><rect x="3" y="3" width="18" height="13" rx="2"/><path d="M8 21h8m-4-5v5"/></>,
  form:<><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/></>,
  live:<><path d="M4 8a6 6 0 0 0 0 8m16-8a6 6 0 0 1 0 8M7 10a3 3 0 0 0 0 4m10-4a3 3 0 0 1 0 4"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/></>,
  qa:<><path d="M21 11a8 8 0 0 1-8 8H5l-2 2v-8a8 8 0 0 1 8-8h2a8 8 0 0 1 8 6Z"/><path d="M9 11h6m-6 4h3"/></>,
  workshop:<><rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18m-11 0v2h4v-2"/></>,
  evaluation:<><path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-2.9-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z"/></>,
  resources:<><path d="M3 6h7l2 2h9v12H3z"/><path d="M12 11v6m-3-3 3 3 3-3"/></>,
  attendance:<><circle cx="9" cy="7" r="3"/><path d="M3 20v-3a5 5 0 0 1 5-5h2a5 5 0 0 1 5 5v3M16 10l2 2 4-5"/></>
 }
 return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[kind]}</svg>
}

export function AudienceNavigation({current,slug}:{current:AudienceView,slug:string}){
 const links=audienceLinks(slug)
 const tabs=[{key:'join',title:'درگاه نشست',icon:'home',href:links.join},{key:'presentation',title:'نمایش نشست',icon:'screen',href:links.presentation},{key:'registration',title:'ثبت درخواست',icon:'form',href:links.registration}] as const
 return <nav className="event-audience-nav" dir="rtl" aria-label="مسیرهای اصلی نشست">
  <div className="event-audience-nav-inner">{tabs.map(tab=><Link key={tab.key} href={tab.href} aria-current={current===tab.key?'page':undefined} prefetch={false}><AudienceIcon kind={tab.icon}/><span>{tab.title}</span></Link>)}</div>
 </nav>
}

export function AudienceFrame({current,children}:{current:AudienceView,children:ReactNode}){
 const {slug}=useParams<{slug:string}>()
 return <div className="event-audience-frame"><AudienceNavigation current={current} slug={slug}/>{children}</div>
}
