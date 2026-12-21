export const roles: Record<string, string> = {
    individual: 'فراگیر حقیقی',
    organization: 'سازمان یا شرکت',
    teacher: 'استاد یا متخصص',
    institute: 'مؤسسه همکار'
}
export const labels: Record<string, string> = {
    name: 'نام و نام خانوادگی',
    mobile: 'شماره همراه',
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
export async function api(url: string, d?: any) {
    const response = await fetch('/api/' + url, { method: d ? 'POST' : 'GET', headers: d ? { 'X-Event': '1', ...(d instanceof FormData ? {} : { 'Content-Type': 'application/json' }) } : {}, body: d instanceof FormData ? d : JSON.stringify(d), cache: 'no-store' })
    if (!response.ok) { const err = await response.json().catch(() => ({})); throw Error(typeof err.detail === 'string' ? err.detail : 'درخواست انجام نشد. دوباره تلاش کنید.') }
    return url === 'admin/export' ? response.blob() : response.json()
}
