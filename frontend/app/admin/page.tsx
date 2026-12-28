'use client'
import ThemedSelect from '../ThemedSelect'
import { useEffect, useState, useRef } from 'react'
import { api, labels, roles } from '../common'
import Studio from './studio/Studio'
import ControlRoom from './ControlRoom'
import PanelQuestions from './PanelQuestions'
import WorkshopStudio from './WorkshopStudio'
import EvaluationAdmin from './EvaluationAdmin'
import ResourcesAdmin from './ResourcesAdmin'
import AttendanceAdmin from './AttendanceAdmin'
const states = ['جدید', 'در حال بررسی', 'تماس گرفته شده', 'در حال مذاکره', 'بسته‌شده']
const delivery: any = { sent: 'ارسال موفق', pending: 'در صف', failed: 'ناموفق' }
const titles: any = { slug: 'شناسه انگلیسی ثابت', title: 'نام همایش', organizer: 'برگزارکننده', partner: 'متن همکاری', slogan: 'شعار', description: 'توضیحات کوتاه', color: 'رنگ زمینه', logo: 'نشانی HTTPS لوگو', endpoint: 'نشانی API مقصد ExAcd' }
const columns: any = { code: 'کد', event: 'همایش', role: 'نوع مخاطب', name: 'نام', mobile: 'موبایل', company: 'سازمان', kind: 'نوع ارتباط', created: 'تاریخ ثبت', state: 'پیگیری', delivery: 'ارسال', email: 'ایمیل', position: 'سمت', area: 'حوزه فعالیت', source: 'نحوه آشنایی', expertise: 'تخصص', cooperation: 'همکاری', job: 'شغل', message: 'شرح درخواست', note: 'یادداشت' }
const date = (v: string) => new Date(v).toLocaleString('fa-IR', { timeZone: 'Asia/Tehran' })
const norm = (v: any) => String(v ?? '').replace(/[۰-۹]/g, x => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(x))).replace(/[٠-٩]/g,x=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(x))).replace(/ي/g, 'ی').replace(/ك/g, 'ک').toLowerCase()
export default function Admin() {
    const drawer=useRef<HTMLDialogElement>(null)
    const [authBusy, AB] = useState(false), [notice, N] = useState('')
    const [items, I] = useState<any[]>([]), [events, E] = useState<any[]>([]), [pass, P] = useState(''), [signed, A] = useState(false), [error, X] = useState(''), [tab, T] = useState(0), [filter, F] = useState<any>({}), [item, J] = useState<any>(), [event, H] = useState<any>(), [sort, U] = useState('created'), [asc, O] = useState(false), [visible, V] = useState(Object.keys(columns).slice(0, 10)), [page, G] = useState(0)
    const load = async () => { const ev = await api('admin/events'); E(ev); I(await api('admin/records')); A(true) }
    async function run(fn: () => Promise<any>) { try { X(''); N(''); await fn() } catch (x: any) { X(x.message); if (x.message === 'ورود لازم است') A(false) } }
    useEffect(() => { if(new URLSearchParams(location.search).get('section')==='live') T(3); if(new URLSearchParams(location.search).get('section')==='control') T(4); if(new URLSearchParams(location.search).get('section')==='qa') T(5); if(new URLSearchParams(location.search).get('section')==='workshop') T(6); if(new URLSearchParams(location.search).get('section')==='evaluation') T(7); if(new URLSearchParams(location.search).get('section')==='resources') T(8); if(new URLSearchParams(location.search).get('section')==='attendance') T(9); load().catch(() => { }); try { const p = JSON.parse(localStorage.settings); if(Array.isArray(p.visible)) V(p.visible.filter((v:string)=>v in columns)); if(p.filter&&typeof p.filter==='object') F(p.filter) } catch { } }, [])
    useEffect(()=>{if(item&&drawer.current&&!drawer.current.open)drawer.current.showModal()},[item])
    if (!signed) return <div className="admin"><form className="panel" style={{ maxWidth: 420, marginTop: '12vh' }} onSubmit={e => { e.preventDefault(); if(authBusy)return; AB(true); run(async () => { await api('login', { password: pass }); P(''); await load() }).finally(()=>AB(false)) }}><h1>ورود مدیر همایش‌ها</h1><label>رمز مدیریت<input type="password" autoComplete="current-password" required value={pass} onChange={e => P(e.target.value)} /></label><button disabled={authBusy}>{authBusy?'در حال ورود…':'ورود'}</button><p role="alert">{error}</p></form></div>
    const records = items.map(x => ({ ...x, ...x.data })), counts = new Map()
    for (const r of records) { const key = r.event + r.mobile; counts.set(key, (counts.get(key) || 0) + 1) }
    const dateKey=(v:string)=>norm(v).trim().split(/[،, ]/)[0].split('/').map((x,i)=>i?x.padStart(2,'0'):x).join('/')
    const rows = records.filter(r => Object.entries(filter).every(([k, v]: any) => !v || (k === 'query' ? norm(Object.values(r).join(' ')).includes(norm(v)) : k === 'from' || k === 'to' ? (k === 'from' ? dateKey(date(r.created)) >= dateKey(v) : dateKey(date(r.created)) <= dateKey(v)) : k === 'dup' ? counts.get(r.event + r.mobile) > 1 : r[k] === v))).sort((a, b) => (asc ? 1 : -1) * String(a[sort] || '').localeCompare(String(b[sort] || ''), 'fa'))
    const currentPage=Math.min(page,Math.max(0,Math.ceil(rows.length/40)-1))
    const change = (k: string, v: any) => { F({ ...filter, [k]: v }); G(0) }
    const val = (k: string, v: string) => k === 'role' ? roles[v] : k === 'delivery' ? delivery[v] : k === 'created' ? date(v) : k === 'event' ? events.find(e => e.slug === v)?.title : v
    async function download(csv: boolean) { const b = await api('admin/export', { ids: rows.map(r => r.id), csv }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'requests.' + (csv ? 'csv' : 'xlsx'); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000) }
    return <div className="admin"><div className="panel"><div className="row"><h1 className="admin-title">مدیریت همایش‌ها</h1>{['درخواست‌ها', 'همایش‌ها و اتصال API', 'طراحی فرم ثبت درخواست', 'تعامل زنده همایش', 'مدیریت اجرای نشست', 'پرسش و پاسخ پنل', 'کارگاه‌ها', 'ارزیابی نشست', 'مستندات و منابع', 'پذیرش و حضور'].map((t, i) => <button key={t} aria-pressed={tab===i} className={tab === i ? '' : 'alt'} onClick={() => {T(i);X('');N('')}}>{t}</button>)}<button className="alt" onClick={() => run(load)}>به‌روزرسانی</button><button className="alt" onClick={() => run(async () => { await api('logout', {}); location.reload() })}>خروج</button></div><p role="alert">{error}</p><p role="status">{notice}</p></div>
        <div hidden={tab!==2}><Studio mode="form" events={events} active={tab===2}/></div>
        <div hidden={tab!==3}><Studio mode="live" events={events} active={tab===3}/></div>
        <div hidden={tab!==4}><ControlRoom events={events} active={tab===4}/></div>
        <div hidden={tab!==5}><PanelQuestions events={events} active={tab===5}/></div>
        <div hidden={tab!==6}><WorkshopStudio events={events} active={tab===6}/></div>
        <div hidden={tab!==7}><EvaluationAdmin events={events} active={tab===7}/></div>
        <div hidden={tab!==8}><ResourcesAdmin events={events} active={tab===8}/></div>
        <div hidden={tab!==9}><AttendanceAdmin events={events} active={tab===9}/></div>
        {tab >= 2 ? null : tab === 1 ? <section className="panel"><div className="row">{events.map(e => <button key={e.slug} onClick={() => H({ ...e, existing: true })}>{e.title}</button>)}<button className="alt" onClick={() => H({ slug: '', title: '', active: false, color: '#043536' })}>همایش جدید</button></div>
            {event && <form onSubmit={a => { a.preventDefault(); run(async () => { await api('admin/events', event); await load(); H({ ...event, existing: true }); N('ذخیره شد') }) }}>
                <h2>{event.title || 'ایجاد همایش'}</h2>
                {event.existing && <div className="row"><a href={'/e/' + event.slug} target="_blank" rel="noopener noreferrer">نمایش صفحه</a><a href={'/api/admin/qr/' + event.slug} download={event.slug + '.png'}>دانلود QR</a></div>}
                {Object.keys(titles).map(k => <label key={k}>{titles[k]}<input disabled={event.existing && k === 'slug'} pattern={k === 'slug' ? '[a-z0-9\\-]{1,70}' : undefined} required={['slug', 'title'].includes(k)} type={k === 'color' ? 'color' : ['endpoint', 'logo'].includes(k) ? 'url' : 'text'} value={event[k] || ''} onChange={a => H({ ...event, [k]: a.target.value })} /></label>)}
                <p>با تنظیم مقصد، درخواست‌های در صف این همایش ارسال می‌شوند. نشانی خالی ارسال را متوقف می‌کند.</p>
                <label><input type="checkbox" checked={event.active} onChange={a => H({ ...event, active: a.target.checked })} /> پذیرش ثبت درخواست بعد از همایش</label> <button>ذخیره همایش</button><p role="alert">{error}</p></form>}</section> :
            <><div className="panel"><div className="row">{[['نتایج', rows.length], ['جدید', rows.filter(r => r.state === 'جدید').length], ...Object.keys(delivery).map(k => [delivery[k], rows.filter(r => r.delivery === k).length])].map(([k, n]) => <div key={k} className="metric">{k}<b>{n}</b></div>)}</div>
                <div className="row">{Object.entries(roles).map(([k, v]) => <label key={k}>{v} · {rows.filter(r => r.role === k).length}<progress style={{ display: 'block', width: '100%' }} value={rows.filter(r => r.role === k).length} max={rows.length || 1} /></label>)}</div>
                <label>جستجو در اطلاعات و یادداشت‌ها<input value={filter.query || ''} onChange={e => change('query', e.target.value)} /></label>
                <div className="row">{['event', 'role', 'kind', 'state', 'delivery', 'company'].map(k => <label key={k}>{columns[k]}<ThemedSelect value={filter[k] || ''} onChange={e => change(k, e.target.value)}><option value="">همه</option>{Array.from(new Set(records.map(r => r[k]).filter(Boolean))).map(v => <option key={v} value={v}>{val(k, v)}</option>)}</ThemedSelect></label>)}</div>
                <div className="row">{['from', 'to'].map(k => <label key={k}>{k === 'from' ? 'از تاریخ شمسی' : 'تا تاریخ شمسی'}<input dir="ltr" placeholder="1405/09/01" value={filter[k] || ''} onChange={a => change(k, a.target.value)} /></label>)}<label><input type="checkbox" checked={!!filter.dup} onChange={a => change('dup', a.target.checked)} /> موبایل تکراری در همایش</label></div>
                <details><summary>ستون‌های جدول</summary>{Object.entries(columns).map(([k, t]: any) => <label key={k}><input type="checkbox" checked={visible.includes(k)} onChange={() => V(visible.includes(k) ? visible.filter(x => x !== k) : [...visible, k])} />{t} </label>)}</details>
                <div className="row"><button onClick={() => { localStorage.settings = JSON.stringify({ visible, filter }); N('نمای جدول ذخیره شد') }}>ذخیره نما</button><button className="alt" onClick={() => { F({}); G(0); localStorage.removeItem('settings') }}>حذف فیلترها</button>{['Excel', 'CSV'].map(t => <button key={t} onClick={() => run(() => download(t === 'CSV'))}>خروجی {t}</button>)}</div></div>
                <section className="panel"><div className="table-scroll" tabIndex={0} role="region" aria-label="جدول درخواست‌ها"><table><thead><tr><th>پرونده</th>{visible.map(k => <th key={k} scope="col" aria-sort={sort===k?(asc?'ascending':'descending'):'none'}><button className="sort-button" onClick={() => { U(k); O(sort===k?!asc:true);G(0) }}>{columns[k]} {sort === k ? (asc ? '▲' : '▼') : ''}</button></th>)}</tr></thead><tbody>{rows.slice(currentPage*40,(currentPage+1)*40).map(r => <tr key={r.id}><td><button onClick={() => { J(r); X('') }}>جزئیات</button></td>{visible.map(k => <td key={k}>{val(k, r[k])}</td>)}</tr>)}</tbody></table></div>
                    {!rows.length && <p>درخواستی برای نمایش وجود ندارد.</p>}<button disabled={!currentPage} onClick={() => G(currentPage - 1)}>قبلی</button> {(currentPage + 1).toLocaleString('fa-IR')} / {Math.max(1,Math.ceil(rows.length/40)).toLocaleString('fa-IR')} <button disabled={(currentPage + 1) * 40 >= rows.length} onClick={() => G(currentPage + 1)}>بعدی</button></section>
                {item && <dialog className="record-dialog" ref={drawer} aria-label="جزئیات درخواست" onCancel={()=>J(null)}><button onClick={() => {drawer.current?.close();J(null)}}>بستن</button><h2>{item.name}</h2>{Object.keys(columns).filter(k => item[k] && !['state', 'note'].includes(k)).map(k => <p key={k}>{columns[k]} · {val(k, item[k])}</p>)}{item.resume && <a href={'/api/admin/cv/' + item.id}>دریافت رزومه</a>}
                    <label>پیگیری<ThemedSelect value={item.state} onChange={a => J({ ...item, state: a.target.value })}>{states.map(s => <option key={s}>{s}</option>)}</ThemedSelect></label><label>یادداشت<textarea rows={4} value={item.note} onChange={a => J({ ...item, note: a.target.value })} /></label>
                    <button onClick={() => run(async () => { await api('admin/record/' + item.id, { state: item.state, note: item.note }); await load(); J(null) })}>ذخیره تغییرات</button><h2>سوابق ارسال</h2>{item.logs.map((l: any, i: number) => <p key={i}>{new Date(l.time * 1000).toLocaleString('fa-IR')} · {l.result}</p>)}
                    {item.delivery === 'failed' && <button onClick={() => run(async () => { await api('admin/record/' + item.id, { retry: true }); await load(); J(null) })}>ارسال مجدد</button>}<p role="alert">{error}</p></dialog>}</>}</div>
}
