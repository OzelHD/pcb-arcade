import * as T from './three.module.js'
import {createTracer} from './raytrace.js'
import {createParty} from './party.js'
import {createRockets,weapons} from './rockets.js'
import {createExplorer} from './explore.js'
import {buildPackages,printSilk} from './packages.js'

const clamp = T.MathUtils.clamp
const rad = Math.PI/180
const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches

// Rebuild only contours missing from the KiCad export. Keep these on the
// silk plane as indexed faces, shared by the preview and the ray tracer.
function restoreLogo({points,back},substrate,ink){
  const outline=points.map(([x,z])=>new T.Vector2(x,z))
  const triangles=T.ShapeUtils.triangulateShape(outline,[])
  const height=back?substrate.min.y:substrate.max.y
  const positions=new Float32Array(3*outline.length)
  for(let i=0;i<outline.length;i++){
    positions[3*i]=outline[i].x/1000
    positions[3*i+1]=height
    positions[3*i+2]=outline[i].y/1000
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.BufferAttribute(positions,3))
  // The positive winding of the 2D contour faces -Y in the board's XZ plane.
  geo.setIndex((back?triangles:triangles.map(([a,b,c])=>[a,c,b])).flat())
  geo.computeVertexNormals()
  geo.computeBoundingBox()
  const mesh=new T.Mesh(geo,ink)
  mesh.userData.kind='silk'
  return mesh
}

// KiCad separates the printed ink, copper and component models for viewing
// from above. At eye level the display offsets look like open air. Work in
// the export's metres here, before centering and scaling the whole board.
function seatAssembly(root,substrate,parts){
  root.updateMatrixWorld(true)
  const center=(substrate.min.y+substrate.max.y)/2
  const copper=[]
  const vertex=new T.Vector3()
  root.traverse(mesh=>{
    const kind=mesh.userData.kind
    if(kind!=='silk'&&kind!=='pad')return
    const g=mesh.geometry,pos=g.attributes.position
    const local=mesh.matrixWorld.clone().invert()
    if(kind==='silk'){
      // Print on the mask itself. Raster depth bias keeps the ink visible
      // without raising the geometry above the floor.
      for(let i=0;i<pos.count;i++){
        vertex.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld)
        vertex.y=vertex.y>center?substrate.max.y:substrate.min.y
        vertex.applyMatrix4(local)
        pos.setXYZ(i,vertex.x,vertex.y,vertex.z)
      }
      g.computeBoundingBox()
      g.computeBoundingSphere()
      return
    }
    const indices=g.index.array
    const vertices=Array.from({length:pos.count},(_,i)=>
      new T.Vector3().fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld))
    for(let i=0;i<indices.length;i+=3){
      const a=vertices[indices[i]],b=vertices[indices[i+1]],c=vertices[indices[i+2]]
      if(Math.abs(a.y-b.y)>1e-9||Math.abs(b.y-c.y)>1e-9)continue
      if(a.y>substrate.max.y+1e-7||a.y<substrate.min.y-1e-7)copper.push(new T.Triangle(a,b,c))
    }
  })
  for(const p of parts){
    const {obj,box}=p
    if(box.isEmpty())continue
    const front=box.min.y>center,side=front?1:-1
    const face=front?substrate.max.y:substrate.min.y
    const bottom=front?box.min.y:box.max.y
    const standOff=side*(bottom-face)
    // Leave through-hole pins, deliberate spacers and raised models alone.
    if(standOff<=0||standOff>.0001)continue
    const footprint=box.clone()
    footprint.min.y=Math.min(face,bottom)
    footprint.max.y=Math.max(face,bottom)
    let thickness=0
    for(const tri of copper){
      const h=side*(tri.a.y-face)
      if(h>thickness&&h<=standOff&&footprint.intersectsTriangle(tri))thickness=h
    }
    if(!thickness)continue
    obj.position.y+=side*(thickness-standOff)
    p.base=obj.position.y
    obj.updateMatrixWorld(true)
    box.setFromObject(obj)
  }
}

// KiCad serializes every CAD face as a separate GLTF primitive. Batch by
// material within each placed part so refs stay selectable at interactive rates.
function readGLB(binary) {
  const header = new DataView(binary)
  if(header.getUint32(0,true)!==0x46546c67) throw Error('Invalid KiCad GLB')
  const length=header.getUint32(12,true)
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(binary,20,length)))
  const data=28+length
  const types={5121:Uint8Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array}
  function array(index){
    const a=doc.accessors[index], view=doc.bufferViews[a.bufferView]
    const offset=data+(a.byteOffset||0)+(view.byteOffset||0)
    return new types[a.componentType](binary,offset,a.count*(a.type==='VEC3'?3:1))
  }
  const mats=new Map(), templates=new Map()
  function material(index,kind){
    const key=index+kind
    if(!mats.has(key)){
      // STEP assemblies often contain unpainted mechanical surfaces.
      const p=doc.materials[index]?.pbrMetallicRoughness??{baseColorFactor:[.39,.43,.47],metallicFactor:.85}
      const color=new T.Color().fromArray(p.baseColorFactor||[1,1,1])
      const params={color, metalness: Math.min(.57,p.metallicFactor||0), roughness:.45, side:T.DoubleSide, envMapIntensity:.24}
      if(kind==='board') Object.assign(params,{color:0xffffff,roughness:.67,metalness:0})
      else if(kind==='pad') Object.assign(params,{color:0xffc341,metalness:.55,roughness:.21,envMapIntensity:1.1})
      else if(kind==='silk') Object.assign(params,{color:0xf9fff1,metalness:0,roughness:.9,
        polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2})
      else if(color.r>.38 && color.g>color.b*1.5 && color.r>color.g*1.25){
        Object.assign(params,{color:0xffbc34,metalness:.68,roughness:.24,envMapIntensity:1.2})
      } else if(color.r>.3&&Math.abs(color.g-color.r)<.12&&color.b>.3&&color.b<.9){
        Object.assign(params,{metalness:.69,roughness:.25,envMapIntensity:1.05})
      } else if(color.r<.08 && color.g<.08 && color.b<.08){
        color.multiplyScalar(.66)
        color.b+=.004
        params.metalness=.08
      }
      mats.set(key,new T.MeshStandardMaterial(params))
    }
    return mats.get(key)
  }
  function mesh(id){
    if(templates.has(id)) return templates.get(id).clone()
    const def=doc.meshes[id], group=new T.Group(), buckets=new Map()
    const kind=def.name?.endsWith('_PCB')?'board':def.name?.endsWith('_pad')?'pad':def.name?.endsWith('_silkscreen')?'silk':'part'
    for(const p of def.primitives){
      if(!buckets.has(p.material)) buckets.set(p.material,[])
      buckets.get(p.material).push(p)
    }
    for(const [index,faces] of buckets){
      let n=0,t=0
      for(const f of faces){
        n+=doc.accessors[f.attributes.POSITION].count
        t+=doc.accessors[f.indices].count
      }
      const pos=new Float32Array(n*3),norm=new Float32Array(n*3),idx=new Uint32Array(t)
      let v=0,k=0
      for(const f of faces){
        const coords=array(f.attributes.POSITION)
        pos.set(coords,v*3)
        if(f.attributes.NORMAL!==undefined) norm.set(array(f.attributes.NORMAL),v*3)
        for(const i of array(f.indices)) idx[k++]=v+i
        v+=coords.length/3
      }
      const geo=new T.BufferGeometry()
      geo.setAttribute('position',new T.BufferAttribute(pos,3))
      geo.setAttribute('normal',new T.BufferAttribute(norm,3))
      geo.setIndex(new T.BufferAttribute(idx,1))
      geo.computeBoundingBox()
      const obj=new T.Mesh(geo,material(index,kind))
      obj.userData.kind=kind
      group.add(obj)
    }
    templates.set(id,group)
    return group
  }
  function node(id){
    const n=doc.nodes[id]
    const obj=n.mesh===undefined ? new T.Group() : mesh(n.mesh)
    obj.name=n.name||''
    if(n.matrix) obj.applyMatrix4(new T.Matrix4().fromArray(n.matrix))
    if(n.translation) obj.position.fromArray(n.translation)
    if(n.rotation) obj.quaternion.fromArray(n.rotation)
    if(n.scale) obj.scale.fromArray(n.scale)
    for(const child of n.children||[]) obj.add(node(child))
    return obj
  }
  const ids=doc.nodes[doc.scenes[doc.scene||0].nodes[0]].children
  return ids.filter(id=>!/^DUMMY_PCB/i.test(doc.nodes[id].name)).map(node)
}

function unpack(objects,board,generated) {
  const root=new T.Group(), parts=[], substrate=new T.Box3(),fixed=[],fixedBounds=new T.Box3()
  const unpopulated=new Set(board.dnp)
  const ghostMaterials=new Map()
  for(const obj of objects){
    const dnp=unpopulated.has(obj.name)
    root.add(obj)
    obj.updateMatrixWorld(true)
    obj.traverse(m=>{
      if(m.userData.kind==='board') substrate.expandByObject(m)
      if(!m.isMesh)return
      m.userData.ref=obj.name
      if(dnp){
        // Instances share their source materials, including with fitted parts.
        if(!ghostMaterials.has(m.material)){
          const ghost=m.material.clone()
          const light=ghost.color.g>.22
          ghost.color.set(light?0xf2fbff:0x7ecbe9)
          ghost.emissive.set(light?0x586e79:0x245570)
          ghost.metalness=.08
          ghost.transparent=true
          ghost.opacity=light?.76:.6
          ghost.side=T.FrontSide
          ghostMaterials.set(m.material,ghost)
        }
        m.material=ghostMaterials.get(m.material)
      }
    })
    if(obj.name.startsWith('=>')){
      fixed.push(obj)
      fixedBounds.expandByObject(obj)
    }else{
      const box=new T.Box3().setFromObject(obj)
      parts.push({obj,base:obj.position.y,box,dnp})
    }
  }
  if(substrate.isEmpty()) throw Error('No board body in KiCad model')
  for(const logo of board.logos||[]){
    const silk=restoreLogo(logo,substrate,new T.MeshStandardMaterial({color:0xf9fff1,side:T.DoubleSide,
      polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2}))
    root.add(silk)
    fixed.push(silk)
    fixedBounds.expandByObject(silk)
  }
  if(!generated)seatAssembly(root,substrate,parts)
  fixedBounds.makeEmpty()
  for(const obj of fixed)fixedBounds.expandByObject(obj)
  // Paint only the permanent mask features. Shadows move with the parts.
  const center=substrate.getCenter(new T.Vector3())
  const extent=substrate.getSize(new T.Vector3())
  const w=extent.x*1000,h=extent.z*1000,x=substrate.min.x*1000,z=substrate.min.z*1000
  const canvas=document.createElement('canvas')
  canvas.width=1536
  canvas.height=1536*2
  const ctx=canvas.getContext('2d')
  for(let back=0;back<2;back++){
    ctx.setTransform(1536/w,0,0,1536/h,-x*1536/w,(back-z/h)*1536)
    ctx.save()
    ctx.beginPath()
    ctx.rect(x,z,w,h)
    ctx.clip()
    const grad=ctx.createLinearGradient(x,z,x+w,z+h)
    grad.addColorStop(0,'#117551')
    grad.addColorStop(.53,'#006944')
    grad.addColorStop(1,'#0c8351')
    ctx.fillStyle=grad
    ctx.fillRect(x-1,z-1,w+2,h+2)
    ctx.lineCap='round'
    for(const outline of [true,false]){
      ctx.strokeStyle=outline?'#003f2a':'#37a773'
      for(const [side,a,b,c,d,r] of board.tracks){
        if(side!==back) continue
        ctx.lineWidth=r+(outline?.24:0)
        ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(c,d);ctx.stroke()
      }
      for(const [side,width,cx,cy,radius,start,end,ccw] of board.arcs||[]){
        if(side!==back)continue
        ctx.lineWidth=width+(outline?.24:0)
        ctx.beginPath()
        ctx.arc(cx,cy,radius,start,end,ccw)
        ctx.stroke()
      }
    }
    for(const [a,b,d,hole] of board.vias){
      for(const [r,color] of [[d/2,'#bbaf61'],[hole/2,'#002d27']]){
        ctx.fillStyle=color;ctx.beginPath();ctx.arc(a,b,r,0,Math.PI*2);ctx.fill()
      }
    }
    if(generated)printSilk(ctx,board,back)
    ctx.restore()
  }
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=8
  root.traverse(m=>{
    if(m.userData.kind!=='board') return
    const a=m.geometry.attributes.position,uv=new Float32Array(2*a.count)
    for(let i=0;i<a.count;i++){
      uv[i*2]=(a.getX(i)-substrate.min.x)/extent.x
      uv[2*i+1]=1-((a.getZ(i)-substrate.min.z)/extent.z+(a.getY(i)<center.y?1:0))/2
    }
    m.geometry.setAttribute('uv',new T.BufferAttribute(uv,2))
    m.material.map=map
  })
  root.position.copy(center).multiplyScalar(-1000)
  root.scale.setScalar(1000)
  const pivot=new T.Group()
  pivot.add(root)
  const corners=[]
  function bounds(box,side){
    for(const x of [box.min.x,box.max.x]){
      for(const y of [box.min.y,box.max.y]){
        for(const z of [box.min.z,box.max.z]){
          corners.push([(x-center.x)*1000,(y-center.y)*1000,(z-center.z)*1000,side])
        }
      }
    }
  }
  bounds(substrate,0)
  for(const {box,base} of parts)if(!box.isEmpty())bounds(box,base>center.y?1:-1)
  return {pivot,root,parts,center,extent,corners,fixed,fixedBounds}
}

// Fit the assembly including the projecting connectors and exploded components.
// A turntable uses the swept radius to keep magnification constant as it turns.
function framing(corners,tilt,yaw,spin,spread){
  const sin=Math.sin(yaw*rad),cos=Math.cos(yaw*rad)
  const up=Math.cos(tilt*rad),depth=Math.sin(tilt*rad)
  let left=Infinity,right=-Infinity,top=-Infinity,bottom=Infinity
  for(const [x,y,z,side] of corners){
    const sx=spin?0:x*cos+z*sin
    const sy=up*(y+side*12*spread)+(spin?0:depth*(x*sin-z*cos))
    const r=spin?Math.hypot(x,z):0
    left=Math.min(left,sx-r);right=Math.max(right,sx+r)
    bottom=Math.min(bottom,sy-Math.abs(depth)*r);top=Math.max(top,sy+Math.abs(depth)*r)
  }
  return {width:right-left,height:top-bottom,x:(right+left)/2,y:(top+bottom)/2}
}

function dispose(tree){
  tree.traverse(m=>{
    if(m.isMesh){
      m.geometry.dispose()
      m.material.map?.dispose()
      m.material.dispose()
    }
  })
}

export function makeViewer(container,onSelect){
  const frame=container.querySelector('#viewport')
  const canvas=frame.querySelector('#pcb'), note=frame.querySelector('#modelNote'), info=frame.querySelector('#readout')
  const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'})
  const scene=new T.Scene(), cam=new T.OrthographicCamera(-1,1,1,-1,1,600)
  cam.position.z=300
  // Reflected strips of light bring out the threading and connector edges.
  const studio=document.createElement('canvas')
  studio.width=512;studio.height=256
  const lightbox=studio.getContext('2d')
  lightbox.fillStyle='#2b364c';lightbox.fillRect(0,0,512,256)
  lightbox.fillStyle='#667586';lightbox.fillRect(0,125,512,130)
  lightbox.fillStyle='#ffffff'
  for(const x of [22,91,258,389])lightbox.fillRect(x,38,42,101)
  lightbox.fillRect(0,157,512,18)
  const env=new T.CanvasTexture(studio)
  env.colorSpace=T.SRGBColorSpace
  env.mapping=T.EquirectangularReflectionMapping
  scene.environment=env
  scene.add(new T.HemisphereLight(0xe4f3ff,0xa4c7ee,1.47))
  for(const [x,y,z,color,intensity] of [[-4,7,5,0xfff6df,2.25],[6,3,1,0xc6ebff,1.7],[0,1,-4,0xfff6d7,2.3],[1,-5,1,0xdaeaff,.67]]){
    const light=new T.DirectionalLight(color,intensity)
    light.position.set(x,y,z);scene.add(light)
  }
  let model,board,request=0,zoom=1,yaw=-58,tilt=35,dy=0,dx=0,width=1,height=1
  let auto=false,float=motion,exploded=false,spread=0,entry=1,last=0,dirty=true,down,selected=[],lastFrame=0
  const ray=new T.Raycaster()
  const tip=frame.querySelector('#partTip'),marker=frame.querySelector('#targetBox')
  const [valueField,pnField,dnpField]=tip.querySelectorAll('dd')
  let properties=new Map(),pointer,inspected,probeDirty=false
  function hitAt(x,y){
    const r=canvas.getBoundingClientRect()
    ray.setFromCamera({x:2*(x-r.left)/r.width-1,y:1-2*(y-r.top)/r.height},cam)
    // Reject whole component packages before testing their CAD triangles.
    const local=ray.ray.clone().applyMatrix4(model.root.matrixWorld.clone().invert())
    const originY=local.origin.y,candidates=[]
    for(const {obj,box,base} of model.parts){
      if(!obj.visible)continue
      local.origin.y=originY-(obj.position.y-base)
      if(local.intersectsBox(box))candidates.push(obj)
    }
    if(!candidates.length)return
    const hit=ray.intersectObjects(candidates,true)[0]
    if(!hit)return
    // Only test the board, pads and silk when they could hide this part.
    local.origin.y=originY
    const entry=local.intersectBox(model.fixedBounds,new T.Vector3())
    if(entry&&local.origin.distanceTo(entry)*1000<=hit.distance){
      const blocker=ray.intersectObjects(model.fixed,true)[0]
      if(blocker&&blocker.distance<=hit.distance)return
    }
    let obj=hit.object
    while(obj.parent!==model.root)obj=obj.parent
    return model.parts.find(p=>p.obj===obj)
  }
  function hideProbe(clearPosition=true){
    if(clearPosition)pointer=null
    inspected=null
    marker.hidden=tip.hidden=true
    canvas.classList.remove('inspecting')
  }
  function probe(){
    probeDirty=false
    if(!pointer||down||!model)return
    const {x,y}=pointer
    const part=hitAt(x,y)
    if(!part){if(inspected)hideProbe(false);return}
    if(inspected!==part){
      inspected=part
      const ref=part.obj.name,info=properties.get(ref)
      tip.querySelector('strong').textContent=ref
      valueField.textContent=info?.value||'Not specified'
      pnField.textContent=info?.pn||'Not specified'
      dnpField.textContent=part.dnp?'Yes · Do not populate':'No'
      tip.classList.toggle('unfitted',part.dnp)
      marker.hidden=tip.hidden=false
      canvas.classList.add('inspecting')
    }
    // Project just the physical model under the cursor, including its exploded offset.
    const m=new T.Matrix4().multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse).multiply(model.root.matrixWorld)
    const box=part.box.clone().translate(new T.Vector3(0,part.obj.position.y-part.base,0)).applyMatrix4(m)
    const x0=(box.min.x+1)*width/2-4,y0=(1-box.max.y)*height/2-4
    const w=(box.max.x-box.min.x)*width/2+8,h=(box.max.y-box.min.y)*height/2+8
    marker.style.transform='translate('+Math.round(x0)+'px,'+Math.round(y0)+'px)'
    marker.style.width=Math.round(w)+'px'
    marker.style.height=Math.round(h)+'px'
    const bounds=frame.getBoundingClientRect(),tw=tip.offsetWidth,th=tip.offsetHeight
    const px=x-bounds.left,py=y-bounds.top
    const tx=px+tw+23<width?px+15:px-tw-15
    const ty=py+th+23<height?py+15:py-th-15
    tip.style.transform='translate('+Math.round(clamp(tx,6,width-tw-6))+'px,'+Math.round(clamp(ty,6,height-th-6))+'px)'
  }
  canvas.onpointerleave=()=>hideProbe()
  window.addEventListener('blur',()=>hideProbe())
  const gizmo=frame.querySelector('#axis').getContext('2d')
  const buttons=[...container.querySelectorAll('[data-view]')]
  const dnpButton=container.querySelector('#dnp')
  let showDnp=true
  const traceButton=container.querySelector('#tracing')
  let tracing=localStorage.getItem('eos-raytrace')!=='off',lastMove=0,highlighted=[]
  const tracer=createTracer(renderer,container.querySelector('#traceStatus'),error=>{
    console.warn('Ray tracing unavailable',error)
    tracing=false
    traceButton.disabled=true
    traceButton.title='Ray tracing unavailable · '+error.message
    pressed()
    dirty=true
  })
  const axes=[[1,0,0,'#ff7169','X'],[0,0,1,'#65ed89','Y'],[0,1,0,'#55b7ff','Z']]
  function axis(rotation){
    const g=gizmo
    g.clearRect(0,0,160,160)
    g.lineWidth=3;g.font='bold 22px Consolas';g.textAlign='center';g.textBaseline='middle'
    for(const [x,y,z,c,s] of axes){
      const p=new T.Vector3(x,y,z).applyEuler(rotation)
      g.fillStyle=g.strokeStyle=c
      g.beginPath();g.moveTo(80,80);g.lineTo(80+p.x*50,80-p.y*50);g.stroke()
      g.fillText(s,80+p.x*66,80-p.y*66)
    }
    g.fillStyle='white';g.fillRect(77,77,6,6)
  }
  function resize(){
    hideProbe()
    width=frame.clientWidth;height=frame.clientHeight
    if(width<1||height<1) return
    // Ray tracing supersamples over time. Keep a 1:1 image on standard displays.
    renderer.setPixelRatio(Math.min(2,Math.max(devicePixelRatio,tracing?1:1.35)))
    renderer.setSize(width,height,false)
    dirty=true
  }
  const rockets=createRockets(T,scene,renderer,frame.querySelector('#rocketStatus'))
  const explorer=createExplorer(frame,scene,renderer,rockets,resize,motion)
  const launchButton=buttons.find(b=>b.dataset.view==='rockets')
  const exploreButton=document.getElementById('exploreButton')
  let armed=false
  function arm(on){
    armed=on
    launchButton.setAttribute('aria-pressed',String(on))
    frame.classList.toggle('armed',on)
    rockets.clear(on)
    dirty=true
  }
  function fire(x,y){
    const r=canvas.getBoundingClientRect()
    dirty=true
    return rockets.fire(cam,model,2*(x-r.left)/r.width-1,1-2*(y-r.top)/r.height)
  }
  const party=createParty(frame,scene,motion,resize,fire,()=>rockets.clear())
  const weaponMenus=[...document.querySelectorAll('[data-weapon]')]
  const soundButton=frame.querySelector('#shotSound')
  function toggleSound(){
    const on=rockets.sound.toggle()
    soundButton.setAttribute('aria-pressed',String(on))
    soundButton.textContent=on?'SFX on':'SFX off'
    canvas.focus({preventScroll:true})
  }
  soundButton.onclick=toggleSound
  function switchWeapon(index){
    rockets.select(index)
    for(const menu of weaponMenus)menu.selectedIndex=index
    launchButton.title=weapons[index]+' · Click the PCB to fire · 1–3 switch weapons'
    dirty=true
  }
  for(const menu of weaponMenus){
    weapons.forEach((label,i)=>menu.add(new Option((i+1)+' '+label,String(i))))
    menu.onchange=()=>{
      switchWeapon(menu.selectedIndex)
      canvas.focus({preventScroll:true})
    }
  }
  window.addEventListener('keydown',e=>{
    if(!armed&&!party.active&&!explorer.active)return
    if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.altKey||e.repeat||
      e.target.matches('input,textarea,select,[contenteditable]'))return
    if(armed&&document.querySelector('dialog[open]'))return
    if(e.code==='KeyN'){e.preventDefault();toggleSound();return}
    if(/^(Digit|Numpad)[123]$/.test(e.code)){
      e.preventDefault()
      switchWeapon(Number(e.code.at(-1))-1)
    }
  })
  const partyButton=document.getElementById('partyButton')
  new ResizeObserver(resize).observe(frame)
  function draw(angle,turn,lift,magnification,x,y,spin,intro=0,drift=0,slot){
    const {pivot,corners,parts,center}=model
    pivot.rotation.set((angle+intro*12)*rad,(turn+drift-intro*27)*rad,0,'XYZ')
    for(const p of parts){
      p.obj.position.y=p.base+(p.base>center.y?1:-1)*.012*lift
    }
    const box=framing(corners,angle,turn,spin,lift)
    const fit=Math.min((slot?.width??width)*.89/box.width,(slot?.height??height)*.92/box.height)
    const scale=fit*magnification*(1-.23*intro)
    cam.left=-width/(2*scale);cam.right=-cam.left;cam.top=height/(2*scale);cam.bottom=-cam.top
    pivot.position.set(x/scale-box.x,y/scale-box.y,0)
    cam.updateProjectionMatrix()
    if(rockets.busy){
      pivot.updateMatrixWorld(true)
      rockets.step(lastFrame,model)
    }
    renderer.render(scene,cam)
  }
  function render(ms){
    requestAnimationFrame(render)
    const dt=Math.min((ms-last)/1000,explorer.active?.12:.05);last=ms
    if(!model||!width||!height||document.hidden)return
    if(explorer.active){
      if(dirty||explorer.moving){
        explorer.render(dt,ms,width,height)
        dirty=false
      }
      return
    }
    if(party.active){
      if(!dirty&&!rockets.busy&&(!party.moving||ms-lastFrame<30))return
      lastFrame=ms;dirty=false
      const pose=party.tick(width,height)
      draw(pose.tilt,pose.yaw,pose.lift,pose.zoom,pose.slot?.boardX??0,pose.offset,false,0,0,pose.slot)
      return
    }
    if(probeDirty)probe()
    if(float&&!dirty&&!entry&&ms-lastFrame<32&&Math.abs((exploded?1:0)-spread)<.001)return
    lastFrame=ms
    const delta=(exploded?1:0)-spread
    if(!(dirty||auto||float||delta||entry>0||rockets.busy)){
      if(tracing&&!down&&ms-lastMove>180)tracer.step(model,cam,exploded,showDnp,highlighted,ms)
      return
    }
    dirty=false
    lastMove=ms
    tracer.reset(tracing)
    spread+=delta*(motion&&Math.abs(delta)>.001?Math.min(1,dt*8):1)
    entry=Math.max(0,entry-dt*1.65)
    if(auto) yaw=(yaw+dt*16)%360
    const drift=float?Math.sin(ms*.00055)*4:0
    draw(tilt,yaw,spread,zoom,dx,dy,auto,entry**3,drift)
    if(pointer)probeDirty=true
    axis(model.pivot.rotation)
    info.textContent=Math.round(zoom*100)+' %'
  }
  requestAnimationFrame(render)
  function pressed(){
    traceButton.setAttribute('aria-pressed',String(tracing))
    buttons.forEach(b=>{
      const op=b.dataset.view
      if(['spin','layers','grid'].includes(op)) b.setAttribute('aria-pressed',
        op==='spin'?auto:op==='layers'?exploded:!frame.classList.contains('no-grid'))
    })
  }
  function stop(){
    if(float) yaw+=Math.sin(performance.now()*.00055)*4
    auto=false;float=false;pressed()
  }
  function control(op){
    hideProbe()
    if(op==='rockets'){
      if(model)arm(!armed)
      return
    }
    if(op==='explore'||op==='party'){
      if(!model||down)return
      arm(false)
      tracer.reset(false)
      if(op==='explore')explorer.start(board,model,properties)
      else{
        rockets.clear(true)
        party.start(board,model)
      }
      return
    }
    if(op==='trace'){
      tracing=!tracing
      localStorage.setItem('eos-raytrace',tracing?'on':'off')
      if(tracing)stop()
      else tracer.release()
      resize()
    }
    if(op==='dnp'){
      showDnp=!showDnp
      dnpButton.setAttribute('aria-pressed',String(showDnp))
      for(const p of model?.parts||[])if(p.dnp)p.obj.visible=showDnp
      if(!showDnp && container.querySelector('#located').classList.contains('unfitted'))onSelect(null)
    }
    if(['home','top','bottom'].includes(op)) container.querySelector('#perspective').value=op
    if(op==='home'){yaw=board?.size[0]>board?.size[1]?-28:-58;tilt=35;dx=dy=0;zoom=1;exploded=auto=false;float=motion&&!tracing}
    if(op==='top'||op==='bottom'){stop();tilt=op==='top'?90:-90;yaw=0;dx=dy=0;zoom=1}
    if(op==='zoomIn'||op==='zoomOut') zoom=clamp(zoom*(op==='zoomIn'?1.23:1/1.23),.35,6)
    if(op==='spin'){auto=!auto;float=false}
    if(op==='layers') exploded=!exploded
    if(op==='grid') frame.classList.toggle('no-grid')
    pressed();dirty=true
  }
  for(const b of buttons) b.onclick=()=>control(b.dataset.view)
  canvas.onwheel=e=>{e.preventDefault();if(party.active||explorer.active)return;zoom=clamp(zoom*Math.exp(-.001*e.deltaY),.35,6);dirty=true}
  canvas.oncontextmenu=e=>e.preventDefault()
  canvas.onpointerdown=e=>{
    if(party.active||explorer.active)return
    hideProbe()
    canvas.setPointerCapture(e.pointerId)
    if(!armed)stop()
    down={x:e.clientX,y:e.clientY,yaw,tilt,dx,dy,pan:e.button!==0||e.shiftKey}
  }
  canvas.onpointermove=e=>{
    if(party.active||explorer.active)return
    if(!down){
      if(!armed&&e.pointerType!=='touch'){
        pointer={x:e.clientX,y:e.clientY}
        probeDirty=true
      }
      return
    }
    const x=e.clientX-down.x,y=e.clientY-down.y
    if(armed&&Math.hypot(x,y)<5)return
    if(armed&&(auto||float))stop()
    if(down.pan){dx=down.dx+x;dy=down.dy-y}
    else {yaw=down.yaw+x*.4;tilt=clamp(down.tilt+y*.38,-155,155)}
    dirty=true
  }
  canvas.onpointercancel=()=>{down=null;hideProbe()}
  canvas.onpointerup=e=>{
    if(model&&down&&!down.pan&&Math.hypot(e.clientX-down.x,e.clientY-down.y)<5){
      if(armed)fire(e.clientX,e.clientY)
      else onSelect(hitAt(e.clientX,e.clientY)?.obj.name||null)
    }
    down=null
  }
  canvas.ondblclick=()=>{if(!armed&&!party.active&&!explorer.active)control('home')}
  canvas.onkeydown=e=>{
    if(party.active||explorer.active)return
    if(['ArrowUp','ArrowDown','ArrowRight','ArrowLeft'].includes(e.key)){
      e.preventDefault();stop()
      if(e.key==='ArrowUp'||e.key==='ArrowDown') tilt+=e.key==='ArrowUp'?-8:8
      else yaw+=e.key==='ArrowRight'?8:-8
      dirty=true
    }
    if(e.key==='Home')control('home')
    if(e.key==='+'||e.key==='-')control(e.key==='+'?'zoomIn':'zoomOut')
  }
  function highlight(refs=[]){
    highlighted=refs
    for(const [mesh,original] of selected){
      mesh.material.dispose()
      mesh.material=original
    }
    selected=[]
    if(!model)return
    for(const p of model.parts){
      if(!refs.includes(p.obj.name))continue
      p.obj.traverse(m=>{
        if(!m.isMesh)return
        selected.push([m,m.material])
        m.material=m.material.clone()
        m.material.emissive.set(p.dnp?0x39dfff:0xff7d00)
        m.material.emissiveIntensity=.83
      })
    }
    dirty=true
    return selected.length
  }
  async function load(b,index){
    properties=index
    if(inspected){hideProbe(false);probeDirty=true}
    if(board?.model===b.model&&board?.id===b.id)return
    party.stop()
    explorer.stop()
    arm(false)
    exploreButton.disabled=launchButton.disabled=partyButton.disabled=true
    hideProbe()
    board=b
    const refs=b.dnp||[]
    dnpButton.hidden=!refs.length
    dnpButton.title='Do not populate • '+refs.join(', ')+' • Toggle visibility'
    dnpButton.querySelector('span').textContent='DNP ('+refs.length+')'
    const token=++request
    highlight()
    tracer.release()
    if(model){scene.remove(model.pivot);dispose(model.pivot);model=null;renderer.clear()}
    note.hidden=false;note.textContent='Loading '+b.name+'…'
    if(!b.model){note.textContent='3D model unavailable';return}
    try{
      if(b.model==='demo'){
        const res=await fetch('./demo/eos-Taks-PCB.glb')
        if(!res.ok)throw Error('Demo model unavailable')
        const binary=await res.arrayBuffer()
        if(token!==request)return
        model=unpack(readGLB(binary),b,false)
      }else{
        let assembly
        if(b.glb){
          try{
            const binary=await b.glb.arrayBuffer()
            if(token!==request)return
            assembly=unpack(readGLB(binary),b,false)
            const present=new Set(assembly.parts.map(p=>p.obj.name))
            b.missing=b.modeled.filter(ref=>!present.has(ref))
            if(b.missing.length){
              const message='Missing from the KiCad 3D export: '+b.missing.join(', ')
              if(!b.issues.includes(message))b.issues.push(message)
              const badge=frame.querySelector('.geometry')
              if(badge){
                badge.textContent='KiCad 3D · '+b.missing.length+' missing'
                badge.classList.add('estimated')
                badge.title=message
              }
            }
          }catch{
            b.issues.push('Could not read the companion GLB. Showing generated packages.')
            b.glb=null
            const badge=frame.querySelector('.geometry')
            if(badge){
              badge.classList.add('estimated')
              badge.textContent='Estimated 3D · Improve'
            }
            document.getElementById('file').textContent=b.source+' · Could not read GLB'
          }
        }
        model=assembly||unpack(buildPackages(b),b,true)
        frame.querySelector('#viewLabel b').title=b.glb?'KiCad GLB':'Layout with estimated component bodies'
      }
      for(const p of model.parts)if(p.dnp)p.obj.visible=showDnp
      scene.add(model.pivot)
      exploreButton.disabled=launchButton.disabled=partyButton.disabled=false
      control('home')
      entry=motion?1:0
      note.hidden=true
      resize()
      if(location.hash==='#explore'){
        history.replaceState(null,'',location.pathname)
        explorer.start(board,model,properties,true)
      }
    }catch(error){
      note.textContent=error.message
      console.error(error)
    }
  }
  return {load,highlight,control}
}

