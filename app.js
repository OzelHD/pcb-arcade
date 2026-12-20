import {icon} from './icons.js'
import {pickMirRecording,resetMirRecording} from './music.js'
import {checklist,inventory,shopping,csv,componentIndex} from './tracker.js'
import {directoryFiles,selectedFiles,directoryHandle,scan} from './workspace.js'

const $=id=>document.getElementById(id), all=s=>Array.from(document.querySelectorAll(s))
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const main=document.querySelector('main')
for(const el of all('[data-icon]')){
 const n=el.matches('.tiny,.titlebar button')?13:el.closest('.toolbar')?el.classList.contains('small')?17:21:16
 el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon,n))
 if(el.title&&!el.textContent.trim()) el.setAttribute('aria-label',el.title)
}
let catalog={boards:[]}, state, current,viewer,tab='bom',sort='',direction=1, visible=[], selectedKey,closed=false
let history=[],future=[],pending=Promise.resolve(), blocked=false,unsaved=0,notifyTimer
const record=id=>state.boards[id]||{}
const list=b=>checklist(b,record(b.id))
const allScope=()=>$('scope').value==='all'
const sum=(rows,key)=>rows.reduce((n,p)=>n+p[key],0)
const byId=id=>catalog.boards.find(b=>b.id===id)
const fmt=d=>new Date(d).toLocaleString('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})
function feedback(msg='Ready',error=false){
 clearTimeout(notifyTimer)
 $('feedback').innerHTML=(error?'⚠':icon('ok',13))+' '+esc(msg)
 $('feedback').title=msg
 $('feedback').classList.toggle('error',error)
 if(msg!=='Ready'&&!error)notifyTimer=setTimeout(()=>feedback(),4000)
}
const storageKey='pcb-arcade-v1'
let folder=null,reconnect=null,busy=false,demo
function readState(){
 const data=JSON.parse(localStorage.getItem(storageKey)||'null')
 return data||{revision:0,boards:{},log:[]}
}
function writeState(data){
 if(readState().revision!==data.revision)throw Error('Another tab saved changes. Download a backup and reload this page.')
 const next={...data,revision:data.revision+1}
 localStorage.setItem(storageKey,JSON.stringify(next))
 return next
}
function updateButtons(){
 $('linkButton').querySelector('span').textContent=reconnect?'Reconnect folder':'Link KiCad folder'
 $('rescan').hidden=!folder
 for(const id of ['rescan','linkButton'])$(id).disabled=busy
}
function scanProgress(label){
 syncIndicator(label)
 $('linkButton').querySelector('span').textContent=label
 if(!viewer)$('modelNote').textContent=label+'…'
}
async function install(handle,list,automatic=false){
 if(busy)return
 busy=true
 updateButtons()
 if(!automatic)scanProgress('Reading folder')
 try{
  const files=handle?await directoryFiles(handle):selectedFiles(list)
  const {boards,errors}=await scan(files,automatic?catalog.boards:[],scanProgress)
  if(automatic&&boards.length===catalog.boards.length&&boards.every((b,i)=>b===catalog.boards[i])){
   catalog.error=''
   catalog.errors=errors
   return
  }
  if(automatic&&($('party').open||$('expedition').open||$('dialog').open))return
  const root=handle?.name||files[0][1].webkitRelativePath?.split('/')[0]||'Local files'
  const preferred=automatic?current?.id:localStorage.getItem('pcb-arcade-board')
  folder=handle
  reconnect=null
  if(!automatic){try{await directoryHandle(folder)}catch{}}
  catalog={root,boards,errors}
  history=[];future=[]
  choose(preferred)
  feedback(boards.length+' board'+(boards.length===1?'':'s')+' loaded')
  if(errors.length&&!automatic)sources()
 }catch(e){
  if(automatic){
   catalog.error=e.message
   if(e.name==='NotAllowedError'){reconnect=folder;folder=null}
  }else if(e.name!=='AbortError'){
   dialog('Could not load layouts','<p>'+esc(e.message)+'</p><p>Select the folder that contains your .kicad_pcb files, or use File → Open board files.</p>')
  }
 }finally{
  busy=false
  updateButtons()
  syncIndicator('',catalog.error)
 }
}
async function link(another=false){
 if(busy)return
 if(!window.showDirectoryPicker)return $('folderPicker').click()
 try{
  if(!another&&reconnect&&(await reconnect.requestPermission({mode:'read'}))==='granted'){
   return install(reconnect)
  }
  const handle=await window.showDirectoryPicker({mode:'read',id:'pcb-arcade'})
  await install(handle)
 }catch(e){
  if(e.name!=='AbortError')$('folderPicker').click()
 }
}
async function useDemo(reset=true){
 if(busy)return
 if(reset){
  folder=null;reconnect=null
  try{await directoryHandle(null)}catch{}
  localStorage.removeItem('pcb-arcade-board')
  history=[];future=[]
 }
 catalog={boards:[demo],root:'Demo board',errors:[]}
 choose(demo.id)
 updateButtons()
 feedback('Ready')
}
for(const id of ['folderPicker','filePicker']){
 $(id).onchange=e=>{
  const files=Array.from(e.target.files)
  e.target.value=''
  if(files.length)install(null,files)
 }
}
function save(){
 const snapshot=structuredClone({boards:state.boards,log:state.log})
 unsaved++
 pending=pending.then(async()=>{
  if(blocked)return
  const result=writeState({...snapshot,revision:state.revision})
  state.revision=result.revision
  feedback('Saved locally')
 }).catch(e=>{
  blocked=true
  feedback('Save failed',true)
  dialog('Save failed',`<p>${esc(e.message)}</p><p>Your latest edits are only available in this tab. Download a copy before reloading.</p><button type="button" data-act="backup">Download copy</button>`)
 }).finally(()=>unsaved--)
}
window.onbeforeunload=e=>{if(unsaved||blocked){e.preventDefault();e.returnValue=''}}
function change(board,message,edit){
 if(blocked)return feedback('Save failed • reload',true)
 const before=structuredClone(record(board.id))
 const after=structuredClone(before)
 edit(after)
 history.push({id:board.id,before,after,message})
 if(history.length>100)history.shift()
 future=[]
 commit(board.id,after,message)
}
function commit(id,data,message){
 state.boards[id]=structuredClone(data)
 state.log.unshift({time:new Date().toISOString(),id,message})
 state.log=state.log.slice(0,1000)
 save();redraw()
}
function undo(redo=false){
 const from=redo?future:history, to=redo?history:future
 if(!from.length||blocked)return
 const cmd=from.pop()
 to.push(cmd)
 commit(cmd.id,redo?cmd.after:cmd.before,(redo?'Redid • ':'Undid • ')+cmd.message)
}
function renderTree(){
 $('tree').innerHTML=`<button class="root" aria-expanded="${!closed}"><span class="expander">${closed?'+':'−'}</span>${icon('folder',18)} <b>${esc(catalog.root)}</b></button>`+
 catalog.boards.map(b=>`<button class="branch ${b===current?'selected':''}" data-board="${esc(b.id)}" title="${esc(b.source)}" ${closed?'hidden':''}>${icon('board',17)}<span>${esc(b.name)}</span></button>`).join('')
 $('tree').querySelector('.root').onclick=()=>{closed=!closed;renderTree()}
 for(const b of all('.branch'))b.onclick=()=>choose(b.dataset.board)
}
function renderTasks(){
 const rows=list(current),done=rows.filter(t=>t.done).length,pct=Math.round(100*done/rows.length)
 $('progress').innerHTML=`<div><span>${done} of ${rows.length} completed</span><b>${pct}%</b></div><div class="meter" role="progressbar" aria-valuenow="${pct}" aria-label="Build progress"><i style="width:${pct}%"></i></div>`
 $('checklist').innerHTML=rows.map((t,i)=>`<div class="task ${t.done?'done':''}">
  <input type="checkbox" ${t.done?'checked':''} ${t.auto?'disabled':''} aria-label="${esc(t.title)}">
  <button title="${t.auto?'Detected from KiCad • View source details':'Edit task'}" class="${t.auto?'auto':''}"><span>${esc(t.title)}</span>${t.auto?'<small>KiCad</small>':icon('pencil',13)}</button>
 </div>`).join('')
 all('.task').forEach((el,i)=>{
  const item=rows[i]
  el.querySelector('button').onclick=()=>item.auto?sources():editTask(item)
  el.querySelector('input').onchange=()=>tasksEdit((item.done?'Reopened ':'Completed ')+item.title,items=>items.find(t=>t.id===item.id).done=!item.done)
 })
}
function tasksEdit(message,edit){
 const tasks=list(current).filter(t=>!t.auto)
 edit(tasks)
 change(current,message,r=>r.tasks=tasks)
}
function makeTask(title){
 if(!title.trim())return
 tasksEdit('Added task • '+title,arr=>arr.push({id:crypto.randomUUID(),title:title.trim(),done:false}))
 $('taskName').value=''
 $('checklist').scrollTop=$('checklist').scrollHeight
}
$('quick').onsubmit=e=>{e.preventDefault();makeTask($('taskName').value)}
function editTask(t){
 dialog(t?'Edit task':'New task',`<label>Task for ${esc(current.name)}<input name="title" maxlength="120" value="${esc(t?.title)}" autofocus required pattern=".*\\S.*"></label>`,f=>{
  const title=f.get('title').trim()
  if(t)tasksEdit('Renamed task • '+title,items=>items.find(row=>row.id===t.id).title=title)
  else makeTask(title)
 },t?()=>tasksEdit('Removed task • '+t.title,items=>items.splice(items.findIndex(v=>v.id===t.id),1)):null)
}
function renderBoard(){
 const b=current,rec=record(b.id)
 $('projectTitle').textContent='—  '+b.name
 $('viewLabel').innerHTML=`<b>${esc(b.name)}</b>${b.rev?'Rev '+esc(b.rev)+' &nbsp;·&nbsp; ':''}${b.size.join(' × ')} mm`
 if(b!==demo){
  const chip=document.createElement('button')
  chip.className='geometry'+(b.glb&&!b.stale&&!b.missing?.length?'':' estimated')
  chip.textContent=b.missing?.length?'KiCad 3D · '+b.missing.length+' missing':b.glb?(b.stale?'Older KiCad 3D':'KiCad 3D'):'Estimated 3D · Improve'
  chip.title='3D model details and KiCad exporter'
  chip.dataset.act='models'
  $('viewLabel').append(chip)
 }
 syncIndicator(catalog.sync,catalog.error)
 const fields=[['Revision',b.rev||'—'],['Dimensions',b.size.join(' × ')+' mm'],['Copper layers',b.layers],['Footprints',b.footprints.length],['Vias',b.vias.length]]
 $('specs').innerHTML=fields.map(([k,v])=>`<div class="spec">${k}<b>${esc(v)}</b></div>`).join('')+`<label class="spec">Build quantity<input type="number" min="0" max="9999" value="${rec.builds??1}" id="builds" title="Number of boards to build"></label>`
 $('builds').onchange=e=>{
  const n=e.target.valueAsNumber
  if(!e.target.checkValidity()||!Number.isInteger(n))return renderBoard()
  change(b,'Set build quantity to '+n,r=>r.builds=n)
 }
 $('file').innerHTML=icon('folder',15)+esc(b===demo?'Demo · Explore F7 · Party Mode F8':b.source+(b.glb?' · KiCad model':' · Estimated packages'))
 $('file').title=b.source
 viewer?.load(b,componentIndex(b,rec))
}
function choose(id,keep=false){
 current=byId(id)||catalog.boards[0]
 if(!current)return
 if(current!==demo)localStorage.setItem('pcb-arcade-board',current.id)
 if(!keep){
  $('scope').value='board';$('search').value='';$('filter').selectedIndex=0
  $('taskName').value='';$('perspective').value='home'
  $('scroll').scrollTop=$('checklist').scrollTop=0
  locate()
 }
 redraw()
}
function redraw(){
 if(!current)return
 renderTree();renderBoard();renderTasks();renderTable()
 for(const btn of all('[data-act=undo]'))btn.disabled=!history.length
 for(const btn of all('[data-act=redo]'))btn.disabled=!future.length
}

function columns(){
 if(tab==='log')return [['date','Date / time','20%'],['boardName','Board','22%'],['message','Event','58%']]
 const spec=tab==='order'||allScope()?['boardName','Board','17%']:['footprint','Footprint','17%']
 return [['ref','Reference','14%'],['value','Value','16%'],['pn','Part number','17%'],spec,['required','Qty','6%'],['stock','In stock','7%'],['ordered','Ordered','7%'],['need','Need','6%'],['status','Status','10%']]
}
function getRows(){
 const boards=allScope()?catalog.boards:[current]
 const parts=boards.flatMap(b=>inventory(b,record(b.id)))
 const buy=shopping(parts)
 const log=state.log.filter(a=>allScope()||a.id===current.id).map(a=>({...a,boardName:byId(a.id)?.name||a.id}))
 for(const b of boards)if(b.synced)log.push({time:b.synced,boardName:b.name,message:`KiCad import • ${b.parts.length} BOM lines, ${b.footprints.length} footprints`})
 log.sort((a,b)=>new Date(b.time)-new Date(a.time))
 const rows=tab==='bom'?parts:tab==='order'?buy:log.map(a=>({...a,date:fmt(a.time)}))
 const q=$('search').value.trim().toLowerCase()
 const matching=rows.filter(r=>{
  if(tab==='bom'&&$('filter').selectedIndex&&r.status!==$('filter').value)return false
  return !q||[r.message,r.boardName,r.ref,r.pn,r.value,r.description,r.footprint,r.note,r.date,r.status].some(v=>v?.toLowerCase().includes(q))
 })
 if(sort)matching.sort((a,b)=>direction*(sort==='date'?new Date(a.time)-new Date(b.time):String(a[sort]).localeCompare(String(b[sort]),'en',{numeric:true})))
 return {matching,parts,buy}
}
function partIcon(ref){
 return icon(({C:'cap',R:'resistor',J:'plug',B:'parts'})[ref[0]]||'chip',16)
}
function renderTable(){
 if(!current)return
 const {matching,parts,buy}=getRows()
 visible=matching
 $('items').classList.toggle('parts',tab!=='log')
 for(const b of all('[data-tab]')){
  b.classList.toggle('active',b.dataset.tab===tab)
  if(b.lastElementChild.tagName==='SPAN')b.lastElementChild.textContent='('+(b.dataset.tab==='bom'?parts:buy).length+')'
 }
 $('filter').hidden=tab!=='bom'
 $('search').placeholder=tab==='log'?'Find event…':'Find part…'
 $('partCount').textContent=tab==='log'?matching.length+' events':sum(parts,'required')+' parts  |  '+sum(parts,'need')+' to source'
 const cols=columns(),nums=['stock','ordered','required','need']
 $('items').tHead.innerHTML='<tr>'+cols.map(([key,label,w])=>`<th class="${nums.includes(key)?'num':''}" style="width:${w}"><button data-sort="${key}">${label}${sort===key?(direction>0?' ▲':' ▼'):''}</button></th>`).join('')+'</tr>'
 $('items').tBodies[0].innerHTML=visible.map((row,i)=>{
  const cells=cols.map(([key])=>{
   const val=esc(row[key]!==''?row[key]:'—')
   if(key==='status')return `<td><button class="edit" title="Edit stock and orders" aria-label="Edit ${esc(row.ref)}"><i class="dot ${row.status.toLowerCase().split(' ')[0]}"></i>${val}</button></td>`
   return `<td class="${nums.includes(key)?'num':key==='message'||key==='boardName'?'':'code'} ${key==='need'&&row.need?'need':''}" title="${val}">${key==='ref'?partIcon(row.ref):''}${val}</td>`
  }).join('')
  return `<tr ${row.key?'data-key="'+i+'"':''} class="${selectedKey&&row.key===selectedKey?'active':''}">${cells}</tr>`
 }).join('')
 $('empty').hidden=!!visible.length
 $('empty').textContent=$('search').value||$('filter').selectedIndex?'No matching entries.':tab==='order'?'No outstanding quantities.':'No entries for this board.'
}
$('items').onclick=e=>{
 const th=e.target.closest('[data-sort]')
 if(th){
  direction=sort===th.dataset.sort?-direction:1
  sort=th.dataset.sort
  return renderTable()
 }
 const tr=e.target.closest('[data-key]')
 if(!tr)return
 const row=visible[tr.dataset.key]
 if(row.board===current.id){locate(row);renderTable()}
 if(row.items?.length>1)editGroup(row)
 else editPart(row.items?.[0]||row)
}
function locate(row){
 selectedKey=row?.key
 $('located').hidden=!row
 $('located').classList.toggle('unfitted',!!row?.dnp)
 const found=viewer?.highlight(row?.refs)
 if(row)$('located').textContent=row.ref+(found?'':' · No 3D model')+'  ×'
}
$('located').onclick=()=>{locate();renderTable()}
function selectRef(ref){
 if(ref&&current.dnp?.includes(ref)){
  locate({ref:ref+' · DNP · Do not populate',refs:[ref],dnp:true})
  renderTable()
  return
 }
 const row=inventory(current,record(current.id)).find(p=>p.refs.includes(ref))
 locate(row)
 if(ref&&!row)feedback(ref+' • Outside BOM')
 if(row){setTab('bom');$('scope').value='board'}
 renderTable()
 const tr=$('scroll').querySelector('.active')
 if(tr){
  const scroller=$('scroll')
  scroller.scrollTop+=tr.getBoundingClientRect().top-scroller.getBoundingClientRect().top-38
 }
}
function setTab(name){
 if(['viewer','tasks'].includes(main.dataset.full))maximize(main.dataset.full)
 tab=name;sort='';direction=1
 $('filter').selectedIndex=0
 $('search').value=''
 $('scroll').scrollTop=0
 renderTable()
}
for(const b of all('[data-tab]'))b.onclick=()=>setTab(b.dataset.tab)
for(const id of ['scope','search','filter'])$(id).oninput=()=>{$('scroll').scrollTop=0;renderTable()}
function dialog(title,html,saveForm,remove){
 $('dialogTitle').textContent=title
 $('body').innerHTML=html
 $('actions').innerHTML=(remove?'<button type="button" class="remove">Remove</button>':'')+
  (saveForm?'<button type="submit">Save</button>':'')+`<button type="button" data-act="close">${saveForm?'Cancel':'Close'}</button>`
 $('editor').onsubmit=e=>{
  e.preventDefault()
  if(saveForm)saveForm(new FormData($('editor')))
  $('dialog').close()
 }
 if(remove)$('actions').querySelector('.remove').onclick=()=>{remove();$('dialog').close()}
 if(!$('dialog').open)$('dialog').showModal()
 $('body').querySelector('[autofocus]')?.focus()
}
function editGroup(row){
 dialog('Allocate stock by board',`<p><b>${esc(row.pn)}</b> · ${row.need} to order</p><p>Assign each physical part to one BOM line.</p>`+row.items.map(p=>
 `<p><button type="button" class="allocate">${esc(p.boardName)} · ${esc(p.ref)} — ${p.need} needed</button></p>`).join(''))
 all('.allocate').forEach((el,i)=>el.onclick=()=>editPart(row.items[i]))
}
function editPart(p){
 const b=p?byId(p.board):current
 const manual=!p||p.manual
 const orig=b.parts.find(v=>v.id===p?.id)
 const id=p?.id||crypto.randomUUID()
 const num=(key,label,v)=>`<label>${label}<input name="${key}" type="number" min="${key==='qty'?1:0}" max="9999999" value="${v||0}" ${key==='stock'&&p?'autofocus':''} required></label>`
 const ref=p?.ref||'Extra'
 dialog((p?'Part details':'Add part')+' — '+b.name,
 manual?`<label>Component<input name="value" maxlength="100" value="${esc(p?.value)}" autofocus required pattern=".*\\S.*"></label><div class="columns"><label>Reference<input name="ref" maxlength="50" value="${esc(ref)}" required></label>${num('qty','Per board',p?.qty||1)}</div>`+form():
 `<p><strong>${esc(ref)} · ${esc(p.value)}</strong></p><p>${esc(p.description||p.footprint)}</p>
 <p><code>${esc(p.footprint)}</code></p><p>${p.qty} per board × ${record(b.id).builds??1} board(s) = <b>${p.qty*(record(b.id).builds??1)} required</b></p>`+form(),
 f=>{
  const pn=f.get('pn').trim()
  const data={stock:+f.get('stock'),ordered:+f.get('ordered'),note:f.get('note').trim(),skip:f.has('skip')}
  if(pn!==orig?.pn)data.pn=pn
  change(b,(p?'Updated ':'Added ')+(f.get('ref')||ref)+' • '+(data.skip?'Skipped':data.stock+' in stock, '+data.ordered+' ordered'),r=>{
   r.parts??={}
   r.parts[id]=data
   if(manual){
    r.extra=(r.extra||[]).filter(t=>t.id!==id)
    r.extra.push({id,refs:[f.get('ref').trim()],value:f.get('value').trim(),pn,qty:+f.get('qty'),manual:true,footprint:'Manual entry',description:''})
   }
  })
 },p?.manual?()=>change(b,'Removed '+p.value,r=>{r.extra=r.extra.filter(v=>v.id!==id);delete r.parts[id]}):null)
 function form(){
  return `<label>Part number<input name="pn" maxlength="160" value="${esc(p?.pn)}" placeholder="Unspecified"></label>
  ${orig&&orig.pn!==p.pn?`<p>KiCad value <code>${esc(orig.pn||'—')}</code></p>`:''}
  ${p?.review?'<p class="message">Check the part number before ordering. Edits here apply only to the tracker.</p>':''}
  <div class="columns">${num('stock','In stock',p?.stock)}${num('ordered','On order',p?.ordered)}</div>
  <p>Count only parts allocated to this line. When a delivery arrives, reduce the order and increase stock.</p>
  <label>Notes<textarea name="note" maxlength="2000" placeholder="Supplier, order number, delivery date…">${esc(p?.note)}</textarea></label>
  <label class="check"><input type="checkbox" name="skip" ${p?.skip?'checked':''}>Exclude from purchase quantities</label>`
 }
}
function download(name,data,type){
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([data],{type}))
 link.download=name;link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),2000)
}
function exportCSV(){
 const fields=columns()
 if(tab!=='log'){
  if(!fields.some(c=>c[0]==='boardName'))fields.unshift(['boardName','Board'])
  fields.push(['description','Description'],['note','Notes'])
 }
 download((allScope()?'PCB-Arcade':current.name)+'-'+tab+'.csv',csv(visible,fields),'text/csv;charset=utf-8')
 feedback('Exported '+visible.length+' rows')
}
function models(){
 const b=current
 const msg=b===demo?'This demo includes a KiCad 3D export.':b.glb?
  'Using '+esc(b.glb.name)+' from your computer.'+(b.stale?' This model is older than the layout.':''):
  'Showing estimated component bodies. KiCad layouts reference external STEP files. To see the installed shapes, export on the computer with those libraries.'
 dialog('KiCad 3D models',`<p class="message">${msg}</p>
 ${b.missing?.length?'<p>Missing models for '+esc(b.missing.join(', '))+'</p>':''}
 <p><b>For a whole folder</b></p>
 <p>Use the local exporter with KiCad 10 and Python 3.10 or later. Open it, choose the same folder you linked here, then click Refresh when it finishes. It writes GLB files to a separate <code>PCB Arcade Models</code> folder. It leaves your designs untouched.</p>
 <p><a class="exporter" download="export_models.py" href="./export_models.py">Download local exporter</a> · <a target="_blank" rel="noopener" href="https://github.com/OzelHD/pcb-arcade/blob/main/export_models.py">Read source</a></p>
 <p><b>For one board</b></p>
 <p>In KiCad’s PCB Editor, export a binary glTF with pads and silkscreen, using the default origin. Save it next to the layout as <code>${esc(b.name)}.glb</code>. Select both files together or refresh the linked folder.</p>
 <p>Missing libraries can leave components out of KiCad’s export. Rerun the exporter after moving parts or changing packages.</p>`)
}
function sources(){
 dialog('KiCad folders',`<p><b>Link KiCad folder</b> opens all .kicad_pcb layouts in a folder and its subfolders. Your files stay on this computer. The tracker saves edits in this browser.</p>
 <p>For detailed models, use the local KiCad exporter or put a matching .glb next to each board. Layout-only imports estimate package shapes. Parts lists exclude DNP footprints.</p>
 <p><button type="button" data-act="models">3D models &amp; exporter</button></p>
 <p>${folder?'Read-only link · Checks every 30 seconds while idle.':reconnect?'Click Reconnect folder to allow access again.':current===demo?'Playing the built-in demo.':'Folder snapshot · Select your folder again to update it.'}</p>
 <p><button type="button" id="chooseDir">Link another folder</button> <button type="button" id="chooseFiles">Open board files</button>
 ${folder||reconnect||current!==demo?'<button type="button" id="disconnect">Unlink &amp; show demo</button>':''}</p>
 ${catalog.boards.map(b=>`<div class="item"><b>${esc(b.source)}</b><br>${b.parts.length} BOM lines · ${b.footprints.length} footprints · ${b===demo||b.glb?'KiCad 3D model':'Generated packages'}
 ${b.issues.map(m=>`<p class="message">${esc(m)}</p>`).join('')}</div>`).join('')}
 ${[catalog.error,...(catalog.errors||[])].filter(Boolean).map(s=>'<p class="message">'+esc(s)+'</p>').join('')}`)
 $('chooseDir').onclick=()=>{$('dialog').close();link(true)}
 $('chooseFiles').onclick=()=>{$('dialog').close();$('filePicker').click()}
 if($('disconnect'))$('disconnect').onclick=()=>{$('dialog').close();useDemo()}
}
function help(){
 dialog('EOS Hardware Tracker',`<p><b>PCB Arcade · Browser edition</b></p>
 <p>Choose a board and set its build quantity. Each project starts at one board. Set it to zero to leave it out of the shopping list.</p>
 <p>Choose Link KiCad folder to load your own boards, or File → Open board files for a single layout. For local files the parts list is derived from footprints. Check quantities against your schematic before purchasing.</p>
 <p>Drag the board to rotate, Shift-drag to pan, scroll to zoom and double-click to reset. Select a component to find its BOM line. Use the layers button to separate parts.</p>
 <p>Hover over a part for its reference, value, part number and DNP status. Pale blue parts are marked DNP (do not populate). Use the DNP button to hide or show them.</p>
 <p>Ray trace adds reflections and soft shadows when the board is still. Stop auto rotation to let the image refine. The meter counts samples per pixel. Turn Ray trace off to stay in preview mode.</p>
 <p><b>Explore</b> with F7. M toggles mouse lock. Esc releases it. If capture is blocked, drag to look. Walk with WASD. Shift runs and C sneaks. Hold Space for bunnyhops. Crouch just before landing to slide and carry speed into the next hop. R resets.</p>
 <p><b>T</b> turns the copper traces into surf ramps. Press W to launch. Use A/D and the mouse to strafe across banks, Shift to boost and Space to jump between traces. Ride straight through the translucent components. L returns to Walk.</p>
 <p>Walk or surf off the rim to follow gravity around to the other face. A low dive past the edge or dropping from flight with L also works. Press <b>O</b> for a backflip or <b>Shift+O</b> for a frontflip. In flight these perform vertical loops.</p>
 <p><b>F</b> starts flight. Move the mouse or arrows toward the desired heading. Up climbs. J switches to a manual flight stick with pull-back to climb. V holds your bank. E rolls right, Shift+E left. H turns home until you steer. Q/A adjust throttle, Z/X control rudder and Tab toggles boost. F toggles flaps, W/S adjust them. B toggles the brake, G the gear. Space fires.</p>
 <p>Click the rocket icon to arm the viewer. Press 1 for rockets, 2 for the ion beam or 3 for a plasma fan. Click to fire. Weapons are always available in Explorer and Party Mode (F8). With the mouse unlocked in Explorer, use Shift+click to shoot. N toggles shot sounds independently of music.</p>
 <p>Euro-Mir opens at 140 BPM. Other tracks start at 160 BPM. Click the tempo to switch. Space launches fireworks. Escape returns to the tracker.</p>
 <p>File → Load Euro-Mir recording plays your local audio in Party, Surf and Fly. It stays in this tab until you reload or choose Use Euro-Mir synth.</p>
 <p>Click a BOM row to record allocated stock, unreceived orders or notes. To Order combines shortfalls by part number. Review missing numbers and hardware before purchase.</p>
 <p>Export CSV saves the visible rows. Edits save in this browser and never change KiCad files. Changed references or part identities may need new allocations.</p>`)
}
function maximize(which){
 if(main.dataset.full===which)delete main.dataset.full
 else main.dataset.full=which
 for(const [cmd,mode]of [['maximize','viewer'],['tasks','tasks'],['table','table']]){
  const button=document.querySelector('button.tiny[data-act='+cmd+']')
  button.innerHTML=icon(main.dataset.full===mode?'restore':'max',13)
  button.title=main.dataset.full===mode?'Restore layout':'Expand '+mode
  button.setAttribute('aria-label',button.title)
 }
}
const actions={
 loadMir:()=>pickMirRecording(feedback),resetMir:()=>resetMirRecording(feedback),
 party:()=>{if(!$('partyButton').disabled)viewer?.control('party')},
 explore:()=>{if(!$('exploreButton').disabled)viewer?.control('explore')},
 rockets:()=>viewer?.control('rockets'),
 undo:()=>undo(),redo:()=>undo(true),help,sources,close:()=>$('dialog').close(),
 fullscreen:()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen().catch(()=>feedback('Full screen unavailable',true)),
 models,link:()=>link(),sync:()=>folder?install(folder):link(),files:()=>$('filePicker').click(),demo:()=>useDemo(),
 export:exportCSV,backup:()=>download('eos-tracker.json',JSON.stringify(state,null,2),'application/json'),
 newTask:()=>editTask(), newPart:()=>editPart(),maximize:()=>maximize('viewer'),tasks:()=>maximize('tasks'),table:()=>maximize('table'),
 bom:()=>setTab('bom'),order:()=>setTab('order'),log:()=>setTab('log'),
 review:()=>{setTab('bom');$('scope').value='all';$('filter').value='Review';renderTable()},
 home:()=>{viewer?.control('home');$('perspective').value='home'},spin:()=>viewer?.control('spin'),layers:()=>viewer?.control('layers'),
 find:()=>{if(['viewer','tasks'].includes(main.dataset.full))maximize(main.dataset.full);$('search').focus();$('search').select()},
 all:()=>{setTab('order');$('scope').value='all';renderTable();if(['viewer','tasks'].includes(main.dataset.full))maximize(main.dataset.full)},
}
const menus={
 File:[['Link KiCad folder','link'],['Open board files','files'],['Refresh folder','sync','F5'],['Unlink & show demo','demo'],null,['Load Euro-Mir recording…','loadMir'],['Use Euro-Mir synth','resetMir'],null,['Export visible CSV','export','Ctrl+E'],['Download backup','backup']],
 Edit:[['Undo','undo','Ctrl+Z'],['Redo','redo','Ctrl+Y'],null,['Find','find','Ctrl+F']],
 View:[['3D viewer','maximize'],['Build checklist','tasks'],['Expand table','table'],null,['Reset view','home'],['Auto rotate','spin'],['Explode assembly','layers'],['Rockets','rockets'],['PCB Explorer','explore','F7'],['Party Mode','party','F8'],['Full screen','fullscreen']],
 Project:[['New task','newTask'],['Add part','newPart'],null,['KiCad 3D models','models'],['KiCad sources','sources']],
 Tools:[['Bill of materials','bom'],['Combined shopping list','all'],['Review part numbers','review'],['Activity log','log']],
 Help:[['Using EOS Tracker','help','F1'],['Source details','sources']]
}
$('menubar').innerHTML=Object.keys(menus).map(m=>`<button data-menu="${m}"><u>${m[0]}</u>${m.slice(1)}</button>`).join('')
function hideMenu(){
 $('popup').hidden=true
 all('[data-menu]').forEach(btn=>btn.classList.remove('active'))
}
function showMenu(el){
 const open=el.classList.contains('active')
 hideMenu()
 if(open)return
 const menu=$('popup'),r=el.getBoundingClientRect()
 el.classList.add('active')
 menu.innerHTML=menus[el.dataset.menu].map(entry=>entry?`<button data-act="${entry[1]}" ${entry[1]==='undo'&&!history.length||entry[1]==='redo'&&!future.length?'disabled':''}>${entry[0]}<span>${entry[2]||''}</span></button>`:'<hr>').join('')
 menu.hidden=false;menu.style.top=(r.bottom+scrollY)+'px';menu.style.left=Math.min(r.left,innerWidth-menu.offsetWidth)+'px'
}
document.addEventListener('click',e=>{
 const menu=e.target.closest('[data-menu]')
 if(menu)return showMenu(menu)
 hideMenu()
 const act=e.target.closest('[data-act]')?.dataset.act
 if(act&&(current||['close','help','sources','sync','fullscreen','backup'].includes(act)))actions[act]?.()
})
document.addEventListener('keydown',e=>{
 if($('dialog').open)return
 if($('party').open||$('expedition').open)return
 if(e.key==='F7'&&!e.repeat){e.preventDefault();hideMenu();actions.explore();return}
 if(e.key==='F8'&&!e.repeat){e.preventDefault();hideMenu();actions.party();return}
 if(e.key==='Escape'){
  if(!$('popup').hidden)hideMenu()
  else if(main.dataset.full)maximize(main.dataset.full)
  else{locate();renderTable()}
  return
 }
 if(!current)return
 if(e.target.matches('input,select,textarea')&&!['F5','F1'].includes(e.key))return
 const action=({'F5':'sync','F1':'help'})[e.key]||((e.ctrlKey||e.metaKey)&&({f:'find',z:e.shiftKey?'redo':'undo',y:'redo',e:'export'})[e.key.toLowerCase()])
 if(action){e.preventDefault();actions[action]()}
})
$('perspective').onchange=e=>viewer?.control(e.target.value)
const split=$('splitter')
function sizeUpper(h){
 const extent=main.clientHeight-8
 main.style.setProperty('--upper',Math.min(extent-175,Math.max(280,h))/extent*100+'%')
}
split.onpointerdown=e=>split.setPointerCapture(e.pointerId)
split.onpointermove=e=>{if(split.hasPointerCapture(e.pointerId))sizeUpper(e.clientY-$('viewer').getBoundingClientRect().top)}
split.ondblclick=()=>main.style.removeProperty('--upper')
split.onkeydown=e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();sizeUpper($('viewer').clientHeight+(e.key==='ArrowDown'?15:-15))}}
function syncIndicator(message,error){
 const el=$('syncStatus')
 document.body.classList.toggle('busy',!!message)
 el.classList.toggle('warning',!!error||!!catalog.errors?.length||!!current?.issues.length)
 el.lastChild.textContent=error?'Check folder':message||(current===demo?'Demo board':folder?'Folder linked':'Local files')
 el.title=error||message||'View folder access and import details'
}
function clock(){$('time').textContent=new Date().toLocaleTimeString('en-GB')}
clock();setInterval(clock,1000)
async function start(){
 state=readState()
 const response=await fetch('./demo/board.json')
 if(!response.ok)throw Error('Unable to load the demo')
 demo=await response.json()
 await useDemo(false)
 try{
  reconnect=await directoryHandle()
  if(reconnect&&await reconnect.queryPermission({mode:'read'})==='granted'){
   await install(reconnect)
  }
 }catch{}
 updateButtons()
 setInterval(()=>{
  if(folder&&!busy&&!document.hidden&&!$('party').open&&!$('expedition').open&&!$('dialog').open&&!document.activeElement.matches('input,textarea'))install(folder,null,true)
 },30000)
 try{
  const {makeViewer}=await import('./viewer.js').catch(error=>{
   if(!(error instanceof TypeError)||!error.message.includes('fetch dynamically imported module'))throw error
   $('modelNote').textContent='Reconnecting to 3D viewer…'
   return import('./viewer.js?retry')
  })
  viewer=makeViewer($('viewer'),selectRef)
  if(current)viewer.load(current,componentIndex(current,record(current.id)))
 }catch(e){$('modelNote').textContent='3D unavailable • '+e.message;console.error(e)}
}
start().catch(e=>{feedback(e.message,true);$('modelNote').textContent=e.message})

