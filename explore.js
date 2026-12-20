import * as T from './three.module.js'
import {surfaceMap,pilot,eye,tracePark} from './motion.js'
import {solids} from './rockets.js'
import {pointerCapture} from './capture.js'
import {createRideAudio} from './synth.js'

const el=id=>document.getElementById(id)
const readable=(ref,meta)=>[ref,meta?.value,meta?.pn,meta?.dnp?'DNP':''].filter(Boolean).join(' · ')
const controls=['KeyW','KeyA','KeyS','KeyD','ArrowLeft','ArrowRight','ArrowUp','ArrowDown',
  'ShiftLeft','ShiftRight','Space','KeyF','KeyR','KeyC','KeyL','KeyM','KeyT','KeyO','KeyU','KeyI','F7']
const flightKeys=['KeyQ','KeyZ','KeyX','KeyB','KeyG','KeyH','KeyE','KeyV','KeyJ','Tab']

function attitude(canvas,camera,p,w,h,stick){
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
  const g=canvas.getContext('2d'),f=h*.5/Math.tan(camera.fov*Math.PI/360)
  g.clearRect(0,0,w,h)
  g.save()
  g.translate(w/2,h/2)
  g.rotate(camera.rotation.z+(Math.cos(camera.rotation.x)<0?Math.PI:0))
  g.strokeStyle=g.fillStyle='#97ffb2'
  g.lineWidth=1.45;g.font='12px Consolas, monospace'
  g.shadowColor='#00180c';g.shadowBlur=3
  const pitch=Math.asin(Math.sin(camera.rotation.x))
  for(let a=-80;a<=80;a+=10){
    const delta=pitch-a*Math.PI/180
    if(Math.abs(delta)>.46)continue
    const y=f*Math.tan(delta),l=Math.min(w*.27,a===0?144:93)
    g.globalAlpha=a===0?.96:.65
    g.setLineDash(a<0?[5,4]:[])
    g.beginPath()
    for(const side of [-1,1]){
      g.moveTo(side*35,y);g.lineTo(side*l,y)
      g.lineTo(side*l,y+(a<0?-5:5))
    }
    g.stroke()
    g.fillText(String(a),l+6,y+4)
  }
  g.globalAlpha=1;g.setLineDash([])
  const path=p.loop?Math.asin(Math.sin(p.pitch+p.loopAngle)):Math.atan2(p.vy,Math.max(.01,p.speed*Math.cos(p.pitch)))
  const y=T.MathUtils.clamp(f*Math.tan(T.MathUtils.clamp(pitch-path,-1,1)),-.35*h,.35*h)
  g.beginPath();g.arc(0,y,6,0,Math.PI*2)
  g.moveTo(-16,y);g.lineTo(-6,y);g.moveTo(6,y);g.lineTo(16,y)
  g.moveTo(0,y-6);g.lineTo(0,y-12);g.stroke()
  g.restore()
  if(p.aim&&!p.returning&&!p.loop){
    // Project the requested direction into the banked cockpit view.
    const c=Math.cos(p.aimPitch)
    const aim=new T.Vector3(c*Math.sin(p.aimYaw),Math.sin(p.aimPitch),-c*Math.cos(p.aimYaw))
    aim.applyQuaternion(camera.quaternion.clone().invert())
    const x=f*aim.x/Math.max(.01,-aim.z),y=-f*aim.y/Math.max(.01,-aim.z)
    const scale=Math.max(1,Math.abs(x)/(w*.44),Math.abs(y)/(h*.44))
    const u=w/2+x/scale,v=h/2+y/scale
    g.strokeStyle='#ffdf72';g.lineWidth=1.6
    if(Math.hypot(x,y)>19){
      g.setLineDash([2,5])
      g.beginPath();g.moveTo(w/2,h/2);g.lineTo(u,v);g.stroke()
      g.setLineDash([])
    }
    g.beginPath();g.arc(u,v,12,0,Math.PI*2);g.stroke()
  }else if(stick?.travel>4){
    g.strokeStyle='#ffdf72';g.lineWidth=2
    g.beginPath();g.moveTo(stick.x0,stick.y0);g.lineTo(stick.x,stick.y);g.stroke()
    g.beginPath();g.arc(stick.x,stick.y,5,0,Math.PI*2);g.stroke()
  }
}

// A distant horizon provides a level reference when banking. The sky stays
// centred on the observer while the board moves in perspective.
function daylight(){
  return new T.Mesh(new T.SphereGeometry(220,48,24),new T.ShaderMaterial({
    depthWrite:false,side:T.BackSide,
    vertexShader:'varying vec3 dir; void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:[
      'varying vec3 dir;',
      'void main(){',
      'vec3 d=normalize(dir);float h=d.y;float a=atan(d.x,d.z);',
      'vec3 col=mix(vec3(.94,.97,1.),vec3(.14,.51,.83),pow(clamp(h*1.45,0.,1.),.52));',
      'float light=max(0.,dot(d,normalize(vec3(-.7,.42,.4))));',
      'col+=vec3(.42,.32,.16)*pow(light,14.)+pow(light,640.);',
      'float ridge=.028+.024*sin(a*7.)+.018*sin(a*15.)+.007*sin(a*54.)+.003*sin(a*121.);',
      'col=mix(vec3(.57,.73,.85),col,smoothstep(ridge-.001,ridge+.001,h));',
      'float nearRidge=.012*sin(a*12.)+.008*cos(a*31.)+.002*sin(a*105.);',
      'col=mix(mix(vec3(.10,.33,.51),vec3(.44,.63,.77),exp(min(0.,h*6.))),col,smoothstep(nearRidge-.001,nearRidge+.001,h));',
      'gl_FragColor=vec4(col,1.);}'
    ].join('\n')
  }))
}

function terrain(model,back){
  const {pivot,parts,extent}=model
  pivot.rotation.set(back?Math.PI:0,0,0)
  pivot.position.set(0,0,0)
  for(const part of parts)part.obj.position.y=part.base
  pivot.updateMatrixWorld(true)
  const map=surfaceMap(extent.x*1000,extent.z*1000,extent.y*500)
  const meshes=solids(model)
  for(const m of meshes){
    if(m.userData.kind==='silk')continue
    const g=m.geometry
    map.add(g.attributes.position.array,g.index.array,m.matrixWorld,m.userData.kind==='board')
  }
  const targets=new Map()
  for(const {obj,box} of parts){
    if(!obj.visible||box.isEmpty())continue
    const b=box.clone().applyMatrix4(model.root.matrixWorld)
    if(b.max.y<=map.base+.1)continue
    const center=b.getCenter(new T.Vector3())
    center.radius=Math.hypot(b.max.x-center.x,b.max.z-center.z)
    targets.set(obj.name,center)
  }
  return {map,meshes,targets}
}

// Make the component skyline translucent, fading it away near the rider.
// Share a single material and restore the exact originals on every exit.
function holograms(meshes){
  const parts=meshes.filter(m=>m.userData.kind==='part').map(m=>[m,m.material,m.castShadow])
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`varying vec3 pos, norm;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        pos=p.xyz;norm=normalMatrix*normal;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`varying vec3 pos, norm;
      void main(){
        float rim=pow(1.-abs(dot(normalize(norm),normalize(pos))),2.);
        float fade=smoothstep(.55,5.,length(pos));
        float scan=.5+.5*cos(gl_FragCoord.y*1.6);
        gl_FragColor=vec4(mix(vec3(.09,.32,.55),vec3(.24,1.,1.),rim),
                         fade*(.095+.04*scan+.22*rim));
      }`
  })
  return {
    toggle(on){
      for(const [mesh,original,shadow] of parts){
        mesh.material=on?material:original
        mesh.castShadow=on?false:shadow
        if(on)mesh.userData.surfGhost=true
        else delete mesh.userData.surfGhost
      }
    },
    dispose(){this.toggle(false);material.dispose()}
  }
}

function surfMesh(park){
  const positions=[],uv=[]
  for(const {x,z,dx,dz,w,h,len} of park.segments){
    function vertex([u,v,y]){
      positions.push(x+dx*u-dz*v,park.base+h*y+.001,z+dz*u+dx*v)
      uv.push(u,y)
    }
    const a=[0,0,1],b=[len,0,1]
    for(const sign of [-1,1]){
      const c=[0,w*sign,0],d=[len,w*sign,0]
      for(const v of [a,b,c,c,b,d,a,c,[-w,0,0],b,d,[len+w,0,0]])vertex(v)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  const material=new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:{time:{value:0}},
    vertexShader:`varying vec2 route;
      void main(){route=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 route;
      uniform float time;
      void main(){
        float u=route.x, v=route.y;
        vec3 light=vec3(.15,.98,1.);
        vec3 col=mix(vec3(.025,.105,.245),vec3(.02,.54,.64),v*v);
        float bars=abs(fract(u*4.)-.5);
        float aa=min(.4,fwidth(u)*4.);
        col+=light*.22*(1.-smoothstep(.012,.035+aa,bars))*(1.-aa*2.);
        float wave=pow(.5+.5*cos(9.*u-3.5*time-4.*v),9.);
        col+=light*(.22*wave+pow(1.-v,12.)+.65*pow(v,14.));
        col=mix(col,vec3(1.,.86,.34),smoothstep(.93,.965,v));
        gl_FragColor=vec4(col,1.);
      }`
  })
  const mesh=new T.Mesh(geo,material)
  mesh.visible=false
  return mesh
}

function chart(map,park){
  const canvas=el('map'),ctx=canvas.getContext('2d'),scale=Math.min(280/map.width,220/map.depth)
  const bg=document.createElement('canvas')
  bg.width=canvas.width;bg.height=canvas.height
  const g=bg.getContext('2d')
  const img=g.createImageData(bg.width,bg.height)
  for(let j=0;j<bg.height;j++)for(let i=0;i<bg.width;i++){
    const x=(i-150)/scale,z=(j-120)/scale,y=map.floor(x,z)
    if(!Number.isFinite(y))continue
    const h=y-map.base,k=4*(i+j*bg.width)
    const shade=Math.min(90,h*55)
    img.data.set(h>.11?[65+shade,150+shade,160+shade,255]:[10,74,71,255],k)
  }
  g.putImageData(img,0,0)
  g.strokeStyle='#8eece92b';g.lineWidth=1
  for(let i=-5;i<=5;i++){
    g.beginPath();g.moveTo(150+i*scale*5,0);g.lineTo(150+i*scale*5,240)
    g.moveTo(0,120+i*scale*5);g.lineTo(300,120+i*scale*5);g.stroke()
  }
  return p=>{
    ctx.clearRect(0,0,300,240)
    ctx.drawImage(bg,0,0)
    ctx.save()
    if(p.surfing){
      ctx.strokeStyle='#47f6ff';ctx.lineWidth=1.7;ctx.beginPath()
      for(const {x,z,dx,dz,len} of park.segments){
        ctx.moveTo(150+x*scale,120+z*scale)
        ctx.lineTo(150+(x+dx*len)*scale,120+(z+dz*len)*scale)
      }
      ctx.stroke()
    }
    ctx.translate(T.MathUtils.clamp(150+p.x*scale,12,288),T.MathUtils.clamp(120+p.z*scale,12,228))
    ctx.rotate(p.yaw)
    ctx.fillStyle='#f9f99146'
    ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,45,-2.1,-1.04);ctx.fill()
    ctx.fillStyle='#fff363';ctx.strokeStyle='#100d00';ctx.lineWidth=2
    ctx.beginPath();ctx.moveTo(0,-14);ctx.lineTo(10,10);ctx.lineTo(0,6);ctx.lineTo(-10,10)
    ctx.closePath();ctx.stroke();ctx.fill()
    ctx.restore()
  }
}

export function createExplorer(frame,scene,renderer,rockets,resize,motion){
  const dialog=el('expedition'),canvas=el('pcb'),picker=el('gotoPart'),stage=el('worldStage')
  const description=canvas.getAttribute('aria-label')
  const camera=new T.PerspectiveCamera(70,1,.004,300),sky=daylight()
  const edgeTurn=new T.Quaternion(),edgeAxis=new T.Vector3(),up=new T.Vector3()
  const azimuth=new T.Quaternion(),vertical=new T.Vector3(0,1,0)
  let turningSky=false
  const ray=new T.Raycaster(),keys=new Set(),taps=new Set()
  const sun=new T.DirectionalLight(0xffefcf,2.25)
  sun.position.set(-26,34,20)
  sun.castShadow=true
  sun.shadow.mapSize.set(2048,2048)
  sun.shadow.bias=-.00018
  sun.shadow.normalBias=.012
  sun.shadow.radius=2
  let model,metadata,world,faces,ghosts,player,drawChart,drag,saved,lastHUD=0,eyeY,tickTime=0
  let previous=0,slow=0,redraw=false
  function focus(){canvas.focus({preventScroll:true})}
  const mouse=el('mouseLock')
  const ride=createRideAudio(),music=el('rideMusic'),wind=el('rideWind')
  let musicOn=true,windOn=true
  function rideSound(){
    const riding=!!(player?.p.surfing||player?.p.flying)
    music.hidden=wind.hidden=!riding
    music.setAttribute('aria-pressed',String(musicOn))
    wind.setAttribute('aria-pressed',String(windOn))
    ride.sync(riding,musicOn?el('volume').valueAsNumber/100:0,windOn)
  }
  music.onclick=()=>{musicOn=!musicOn;rideSound();focus()}
  wind.onclick=()=>{windOn=!windOn;rideSound();focus()}
  const notice=el('captureNotice'),noticeText=el('captureText'),desktop=el('desktopView')
  let stickX=0,stickY=0,unlockedAt=-Infinity,currentBoard,aimMode=true
  const capture=pointerCapture(canvas,(state,reason)=>{
    const active=state==='locked'
    if(mouse.getAttribute('aria-pressed')==='true'&&!active)unlockedAt=performance.now()
    mouse.setAttribute('aria-pressed',String(active))
    mouse.textContent=active?'Locked · M':state==='pending'?'Locking…':'Lock mouse'
    mouse.title=active?'Release mouse (M or Esc)':'Capture mouse (M)'
    notice.hidden=state!=='blocked'||!dialog.open
    if(state==='blocked'){
      desktop.hidden=true
      noticeText.textContent='Mouse unlocked. Drag to look · Shift+click to fire.'
      noticeText.title=reason||''
    }
    if(state==='free')release()
    else drag=null
    redraw=true
  })
  const locked=capture.locked
  function lock(){
    if(dialog.open&&!document.hidden)capture.request()
  }
  function toggleLock(){
    if(locked()||capture.pending)capture.release()
    else lock()
  }
  mouse.onclick=toggleLock
  el('retryLock').onclick=lock
  el('dismissCapture').onclick=()=>{notice.hidden=true;focus()}
  document.addEventListener('mousemove',e=>{
    if(!player||!locked())return
    if(player.p.flying&&!player.p.aim){
      if(e.movementX||e.movementY)player.interrupt()
      stickX=T.MathUtils.clamp(stickX+e.movementX*.005,-1,1)
      stickY=T.MathUtils.clamp(stickY+e.movementY*.0045,-1,1)
    }else player.look(e.movementX*.0028,-e.movementY*.0028)
    redraw=true
  })
  document.addEventListener('mousedown',e=>{
    if(locked()&&player&&e.button===0){
      focus()
      rockets.fire(camera,model,0,0)
    }
  })
  // Preserve short key presses that began and ended between frames.
  function press(code){
    if(code==='Space'&&player.p.flying)rockets.sound.unlock()
    keys.add(code);taps.add(code)
  }
  function release(){keys.clear();taps.clear();drag=null;stickX=stickY=0}
  function changeMode(){
    const f=player.p.flying,s=player.p.surfing
    rideSound()
    if(s&&world.park.segments.length&&!world.ramps){
      world.ramps=surfMesh(world.park)
      scene.add(world.ramps)
    }
    if(world.ramps)world.ramps.visible=s
    ghosts.toggle(s)
    renderer.shadowMap.needsUpdate=true
    stickX=stickY=0
    redraw=true
    el('walk').setAttribute('aria-pressed',String(!f&&!s))
    el('fly').setAttribute('aria-pressed',String(f))
    el('loopFlight').textContent=f?'Loop ↻':'Flip ↻'
    el('loopFlight').title=f?'Vertical loop (O) · Shift for forward somersault':'Backflip (O) · Shift for frontflip'
    el('surf').setAttribute('aria-pressed',String(s))
    el('pilotMode').textContent=f?'FLIGHT':s?'SURF':'WALK'
    el('attitude').hidden=!f
    el('pilotHelp').textContent=f?
      (aimMode?'Guide the gold ring · Up climbs · J stick':'Pull back to climb · J mouse aim')+
      ' · O loop / Shift+O forward · E roll / Shift+E left · V hold · H home · Q/A throttle · Z/X rudder · Tab boost · F flaps · B brake · G gear · Space fire · L walk':
      s?'W launch · A/D strafe · Shift boost · Space hop · C slide on landing · R restart · T walk':
      'WASD move · Mouse or arrows look · Shift run · C sneak / slide · Hold Space to hop · T surf · F fly · R reset'
    if(!f)el('pilotHelp').textContent+=' · O backflip / Shift+O frontflip'
    if(f||s)el('pilotHelp').textContent+=' · U music · I wind'
    el('pilotHelp').textContent+=' · 1–3 weapons · N shots · M mouse'
    canvas.setAttribute('aria-label',el('pilotHelp').textContent)
    stage.querySelector('[data-hold="Space"]').textContent=f?'Fire':'Jump'
    stage.querySelector('[data-hold="KeyC"]').textContent=f?'Rudder':'Crouch'
    lastHUD=0
    focus()
  }
  function travel(target){
    release()
    if(player)player.reset(target)
    else player=pilot(world.map,world.park,faces[Number(!world.back)])
    eyeY=player.p.y
    if(!target)picker.selectedIndex=0
    rockets.clear()
    changeMode()
  }
  function prepareFace(back){
    const face=terrain(model,back)
    face.back=back
    face.map.indexRim()
    face.park=tracePark(currentBoard,model.center,back,face.map)
    face.chart=chart(face.map,face.park)
    return face
  }
  function showFace(back){
    if(world?.ramps)world.ramps.visible=false
    world=faces[Number(back)]
    model.pivot.rotation.set(back?Math.PI:0,0,0)
    model.pivot.updateMatrixWorld(true)
    el('worldSide').selectedIndex=Number(back)
    el('surf').disabled=!world.park.start
    el('surf').title=world.park.start?'Surf copper traces (T)':'No accessible traces on this side'
    drawChart=world.chart
    picker.replaceChildren(new Option('Go to part…',''))
    const refs=[...world.targets.keys()].sort((a,b)=>a.localeCompare(b,'en',{numeric:true}))
    for(const ref of refs)picker.add(new Option(readable(ref,metadata.get(ref)),ref))
    picker.disabled=!refs.length
    renderer.shadowMap.needsUpdate=true
  }
  function build(){
    // Prepare both collision indices before movement. A gravity flip
    // only changes the active face and never rebuilds the model midair.
    faces=[prepareFace(false),prepareFace(true)]
    showFace(false)
    for(const m of world.meshes){
      m.castShadow=m.userData.kind==='part'&&!m.material.transparent
      m.receiveShadow=true
    }
    renderer.shadowMap.needsUpdate=true
    ghosts=holograms(world.meshes)
    player=null
    travel()
  }
  function start(board,assembly,properties,fromDesktop=false){
    if(dialog.open)return
    model=assembly;metadata=properties;currentBoard=board
    slow=previous=0
    el('worldName').textContent=board.name
    el('worldSide').selectedIndex=0
    saved={fog:scene.fog,shadows:renderer.shadowMap.enabled,auto:renderer.shadowMap.autoUpdate,
      lights:scene.children.filter(n=>n.isLight).map(n=>[n,n.intensity,n.position.clone()])}
    stage.prepend(frame)
    dialog.showModal()
    try{
      if(fromDesktop){
        noticeText.textContent='Click to capture the mouse. Esc releases it.'
        notice.hidden=false
        desktop.hidden=true
      }else if(!matchMedia('(pointer:coarse)').matches)lock()
      for(const [light,intensity] of saved.lights)if(light.isDirectionalLight)light.intensity=intensity*.38
      const r=Math.hypot(model.extent.x,model.extent.z)*500+4
      Object.assign(sun.shadow.camera,{left:-r,right:r,top:r,bottom:-r,near:.1,far:3*r+60})
      sun.position.set(-.7,1,.55).multiplyScalar(r+10)
      saved.sun=sun.position.clone()
      sun.shadow.camera.updateProjectionMatrix()
      scene.add(sun,sky)
      scene.fog=new T.FogExp2(0xc4e7fa,.016)
      renderer.shadowMap.enabled=true
      renderer.shadowMap.autoUpdate=false
      build()
      resize()
    }catch(error){stop();throw error}
  }
  function stop(){
    if(!dialog.open)return
    ride.stop()
    capture.release()
    ghosts?.dispose()
    for(const {ramps} of faces||[])if(ramps){
      scene.remove(ramps);ramps.geometry.dispose();ramps.material.dispose()
    }
    rockets.clear()
    scene.remove(sun,sky)
    scene.fog=saved.fog
    for(const [light,intensity,position] of saved.lights){
      light.intensity=intensity;light.position.copy(position)
    }
    sky.quaternion.identity()
    turningSky=false
    for(const m of world?.meshes||[])m.castShadow=m.receiveShadow=false
    renderer.shadowMap.enabled=saved.shadows
    renderer.shadowMap.autoUpdate=saved.auto
    sun.shadow.dispose()
    sun.shadow.map=null
    model=metadata=world=faces=ghosts=player=drawChart=null
    canvas.setAttribute('aria-label',description)
    el('viewbar').before(frame)
    dialog.close()
    resize()
  }
  function hud(p){
    drawChart(p)
    el('airspeed').textContent='SPD '+(p.speed*10).toFixed(1)+' m/s'
    el('altitude').textContent='ALT '+((p.y-world.map.base+(p.short?.069:eye))*10).toFixed(1)+' m'
    if(p.flip){
      el('pilotMode').textContent='GRAVITY'
      el('altitude').textContent=Math.round(p.flip.theta*180/Math.PI)+'° / 180°'
      el('instruments').hidden=false
      el('instruments').textContent=world.back?'BACK → FRONT':'FRONT → BACK'
      el('sight').hidden=true
      return
    }
    el('pilotMode').textContent=p.flying?(p.grounded?'GROUND':'FLIGHT'):p.surfing?'SURF':p.slide?'SLIDE':p.short?'CROUCH':'WALK'
    el('instruments').hidden=!(p.flying||p.surfing||p.hops||p.slide||p.trick)
    if(p.flying){
      const heading=String((Math.round(p.yaw*180/Math.PI)+360)%360).padStart(3,'0')
      const flags=[p.burner?'AB':'',p.brake?'BRAKE':'',p.blocked?'CONTACT':p.stall?'STALL':''].filter(Boolean)
      if(p.barrel)flags.push((p.barrel.direction>0?'ROLL R ':'ROLL L ')+Math.round(Math.abs(p.spin)*180/Math.PI)+'°')
      if(p.loop)flags.push(p.loop.time<p.loop.lead?'LOOP · CLIMB':
        (p.loop.direction>0?'LOOP UP ':'LOOP FWD ')+Math.round(Math.abs(p.loopAngle)*180/Math.PI)+'°')
      if(p.held)flags.push('ANGLE HOLD')
      if(p.returning)flags.push('TURNING HOME')
      else if(p.edge&&!p.grounded)flags.push(p.outside?'OFF BOARD · H home':'EDGE · H to turn')
      el('instruments').textContent=(p.aim?'AIM':'STICK')+'   HDG '+heading+'°   THR '+Math.round(100*p.throttle)+'%\n'+
        'FLP '+Math.round(100*p.flaps)+'%   GEAR '+(p.gear?'DN':'UP')+(flags.length?'\n'+flags.join('  '):'')
    }else{
      const state=p.surfing&&!world.park.start?'NO TRACES · T WALK':p.surfing&&p.ready?'W TO LAUNCH':p.slide?'SLIDE':p.airborne?'AIR':p.riding?'ON TRACE':'GROUND'
      const trick=p.trick?(p.trick.direction>0?'BACKFLIP':'FRONTFLIP'):''
      el('instruments').textContent=[trick||state,p.hops?'HOPS ×'+p.hops:'',p.surfing?(p.run*10).toFixed(1)+' m':''].filter(Boolean).join('  ·  ')
    }
    ray.setFromCamera({x:0,y:0},camera)
    const obj=p.surfing?null:ray.intersectObjects(world.meshes,false)[0]?.object
    const label=el('sight')
    label.hidden=obj?.userData.kind!=='part'
    if(!label.hidden){
      const ref=obj.userData.ref
      label.textContent=readable(ref,metadata.get(ref))
    }
  }
  function render(dt,ms,w,h){
    // Drop resolution only after several consecutive slow frames. Long
    // pauses in the stationary walk view should not influence the budget.
    if(previous&&ms-previous>55&&ms-previous<900)slow++
    else slow=Math.max(0,slow-1)
    if(slow>=4){
      const ratio=renderer.getPixelRatio(),min=Math.min(1,Math.max(.5,480/Math.max(w,h)))
      if(ratio>min)renderer.setPixelRatio(Math.max(min,ratio*.72))
      slow=0
    }
    previous=ms
    redraw=false
    const held=code=>Number(keys.has(code)||taps.has(code))
    const p=player.p
    const range=Math.min(175,w*.32,h*.35)
    const stick=!p.flying||p.aim?null:locked()?{x0:w/2,y0:h/2,x:w/2+range*stickX,y:h/2+range*stickY,
      travel:range*Math.hypot(stickX,stickY)}:drag
    if(p.flying&&taps.has('Space'))rockets.fire(camera,model,0,0)
    const enteringEye=eyeY
    player.advance(dt,{
      drive:held('KeyW')-held('KeyS'),steer:held('KeyD')-held('KeyA'),
      turn:held('ArrowRight')-held('ArrowLeft')+(stick?(stick.x-stick.x0)/range:0),
      look:(held('ArrowUp')-held('ArrowDown'))*(p.flying&&!p.aim?-1:1)+(stick?(stick.y-stick.y0)/range:0),
      fast:held('ShiftLeft')||held('ShiftRight'),up:held('Space'),crouch:held('KeyC'),
      rudder:Math.max(held('KeyX'),held('KeyC'))-held('KeyZ'),power:held('KeyQ')-held('KeyA')
    })
    taps.clear()
    stickX*=Math.exp(-dt*5.5)
    stickY*=Math.exp(-dt*5.5)
    if(Math.abs(stickX)<.003)stickX=0
    if(Math.abs(stickY)<.003)stickY=0
    tickTime+=dt
    if(player.map!==world.map){
      showFace(!world.back)
      eyeY=p.y
      rockets.clear()
      changeMode()
    }
    if(p.surfing&&motion&&world.ramps)world.ramps.material.uniforms.time.value=tickTime
    eyeY=Math.max(p.y-.08,T.MathUtils.damp(eyeY,p.y,p.flying?18:30,dt))
    const sway=!motion?0:p.flying?.006*Math.sin(tickTime*3):
      p.airborne||p.slide||p.surfing?0:.009*Math.min(1,p.speed)*Math.sin(p.stride)
    const eyeHeight=(p.short?.069:eye)-(p.short?.021:.06)*(1-Math.cos(p.tumble))
    const cameraY=eyeY+eyeHeight+sway
    camera.position.set(p.x,T.MathUtils.clamp(cameraY,p.y+.025,p.y+p.clearance-.014),p.z)
    camera.rotation.set(p.pitch+p.loopAngle+p.tumble-(p.flying&&!p.aim?.105:0),-p.yaw,p.roll+p.spin,'YXZ')
    if(p.flip){
      const {nx,nz,theta}=p.flip
      // Follow local gravity with the camera and horizon. Rotate the eye
      // offset too, so the observer never cuts through the laminate.
      edgeTurn.setFromAxisAngle(edgeAxis.set(nz,0,-nx),theta)
      up.set(0,1,0).applyQuaternion(edgeTurn)
      if(!turningSky)p.flip.eyeLag=T.MathUtils.clamp(enteringEye-p.flip.y,-.08,.08)
      const lag=(p.flip.eyeLag||0)*Math.exp(-p.flip.time*20)
      camera.position.set(p.x,p.y,p.z).addScaledVector(up,eyeHeight+lag)
      camera.quaternion.premultiply(edgeTurn)
      sky.quaternion.copy(edgeTurn).multiply(azimuth.setFromAxisAngle(vertical,p.flip.turn*theta/Math.PI))
    }else if(turningSky)sky.quaternion.identity()
    if(p.flip||turningSky){
      // Keep the sun, sky and shadows continuous when the coordinate
      // system changes to the reverse face at the end of the crossing.
      sun.position.copy(saved.sun).applyQuaternion(sky.quaternion)
      for(const [light,,position] of saved.lights)light.position.copy(position).applyQuaternion(sky.quaternion)
      renderer.shadowMap.needsUpdate=true
      turningSky=!!p.flip
    }
    camera.aspect=w/h
    const viewSpeed=p.flip?.entrySpeed??p.speed
    if(p.flying||p.surfing)ride.update(viewSpeed,p.roll+p.spin,p.flying,windOn)
    const fov=(w/h<1?78:69)+(motion&&(p.flying||p.surfing||p.hops)?Math.min(15,viewSpeed*2.1):0)
    camera.fov=T.MathUtils.damp(camera.fov,fov,5,dt)
    if(Math.abs(camera.fov-fov)>.1)redraw=true
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    sky.position.copy(camera.position)
    if(rockets.busy)rockets.step(ms,model)
    renderer.render(scene,camera)
    el('attitude').hidden=!p.flying||!!p.flip
    if(!el('attitude').hidden)attitude(el('attitude'),camera,p,w,h,stick)
    if(ms-lastHUD>100||!lastHUD||!moving()){hud(p);lastHUD=ms}
  }
  function moving(){
    const p=player.p
    return redraw||p.flying||p.surfing||!!p.trick||p.airborne||p.hops||p.slide||rockets.busy||keys.size>0||taps.size>0||
      Math.abs(p.roll)>.0001||Math.abs(p.y-eyeY)>.0001||Math.hypot(p.vx,p.vz)>.0001
  }
  function fly(on){
    if(player.p.flip)return
    const fromSurf=player.p.surfing
    player.fly(on,aimMode)
    if(fromSurf)eyeY=player.p.y
    changeMode()
    if(!matchMedia('(pointer:coarse)').matches)lock()
  }
  function startSurf(requestMouse=true){
    if(!player.surf())return
    release()
    picker.selectedIndex=0
    eyeY=player.p.y
    rockets.clear()
    changeMode()
    if(requestMouse&&!matchMedia('(pointer:coarse)').matches)lock()
  }
  function respawn(){player.p.surfing&&world.park.start&&!player.p.flip?startSurf():travel()}
  el('worldSide').onchange=()=>{
    const resume=player.p.surfing
    showFace(el('worldSide').selectedIndex===1)
    player=null
    travel()
    if(resume&&world.park.start)startSurf(false)
  }
  picker.onchange=()=>travel(world.targets.get(picker.value))
  el('walk').onclick=()=>fly(false)
  el('fly').onclick=()=>fly(true)
  el('loopFlight').onclick=e=>{player.command('KeyO',e.shiftKey);redraw=true;focus()}
  el('surf').onclick=()=>startSurf()
  el('respawn').onclick=respawn
  el('leaveWorld').onclick=stop
  function escape(){
    if(locked()||capture.pending)toggleLock()
    else if(performance.now()-unlockedAt>250)stop()
  }
  dialog.oncancel=e=>{e.preventDefault();escape()}
  dialog.onkeydown=e=>{
    if(e.code==='Escape'||e.code==='F7'){
      e.preventDefault();e.stopPropagation()
      if(!e.repeat)e.code==='F7'?stop():escape()
      return
    }
    if(e.target.matches('select')||e.ctrlKey||e.metaKey||e.altKey)return
    if(e.code==='Tab'&&(e.target!==canvas||e.shiftKey))return
    if(!controls.includes(e.code)&&!(player.p.flying&&flightKeys.includes(e.code)))return
    if(e.code==='Space'&&e.target.matches('button'))return
    e.preventDefault()
    if(e.repeat)return
    if(e.code==='KeyM')toggleLock()
    else if(e.code==='KeyU'&&!music.hidden)music.click()
    else if(e.code==='KeyI'&&!wind.hidden)wind.click()
    else if(e.code==='KeyF'&&!player.p.flying)fly(true)
    else if(e.code==='KeyL')fly(false)
    else if(e.code==='KeyT')player.p.surfing?fly(false):startSurf()
    else if(e.code==='KeyR')respawn()
    else{
      if(e.code==='KeyH'){stickX=stickY=0;drag=null}
      player.command(e.code,e.shiftKey)
      if(e.code==='KeyJ'){aimMode=player.p.aim;drag=null;changeMode()}
      press(e.code)
    }
  }
  window.addEventListener('keyup',e=>keys.delete(e.code))
  function leaveFocus(){
    if(locked()||capture.pending)capture.release()
    else release()
  }
  window.addEventListener('blur',leaveFocus)
  window.addEventListener('pagehide',stop)
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)leaveFocus()
    if(dialog.open)rideSound()
  })
  for(const b of stage.querySelectorAll('[data-hold]')){
    let held
    b.onpointerdown=e=>{
      e.preventDefault()
      b.setPointerCapture(e.pointerId)
      const stick={KeyW:'ArrowUp',KeyS:'ArrowDown',KeyA:'ArrowLeft',KeyD:'ArrowRight'}
      held=(player.p.flying&&stick[b.dataset.hold])||b.dataset.hold
      press(held)
    }
    b.onlostpointercapture=()=>keys.delete(held)
  }
  canvas.addEventListener('pointerdown',e=>{
    if(!dialog.open||drag||locked())return
    focus()
    canvas.setPointerCapture(e.pointerId)
    const r=canvas.getBoundingClientRect()
    drag={id:e.pointerId,x:e.clientX-r.left,y:e.clientY-r.top,
      x0:e.clientX-r.left,y0:e.clientY-r.top,travel:0}
  })
  canvas.addEventListener('pointermove',e=>{
    if(!drag||drag.id!==e.pointerId)return
    const r=canvas.getBoundingClientRect()
    const dx=e.clientX-r.left-drag.x,dy=e.clientY-r.top-drag.y
    drag.travel+=Math.hypot(dx,dy)
    drag.x+=dx;drag.y+=dy
    if(!player.p.flying||player.p.aim)player.look(dx*.005,-dy*.004)
    else if(dx||dy)player.interrupt()
    redraw=true
  })
  canvas.addEventListener('pointerup',e=>{
    if(!drag||drag.id!==e.pointerId)return
    if(drag.travel<5&&e.button===0&&e.pointerType==='mouse'&&!e.shiftKey){
      lock()
    }else if(drag.travel<5&&(e.button===0||e.button===2)){
      const r=canvas.getBoundingClientRect()
      rockets.fire(camera,model,2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height)
    }
    drag=null
  })
  canvas.addEventListener('lostpointercapture',()=>{drag=null})
  return {start,stop,render,get active(){return dialog.open},get moving(){return moving()}}
}
