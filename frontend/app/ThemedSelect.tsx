'use client'
import {Children,isValidElement,useEffect,useId,useRef,useState,type ReactNode,type KeyboardEvent} from 'react'

type OptionProps={value?:string|number;disabled?:boolean;children?:ReactNode}
type SelectProps={
 children:ReactNode;value?:string|number|null;onChange:(event:{target:{value:string}})=>void;
 disabled?:boolean;required?:boolean;invalid?:boolean;id?:string;'aria-label'?:string
}
function asText(node:ReactNode):string{
 return Children.toArray(node).map(n=>typeof n==='string'||typeof n==='number'?String(n):isValidElement<{children?:ReactNode}>(n)?asText(n.props.children):'').join('')
}
export default function ThemedSelect({children,value,onChange,disabled=false,required=false,invalid=false,id,'aria-label':label}:SelectProps){
 const uid=useId(),listId=uid+'-list'
 const root=useRef<HTMLSpanElement>(null),trigger=useRef<HTMLButtonElement>(null),list=useRef<HTMLSpanElement>(null)
 const [open,O]=useState(false),[active,A]=useState(-1)
 const search=useRef({text:'',at:0})
 const opts=Children.toArray(children).flatMap(n=>{
  if(!isValidElement<OptionProps>(n)||n.type!=='option')return []
  const text=asText(n.props.children)
  return [{value:String(n.props.value??text),text,disabled:!!n.props.disabled}]
 })
 const current=String(value??''),selected=opts.findIndex(o=>o.value===current)
 const first=opts.findIndex(o=>!o.disabled)
 const last=opts.reduce((i,o,j)=>!o.disabled?j:i,-1)
 const visible=open&&!disabled
 function show(){if(!disabled){A(selected>=0&&!opts[selected].disabled?selected:first);O(true)}}
 function close(){O(false);search.current={text:'',at:0}}
 function choose(i:number){
  const opt=opts[i]
  if(!opt||opt.disabled||disabled)return
  close()
  onChange({target:{value:opt.value}})
  trigger.current?.focus({preventScroll:true})
 }
 function move(step:number){
  let i=active
  if(i<0){A(step>0?first:last);return}
  while(i+step>=0&&i+step<opts.length){i+=step;if(!opts[i].disabled){A(i);return}}
 }
 function key(e:KeyboardEvent<HTMLButtonElement>){
  if(e.key==='Tab'){close();return}
  if(e.key==='Escape'){if(visible){e.preventDefault();e.stopPropagation();close()}return}
  if(['Enter',' ','ArrowDown','ArrowUp','Home','End'].includes(e.key)){
   e.preventDefault()
   if(!visible){show();if(e.key==='Home')A(first);if(e.key==='End')A(last);return}
   if(e.key==='Enter'||e.key===' '){choose(active);return}
   if(e.key==='Home'){A(first);return}
   if(e.key==='End'){A(last);return}
   move(e.key==='ArrowDown'?1:-1);return
  }
  if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
   const now=Date.now(),s=search.current
   const prefix=(now-s.at<700?s.text:'')+e.key.toLocaleLowerCase()
   search.current={text:prefix,at:now}
   const normalize=(v:string)=>v.toLocaleLowerCase().replace(/ي/g,'ی').replace(/ك/g,'ک')
   const index=opts.findIndex(o=>!o.disabled&&normalize(o.text).startsWith(normalize(prefix)))
   if(index>=0){e.preventDefault();if(!visible)show();A(index)}
  }
 }
 useEffect(()=>{
  if(!visible)return
  function outside(e:PointerEvent){if(root.current&&!root.current.contains(e.target as Node))close()}
  document.addEventListener('pointerdown',outside)
  return()=>document.removeEventListener('pointerdown',outside)
 },[visible])
 useEffect(()=>{
  if(!visible||active<0)return
  const p=list.current,child=p?.children[active] as HTMLElement|undefined
  if(!p||!child)return
  const top=child.offsetTop,bottom=top+child.offsetHeight
  if(top<p.scrollTop)p.scrollTop=top
  else if(bottom>p.scrollTop+p.clientHeight)p.scrollTop=bottom-p.clientHeight
 },[visible,active])
 useEffect(()=>{if(disabled)O(false)},[disabled])
 return <span ref={root} className="theme-select">
  <button ref={trigger} id={id} type="button" className="theme-select-trigger" role="combobox"
   aria-label={label} aria-haspopup="listbox" aria-expanded={visible} aria-controls={listId}
   aria-activedescendant={visible&&active>=0?uid+'-option-'+active:undefined}
   aria-required={required||undefined} aria-invalid={invalid||undefined} disabled={disabled}
   onKeyDown={key} onClick={e=>{e.preventDefault();visible?close():show()}}
   onBlur={e=>{if(e.relatedTarget&&!root.current?.contains(e.relatedTarget as Node))close()}}>
   <span className={current===''?'theme-select-placeholder':''}>{opts[selected]?.text||'انتخاب کنید'}</span>
   <span className="theme-select-chevron" aria-hidden="true"/>
  </button>
  {visible&&<span ref={list} id={listId} className="theme-select-list" role="listbox" aria-label={label||'گزینه‌ها'}>
    {opts.map((o,i)=><span key={i} id={uid+'-option-'+i} role="option" aria-selected={o.value===current} aria-disabled={o.disabled||undefined}
      className={'theme-select-option'+(i===active?' theme-select-option--active':'')+(o.value===current?' theme-select-option--selected':'')}
      onMouseDown={e=>e.preventDefault()} onClick={e=>{e.preventDefault();e.stopPropagation();choose(i)}}>
      <span>{o.text}</span>{o.value===current&&<span className="theme-select-checkmark" aria-hidden="true">✓</span>}
    </span>)}
   {!opts.length&&<span className="theme-select-empty">گزینه‌ای موجود نیست</span>}
  </span>}
 </span>
}
