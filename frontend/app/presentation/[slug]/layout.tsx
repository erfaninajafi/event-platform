'use client'
import {Suspense,type ReactNode} from 'react'
import {useSearchParams} from 'next/navigation'
import {AudienceFrame} from '../../AudienceNavigation'

function PresentationRoute({children}:{children:ReactNode}){
 const query=useSearchParams()
 return query.get('audience')==='1'
  ? <div className="event-audience-presentation"><AudienceFrame current="presentation">{children}</AudienceFrame></div>
  : <>{children}</>
}

export default function PresentationLayout({children}:{children:ReactNode}){
 return <Suspense fallback={<div className="presentation-screen presentation-loading" role="status">در حال اتصال…</div>}><PresentationRoute>{children}</PresentationRoute></Suspense>
}
