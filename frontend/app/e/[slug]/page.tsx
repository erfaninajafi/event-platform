'use client'
import ThemedSelect from '../../ThemedSelect'
import { useEffect, useState, useRef } from 'react'
import { useParams } from 'next/navigation'
import { roles, labels, api, deviceId, RESERVATION_KIND, ORG_TRAINING_KIND, requestKinds, normalizeDigits, validNationalId } from '../../common'
import { Path } from '../../questionnaire'
import EventArtwork from '../../event-artwork'
const fields: Record<string, string> = { individual: 'name national_id mobile email job company position source', organization: 'company area name position mobile email source', teacher: 'name expertise mobile email', institute: 'company area cooperation name position mobile email' }
type PaymentReceipt = { code: string, amount_toman: number, payment_status: 'awaiting_gateway' }
function requiredField(role: string, field: string) {
    return ['name','mobile','area','expertise','cooperation'].includes(field) || (role==='individual' && ['national_id','company'].includes(field)) || (['organization','institute'].includes(role) && ['position','company'].includes(field))
}
export default function Event() {
    const { slug } = useParams()
    const [e, E] = useState<any>(), [step, S] = useState(0), [role, R] = useState(''), [data, D] = useState<Record<string, string>>({}), [error, F] = useState(''), [code, C] = useState(''), [busy, B] = useState(false), [cv, V] = useState<File>(), [consent, K] = useState(false)
    const [run, W] = useState<any>()
    const [receipt, Q] = useState<PaymentReceipt>()
    const id = useRef('')
    useEffect(() => { Promise.all([api('event/' + slug), api('path/' + slug + '/form')]).then(([ev, r]) => { W(r); E(ev) }).catch(x => F(x.message)) }, [slug])
    const go = (n: number) => { F(''); S(n); window.scrollTo(0, 0) }
    async function send() {
        if (busy) return; B(true); F('')
        try {
            if (!id.current) id.current = deviceId()
            const body = new FormData(); body.set('payload', JSON.stringify({ id: id.current, event: slug, role, data, consent })); if (cv) body.set('cv', cv)
            const result = await api('register', body)
            if (typeof result === 'string') { C(result); Q(undefined); go(4) }
            else if (result?.payment_status === 'awaiting_gateway') { C(result.code); Q(result); go(5) }
            else throw Error('پاسخ ثبت درخواست معتبر نیست.')
        } catch (x: any) { F(x.message) } finally { B(false) }
    }
    if (!e) return <main className="flow" role={error?'alert':'status'}><h1>{error || 'در حال دریافت اطلاعات…'}</h1>{error&&<button className="gold" onClick={()=>location.reload()}>تلاش مجدد</button>}</main>
    if (run && e.active) return <Path key={run.id} event={e} run={run} />
    return <div className="public" style={{ background: 'radial-gradient(ellipse at 38% 36%, ' + e.color + ', #02191d 88%)' }}>
        {!step ? <section className="hero"><div className="brand">{e.logo ? <img width="58" alt="" src={e.logo} /> : <i>Q</i>} {e.organizer}</div><div className="partner">{e.partner}</div>
            <EventArtwork partner={e.partner} />
            <div className="copy"><h1>{e.title}</h1><h2>{e.slogan}</h2><p>{e.description}</p></div>
            <div><button className="gold" disabled={!e.active} onClick={() => go(1)}>{e.active ? 'شروع ثبت درخواست' : 'پذیرش درخواست بسته است'}</button></div></section> :
            <main className="flow"><strong>{e.title}</strong>{step < 4 && <><button className="back" disabled={busy} onClick={() => go(step - 1)}>بازگشت</button><p className="step-label">مرحله {step.toLocaleString('fa-IR')} از ۳</p><progress aria-label="پیشرفت ثبت درخواست" max="3" value={step} /></>}
                {step === 1 && <><h1>در چه نقشی هستید؟</h1>{Object.entries(roles).map(([k, v]) => <button className="choice" key={k} onClick={() => { if (k !== role) { D({}); V(undefined); K(false); id.current = '' } R(k); go(2) }}>{v}</button>)}</>}
                {step === 2 && <form onSubmit={a => { a.preventDefault(); if (!data.kind) { F('نوع ارتباط را انتخاب کنید.'); document.getElementById('registration-kind')?.focus(); return } if (role === 'individual' && !validNationalId(data.national_id || '')) { F('کد ملی معتبر ۱۰ رقمی وارد کنید.'); document.getElementById('national-id')?.focus(); return } if (role === 'individual' && !data.company?.trim()) { F('نام سازمان یا مؤسسه الزامی است.'); return } if (!requestKinds(role).includes(data.kind)) { F('نوع ارتباط را انتخاب کنید.'); return } if (data.kind===ORG_TRAINING_KIND && !data.message?.trim()) { F('لطفاً تعداد فراگیران مدنظر را در شرح درخواست وارد کنید.'); document.getElementById('registration-message')?.focus(); return } go(3) }}><h1>{roles[role]}</h1>
                    {fields[role].split(' ').map(k => <label key={k}>{k === 'name' && ['organization', 'institute'].includes(role) ? 'نام و نام خانوادگی نماینده' : labels[k]}{requiredField(role,k) ? ' *' : ''}
                        <input id={k==='national_id'?'national-id':undefined} required={requiredField(role,k)} autoComplete={k==='mobile'?'tel':k==='email'?'email':k==='name'?'name':k==='company'?'organization':'off'} dir={['mobile','email','national_id'].includes(k)?'ltr':undefined} inputMode={['mobile','national_id'].includes(k)?'numeric':undefined} type={k === 'mobile' ? 'tel' : k === 'email' ? 'email' : 'text'} pattern={k === 'mobile' ? '[0۰٠][9۹٩][0-9۰-۹٠-٩]{9}' : undefined} placeholder={k === 'mobile' ? '09123456789' : ''} maxLength={k==='national_id'?10:150} value={data[k] || ''} onChange={a => D({ ...data, [k]: k==='national_id'?normalizeDigits(a.target.value):a.target.value })} /></label>)}
                    {role === 'teacher' && <label>رزومه PDF تا ۲ مگابایت {cv?.name}<input type="file" accept=".pdf" onChange={a => { let f = a.target.files?.[0]; if (f && (f.size > 2097152 || !f.name.toLowerCase().endsWith('.pdf'))) { a.target.value = ''; F('فایل باید PDF و حداکثر ۲ مگابایت باشد'); V(undefined) } else { V(f); F('') } }} /></label>}
                    <label>نوع ارتباط *<ThemedSelect id="registration-kind" required invalid={error==='نوع ارتباط را انتخاب کنید.'} value={data.kind || ''} onChange={a => { D({ ...data, kind: a.target.value }); if(error==='نوع ارتباط را انتخاب کنید.') F('') }}><option value="">انتخاب کنید</option>{requestKinds(role).map(k => <option key={k}>{k}</option>)}</ThemedSelect></label>
                    <label>شرح درخواست یا سؤال{data.kind===ORG_TRAINING_KIND?' *':''}
                        {data.kind===ORG_TRAINING_KIND && <span id="training-request-hint" style={{display:'block',margin:'6px 0'}}>لطفاً تعداد فراگیرانی را که برای معرفی مدنظر دارید، در قسمت شرح درخواست وارد کنید.</span>}
                        <textarea id="registration-message" required={data.kind===ORG_TRAINING_KIND} aria-describedby={data.kind===ORG_TRAINING_KIND?'training-request-hint':undefined} maxLength={1500} value={data.message || ''} onChange={a => D({ ...data, message: a.target.value })} />
                    </label><button className="gold">بازبینی اطلاعات</button></form>}
                {step === 3 && <><h1>بازبینی اطلاعات</h1><p>{roles[role]}</p>{Object.entries(data).map(([k, v]) => v && <p key={k}>{labels[k]} · {v}</p>)}{cv?.name}
                    <label><input type="checkbox" checked={consent} onChange={a => K(a.target.checked)} /> برای پیگیری این درخواست با تماس و انتقال اطلاعات لازم فرم به سامانه ExAcd موافقم.</label>
                    <button className="gold" disabled={!consent || busy} onClick={send}>{busy ? 'در حال ثبت…' : 'ثبت درخواست'}</button></>}
                {step === 4 && <><h1>{data.kind===RESERVATION_KIND?'درخواست رزرو ثبت‌نام شما ثبت شد':'درخواست شما ثبت شد'}</h1>{data.kind===RESERVATION_KIND && <p>درخواست شما برای پیگیری ثبت شد؛ این مرحله به معنای ثبت‌نام قطعی یا پرداخت نیست.</p>}<p>کد پیگیری</p><h2 dir="ltr" className="tracking-code">{code}</h2><p>این کد را برای پیگیری نزد خود نگه دارید.</p><button className="gold" onClick={() => location.reload()}>بازگشت به آغاز</button></>}
                {step === 5 && receipt && <section aria-label="پیش‌فاکتور ثبت‌نام">
                    <h1>پیش‌فاکتور ثبت‌نام</h1>
                    <p>درخواست ثبت‌نام دریافت شد؛ هنوز پرداخت و ثبت‌نام قطعی انجام نشده است.</p>
                    <p>نام فراگیر: {data.name}</p>
                    <p>سازمان: {data.company}</p>
                    <p>کد پیگیری</p><h2 dir="ltr" className="tracking-code">{receipt.code}</h2>
                    <p>مبلغ قابل پرداخت</p><h2>{receipt.amount_toman.toLocaleString('fa-IR')} تومان</h2>
                    <p role="status">وضعیت: در انتظار فعال‌شدن درگاه پرداخت</p>
                    <button className="gold" disabled>پرداخت آنلاین زرین‌پال</button>
                    <p>درگاه در حال حاضر فعال نیست. هیچ مبلغی دریافت نشده است.</p>
                    <button className="back" onClick={()=>location.reload()}>بازگشت به آغاز</button>
                </section>}
                {error && <p role="alert">{error}</p>}</main>}</div>
}
