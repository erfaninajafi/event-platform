'use client'
import {useParams} from 'next/navigation'
import {useEffect,useState,type ReactNode} from 'react'

export default function RegistrationLayout({children}:{children:ReactNode}){
 const {slug}=useParams<{slug:string}>()
 const [fromJoin,S]=useState(false)
 useEffect(()=>{S(new URLSearchParams(location.search).get('from')==='join')},[slug])
 return <>{fromJoin&&<nav className="audience-return" aria-label="بازگشت به نشست"><a href={'/join/'+encodeURIComponent(slug)}>→ بازگشت به درگاه مشارکت نشست</a></nav>}{children}</>
}
