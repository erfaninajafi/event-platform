'use client'
import dynamic from 'next/dynamic'
const Scene = dynamic(() => import('./scene'), { ssr: false })

export default function EventArtwork({ partner, preview = false }: { partner?: string; preview?: boolean }) {
    // Match the existing partner field so unrelated events do not acquire academy branding.
    const academy = /کارشناسان/.test((partner || '').replace(/ي/g, 'ی').replace(/ك/g, 'ک'))
    return <div className={academy ? 'art event-art event-art--dual' : 'art event-art'}>
        <div className="event-emblem event-emblem--quality">
            <img src="/0.png" alt="" />
            {!preview && <div className="event-orbit"><Scene /></div>}
        </div>
        {academy && <div className="event-emblem event-emblem--academy">
            <img src="/academy-emblem.webp" alt="نشان آکادمی کارشناسان" width={900} height={900} />
        </div>}
    </div>
}
