import type {ReactNode} from 'react'
import {AudienceFrame} from '../../AudienceNavigation'

export default function AudienceRouteLayout({children}:{children:ReactNode}){
 return <AudienceFrame current="registration">{children}</AudienceFrame>
}
