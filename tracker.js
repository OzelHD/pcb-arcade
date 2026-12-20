export function checklist(board,record={}){
 const facts=[
  [board.bom==='Layout'?'Layout loaded':'Schematic created',board.bom==='Layout'?board.pcb:board.schematic],
  ['Footprints placed',board.footprints.length>0],
  [board.bom==='Layout'?'Parts read from layout':'BOM generated',board.bom==='Schematic'||board.parts?.length>0],
 ]
 const defaults=['Review layout & routing','Order parts','Assemble board','Run bench tests','Sign off build']
 const manual=record.tasks??defaults.map((title,i)=>({id:'stage'+i,title,done:false}))
 return [...facts.map(([title,done],i)=>({id:'source'+i,title,done,auto:true})),...manual]
}

function importance(part){
 const ref=part.refs[0]||''
 if(/^U|^IC|^RF/.test(ref))return /STM32|ZED-X|SEPS/.test(part.value)?0:/SX1280/.test(part.value)?1:2
 if(/^J/.test(ref))return 3
 if(/^BOM/.test(ref))return 6
 return 4
}
export function inventory(board,record={}){
 return [...board.parts,...(record.extra||[])].map(part=>{
  const changes=record.parts?.[part.id]||{}
  const stock=changes.stock??0, ordered=changes.ordered??0
  const pn=changes.pn??part.pn
  const review=!pn||pn==='-'||/placeholder|^ask_|^tbd$/i.test(pn)
  const required=changes.skip?0:part.qty*(record.builds??1)
  const need=Math.max(0,required-stock-ordered)
  const status=changes.skip?'Skipped':!required?'No build':stock>=required?'In stock':!need?'Ordered':review?'Review':'Needed'
  return {...part,pn,stock,ordered,required,need,status,review,note:changes.note||'',skip:!!changes.skip,
          ref:part.refs.join(', '),board:board.id,boardName:board.name,key:board.id+'/'+part.id}
 }).sort((a,b)=>importance(a)-importance(b)||a.ref.localeCompare(b.ref,'en',{numeric:true}))
}
// Prefer the current BOM and local overrides. The PCB also carries properties
// for unpopulated footprints, independent of what is purchased.
export function componentIndex(board,record={}){
 const dnp=new Set(board.dnp)
 const index=new Map()
 const number=pn=>pn?.trim() && pn.trim()!=='-' ? pn.trim() : ''
 function put(ref,part){
  const pcb=board.components?.[ref]
  const override=part&&record.parts?.[part.id]?.pn
  const pn=override!=null?number(override):number(part?.pn)||number(pcb?.pn)
  index.set(ref,{ref,value:part?.value||pcb?.value||'Not specified',
    pn:pn||'Not specified',dnp:dnp.has(ref)})
 }
 for(const ref of Object.keys(board.components||{}))put(ref)
 for(const part of inventory(board,record)){
  if(!part.manual)for(const ref of part.refs)put(ref,part)
 }
 return index
}
export function shopping(lines){
 const groups=new Map()
 for(const row of lines){
  if(!row.need)continue
  const key=row.review?row.key:row.pn
  if(!groups.has(key))groups.set(key,{...row,need:0,required:0,stock:0,ordered:0,items:[]})
  const g=groups.get(key)
  for(const field of ['need','required','stock','ordered'])g[field]+=row[field]
  g.items.push(row)
  g.ref=g.items.map(p=>p.ref).join(' / ')
  g.boardName=[...new Set(g.items.map(p=>p.boardName))].join(', ')
 }
 return [...groups.values()]
}
export function csv(rows,columns){
 const enc=value=>{
  let str=String(value??'')
  if(/^[=+@\-\t\r]/.test(str))str="'"+str
  return '"'+str.replaceAll('"','""')+'"'
 }
 const line=row=>row.map(enc).join(',')
 return '\ufeff'+[line(columns.map(c=>c[1])),...rows.map(p=>line(columns.map(c=>p[c[0]])))].join('\r\n')
}

