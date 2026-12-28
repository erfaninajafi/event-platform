'use client'
import ThemedSelect from './ThemedSelect'
export const roles:Record<string,string>={individual:'فراگیر',organization:'نماینده سازمان',teacher:'استاد یا خبره',institute:'مؤسسه همکار',other:'سایر'}
export const interests:Record<string,string>={individual:'توسعه حرفه‌ای فردی',teaching:'همکاری به‌عنوان استاد',workforce:'توسعه شایستگی کارکنان',system:'استقرار نظام استاد–شاگردی',other:'سایر',unspecified:'بدون اعلام'}
export const statuses:Record<string,string>={invited:'فهرست اولیه',reported:'اعلام حضور',confirmed:'حضور تأییدشده'}
export type Person={name:string,mobile:string,role:string,organization:string,interest:string}
export const emptyPerson=():Person=>({name:'',mobile:'',role:'individual',organization:'',interest:'unspecified'})
export function AttendanceFields({value,change,disabled=false}:{value:Person,change:(p:Partial<Person>)=>void,disabled?:boolean}){
 return <fieldset className="attendance-fields" disabled={disabled}>
  <label>نام و نام خانوادگی<input required maxLength={150} autoComplete="name" value={value.name} onChange={e=>change({name:e.target.value})}/></label>
  <label>شماره همراه<input required dir="ltr" type="tel" inputMode="tel" autoComplete="tel" maxLength={30} placeholder="09123456789" value={value.mobile} onChange={e=>change({mobile:e.target.value})}/></label>
  <label>گروه مخاطب<ThemedSelect disabled={disabled} value={value.role} onChange={e=>change({role:e.target.value})}>{Object.entries(roles).map(([k,v])=><option key={k} value={k}>{v}</option>)}</ThemedSelect></label>
  <label>سازمان یا مؤسسه (اختیاری)<input maxLength={150} autoComplete="organization" value={value.organization} onChange={e=>change({organization:e.target.value})}/></label>
  <label>نوع علاقه‌مندی (اختیاری)<ThemedSelect disabled={disabled} value={value.interest} onChange={e=>change({interest:e.target.value})}>{Object.entries(interests).map(([k,v])=><option key={k} value={k}>{v}</option>)}</ThemedSelect></label>
 </fieldset>
}
