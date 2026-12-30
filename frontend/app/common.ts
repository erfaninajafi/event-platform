export const roles: Record<string, string> = {
    individual: 'فراگیر حقیقی',
    organization: 'سازمان یا شرکت',
    teacher: 'استاد یا متخصص',
    institute: 'مؤسسه همکار'
}
export const labels: Record<string, string> = {
    name: 'نام و نام خانوادگی',
    mobile: 'شماره همراه',
    national_id: 'کد ملی',
    email: 'ایمیل',
    job: 'شغل',
    position: 'سمت',
    company: 'نام سازمان یا مؤسسه',
    area: 'حوزه فعالیت',
    source: 'نحوه آشنایی',
    expertise: 'حوزه تخصصی',
    cooperation: 'زمینه همکاری',
    kind: 'نوع ارتباط',
    message: 'شرح درخواست یا سؤال',
    consent: 'رضایت برای پیگیری'
}
export function readLocal(key: string) { try { return localStorage.getItem(key) } catch { return null } }
export function writeLocal(key: string, value: string) { try { localStorage.setItem(key, value) } catch {} }
export function deviceId() { return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('') }
export async function api(url: string, d?: any) {
    const response = await fetch('/api/' + url, { method: d ? 'POST' : 'GET', headers: d ? { 'X-Event': '1', ...(d instanceof FormData ? {} : { 'Content-Type': 'application/json' }) } : {}, body: d instanceof FormData ? d : JSON.stringify(d), cache: 'no-store' })
    if (!response.ok) { const err = await response.json().catch(() => ({})); throw Error(typeof err.detail === 'string' ? err.detail : Array.isArray(err.detail) ? 'مقادیر فرم را بررسی کنید.' : 'درخواست انجام نشد. دوباره تلاش کنید.') }
    return url === 'admin/export' ? response.blob() : response.json()
}

export const REGISTRATION_KIND = 'درخواست ثبت‌نام'
export const RESERVATION_KIND = 'درخواست رزرو ثبت‌نام مدرسه عالی کیفیت'
export const ORG_DEPLOYMENT_KIND = 'درخواست استقرار نظام استاد–شاگردی در سازمان'
export const ORG_TRAINING_KIND = 'درخواست آموزش کارکنان با رویکرد نظام استاد–شاگردی'
export function requestKinds(role: string) {
    const specific = role === 'individual' ? [RESERVATION_KIND] :
        role === 'organization' ? [ORG_DEPLOYMENT_KIND, ORG_TRAINING_KIND] : []
    return [...specific, 'ثبت درخواست', 'طرح سؤال', 'درخواست همکاری', 'مشاوره', 'سایر']
}
export function normalizeDigits(value: string) {
    return value.replace(/[۰-۹]/g, x => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(x))).replace(/[٠-٩]/g, x => String('٠١٢٣٤٥٦٧٨٩'.indexOf(x)))
}
export function validNationalId(value: string) {
    const id = normalizeDigits(value.trim())
    if (!/^[0-9]{10}$/.test(id) || /^([0-9])\1{9}$/.test(id)) return false
    const remainder = [...id.slice(0, 9)].reduce((sum, digit, i) => sum + Number(digit) * (10 - i), 0) % 11
    return Number(id[9]) === (remainder < 2 ? remainder : 11 - remainder)
}
