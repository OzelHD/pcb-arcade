// Only read layout fields that participate in the viewer or parts list.
// Enumerate one top-level node at a time so a zone fill isn't retained in RAM.
const many=(a,k)=>a.filter(e=>Array.isArray(e)&&e[0]===k)
const node=(a,k)=>a.find(e=>Array.isArray(e)&&e[0]===k)||[]
const get=(a,k,otherwise='')=>node(a,k)[1]??otherwise
const num=(s,fallback=0)=>Number.isFinite(+s)?+s:fallback
const coord=(a,k)=>node(a,k).slice(1,4).map(v=>num(v))
const rad=Math.PI/180
function *entries(raw){
  const allowed=new Set(['general','layers','generator_version','title_block','segment','arc','via','footprint','module',
    'gr_circle','gr_poly','gr_line','gr_rect','gr_arc','gr_text'])
  const stack=[]
  let skip=false,depth=0,root=false
  for(const match of raw.matchAll(/"(?:[^"\\]|\\.)*"|[()]|[^\s()"]+/g)){
    const s=match[0]
    if(s==='('){
      if(!root&&depth)throw Error('Expected a KiCad PCB layout')
      if(++depth>200)throw Error('Too many nested expressions')
      if(depth>1&&!skip)stack.push([])
    }else if(s===')'){
      if(--depth<0)throw Error('Unexpected closing parenthesis')
      if(depth===0)continue
      if(skip){if(depth===1){skip=false;stack.length=0}continue}
      const e=stack.pop()
      if(depth===1)yield e
      else stack.at(-1).push(e)
    }else if(depth===1){
      if(s!=='kicad_pcb'||root)throw Error('Expected a KiCad PCB layout')
      root=true
    }else if(!skip&&depth>1){
      const a=stack.at(-1)
      if(depth===2&&!a.length&&!allowed.has(s)){skip=true;continue}
      a.push(s[0]==='"'?s.slice(1,-1).replace(/\\(["\\nrt])/g,(_,v)=>({n:'\n',r:'\r',t:'\t'})[v]??v):s)
    }
  }
  if(!root||depth)throw Error('Incomplete KiCad PCB layout')
}
function arc(a,m,b){
  const x=m[0]-a[0],y=m[1]-a[1],u=b[0]-a[0],v=b[1]-a[1]
  const det=x*v-y*u
  if(Math.abs(det)<1e-10)return null
  const f=x*x+y*y,g=u*u+v*v
  const cx=(v*f-y*g)/(2*det),cy=(x*g-u*f)/(2*det)
  return [a[0]+cx,a[1]+cy,Math.hypot(cx,cy),Math.atan2(-cy,-cx),Math.atan2(v-cy,u-cx),det<0]
}
function rotate(x,z,r){
  return [x*Math.cos(r)+z*Math.sin(r),z*Math.cos(r)-x*Math.sin(r)]
}
function outline(e){
  const a=coord(e,'start'),b=coord(e,'end'),m=coord(e,'mid')
  const kind=e[0].slice(3)
  if(kind==='poly'){
    const path=many(node(e,'pts'),'xy').map(q=>[num(q[1]),num(q[2])])
    return path.length?[...path,path[0]]:[]
  }
  if(kind==='circle'){
    const c=coord(e,'center')
    if(c.length<2||b.length<2)return []
    const r=Math.hypot(c[0]-b[0],c[1]-b[1])
    return Array.from({length:65},(_,i)=>[c[0]+r*Math.cos(i*Math.PI/32),c[1]+r*Math.sin(i*Math.PI/32)])
  }
  if(a.length<2||b.length<2)return []
  if(kind==='rect')return [a,[b[0],a[1]],b,[a[0],b[1]],a]
  if(kind==='arc'&&m.length){
    const circle=arc(a,m,b)
    if(circle){
      const [cx,cy,r,from,to,negative]=circle
      let delta=to-from
      if(negative&&delta>0)delta-=Math.PI*2
      if(!negative&&delta<0)delta+=Math.PI*2
      const n=Math.ceil(Math.abs(delta)*12)+1
      return Array.from({length:n+1},(_,i)=>[cx+Math.cos(from+delta*i/n)*r,cy+Math.sin(from+delta*i/n)*r])
    }
  }
  return [a,b]
}
function rings(paths){
  const key=([x,y])=>Math.round(x*1000)+','+Math.round(y*1000)
  const links=new Map()
  for(const p of paths)for(const pt of [p[0],p.at(-1)]){
    if(!links.has(key(pt)))links.set(key(pt),[])
    links.get(key(pt)).push(p)
  }
  const used=new Set(),loops=[]
  for(const p of paths){
    if(used.has(p))continue
    used.add(p)
    const loop=p.slice()
    while(key(loop[0])!==key(loop.at(-1))){
      const k=key(loop.at(-1)),next=links.get(k)?.find(q=>!used.has(q))
      if(!next)break
      used.add(next)
      if(key(next[0])!==k)next.reverse()
      for(let i=1;i<next.length;i++)loop.push(next[i])
    }
    if(loop.length>=4&&key(loop[0])===key(loop.at(-1)))loops.push(loop.slice(0,-1))
  }
  return loops
}
export function parseBoard(raw){
  const b={rev:'',generator:'',layers:2,thickness:1.6,tracks:[],arcs:[],vias:[],footprints:[],packages:[],
    components:Object.create(null),modeled:[],dnp:[],silk:[],issues:[],pcb:true,parts:[],bom:'Layout',schematic:false}
  const edges=[],groups=new Map()
  function drawing(e,project=p=>p,ref=''){
    const layer=get(e,'layer')
    if(layer!=='Edge.Cuts'&&!/^[FB]\.SilkS$/.test(layer))return
    if(e[0].endsWith('_text')||e[0]==='property'){
      const effects=node(e,'effects')
      if(e.includes('hide')||get(e,'hide')==='yes'||effects.includes('hide'))return
      let text=e[0]==='gr_text'?e[1]:e[2]
      if(!text||typeof text!=='string'||e[1]==='value')return
      text=text.replace(/%R|\$\{REFERENCE\}/g,ref)
      const [x,z,a=0]=coord(e,'at')
      if(!Number.isFinite(x+z))return
      b.silk.push({back:layer[0]==='B',text,point:project([x,z]),angle:a*rad,size:num(get(node(effects,'font'),'size'),1)})
      return
    }
    const path=outline(e).map(project)
    if(path.length<2)return
    if(layer==='Edge.Cuts')edges.push(path)
    else b.silk.push({back:layer[0]==='B',path,width:num(get(node(e,'stroke'),'width',get(e,'width',.12)),.12),fill:get(e,'fill')==='yes'})
  }
  for(const e of entries(raw)){
    const k=e[0]
    if(k==='layers')b.layers=e.filter(x=>Array.isArray(x)&&/\.Cu$/.test(x[1])).length||2
    if(k==='general')b.thickness=Math.max(.1,num(get(e,'thickness',1.6),1.6))
    if(k==='generator_version')b.generator=e[1]
    if(k==='title_block')b.rev=get(e,'rev')
    if(k.startsWith('gr_'))drawing(e)
    if(k==='via'){
      const [x,z]=coord(e,'at')
      if(Number.isFinite(x+z))b.vias.push([x,z,Math.abs(num(get(e,'size',.6))),Math.abs(num(get(e,'drill',.3)))])
    }
    if(k==='segment'||k==='arc'){
      const layer=get(e,'layer')
      if(!['F.Cu','B.Cu'].includes(layer))continue
      const a=coord(e,'start'),m=coord(e,'mid'),c=coord(e,'end')
      if(a.length!==2||c.length!==2)continue
      const r=m.length===2?arc(a,m,c):null,side=+(layer==='B.Cu'),w=Math.abs(num(get(e,'width',.25)))
      if(r)b.arcs.push([side,w,...r])
      else b.tracks.push([side,...a,...c,w])
    }
    if(k!=='footprint'&&k!=='module')continue
    const props=Object.fromEntries(many(e,'property').filter(p=>typeof p[2]==='string').map(p=>[p[1],p[2]]))
    const texts=Object.fromEntries(many(e,'fp_text').map(p=>[p[1],p[2]]))
    const [x,z,deg=0]=coord(e,'at')
    if(!Number.isFinite(x+z))continue
    const back=+(get(e,'layer')==='B.Cu'),angle=deg*rad
    const project=([u,v])=>{const [dx,dz]=rotate(u,v,angle);return [x+dx,z+dz]}
    const footprint=String(e[1]).split(':').at(-1)
    const ref=String(props.Reference||texts.reference||'').trim()
    const value=String(props.Value||texts.value||footprint)
    const pn=props['Part No.']||props.MPN||props['Manufacturer Part Number']||props['Part Number']||''
    const attr=node(e,'attr'),dnp=attr.includes('dnp')||get(e,'dnp')==='yes'
    for(const q of e)if(Array.isArray(q)&&(q[0].startsWith('fp_')||q[0]==='property'))drawing(q,project,ref)
    const pads=[]
    for(const p of many(e,'pad')){
      const [u,v,degPad=0]=coord(p,'at'),[w,h]=coord(p,'size')
      if(!Number.isFinite(u+v+w+h)||w<=0||h<=0)continue
      const [px,pz]=project([u,v])
      const layers=node(p,'layers')
      pads.push({u,v,x:px,z:pz,w,h,angle:degPad*rad,shape:p[3],hole:Math.abs(num(get(p,'drill'))),
        plated:p[2]!=='np_thru_hole',both:layers.includes('*.Cu')||p[2]==='thru_hole',back:layers.includes('B.Cu')||back})
    }
    if(pads.length)b.packages.push({ref,x,z,angle,back,pads,footprint,value})
    if(!ref)continue
    if(many(e,'model').some(m=>get(m,'hide')!=='yes'&&!m.includes('hide')))b.modeled.push(ref)
    b.footprints.push([ref,x,z,back])
    b.components[ref]={value,pn}
    if(dnp)b.dnp.push(ref)
    if(dnp||attr.includes('exclude_from_bom')||get(e,'in_bom')==='no'||ref.startsWith('#'))continue
    const id=JSON.stringify([value,pn,footprint])
    if(!groups.has(id))groups.set(id,{id,refs:[],value,pn,footprint,description:props.Description||'',qty:0})
    const line=groups.get(id)
    line.refs.push(ref);line.qty++
  }
  b.parts=[...groups.values()]
  b.outlines=rings(edges)
  let x=Infinity,z=Infinity,u=-Infinity,v=-Infinity
  function include([a,c],margin=0){x=Math.min(x,a-margin);z=Math.min(z,c-margin);u=Math.max(u,a+margin);v=Math.max(v,c+margin)}
  for(const path of b.outlines.length?b.outlines:edges)for(const p of path)include(p)
  if(!b.outlines.length){
    if(!(u>x&&v>z)){
      for(const p of b.packages)for(const pad of p.pads)include([pad.x,pad.z],3)
      for(const [,a,c,d,e] of b.tracks){include([a,c],3);include([d,e],3)}
    }
    b.issues.push('No closed board outline. Showing a rectangular estimate.')
    b.outlines=[[[x,z],[u,z],[u,v],[x,v]]]
  }
  if(!(u>x&&v>z)||u-x>2000||v-z>2000)throw Error('No usable board outline or components')
  b.size=[+(u-x).toFixed(3),+(v-z).toFixed(3)]
  return b
}

