// Only the export's physical meshes participate. Party lights, particles
// and helper geometry never intercept a ray or cover a component label.
export function solids(model){
  const list=[]
  model.root.traverseVisible(m=>{if(m.isMesh&&m.userData.kind&&!m.userData.surfGhost)list.push(m)})
  return list
}
const rand=()=>Math.random()-.5
const maxPoints=5600
export const weapons=['Rockets','Ion beam','Plasma fan']

// Weapon audio has its own gain bus so muting the jukebox leaves shot
// feedback intact. Open the device only in response to firing.
export function shotSounds(create=()=>new AudioContext()){
  let ctx,bus,noise,enabled=true,lastPlasma=-Infinity
  function unlock(){
    if(!enabled)return
    try{
      if(!ctx){
        ctx=create()
        bus=ctx.createGain()
        bus.gain.value=.48
        const limiter=ctx.createDynamicsCompressor()
        limiter.threshold.value=-14;limiter.knee.value=6;limiter.ratio.value=9
        limiter.attack.value=.002;limiter.release.value=.13
        bus.connect(limiter).connect(ctx.destination)
        noise=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.65),ctx.sampleRate)
        const data=noise.getChannelData(0)
        for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1
      }
      if(ctx.state==='suspended')ctx.resume().catch(()=>{})
      return true
    }catch{
      // A missing or unavailable audio device must not interrupt the shot.
      ctx=null
      return false
    }
  }
  function play(type,impact=false,position=0){
    if(!enabled||!unlock())return
    const now=ctx.currentTime
    if(impact&&type===2){
      if(now-lastPlasma<.075)return
      lastPlasma=now
    }
    function sweep(shape,start,end,duration,volume,delay=0,pan=position){
      const t=now+delay,env=ctx.createGain(),stereo=ctx.createStereoPanner()
      stereo.pan.value=Math.min(.85,Math.max(-.85,pan))
      let src,freq
      if(shape==='noise'){
        src=ctx.createBufferSource();src.buffer=noise
        const filter=ctx.createBiquadFilter()
        filter.type='lowpass';filter.Q.value=1.8
        src.connect(filter).connect(env)
        freq=filter.frequency
      }else{
        src=ctx.createOscillator();src.type=shape;freq=src.frequency
        src.connect(env)
      }
      freq.setValueAtTime(start,t)
      freq.exponentialRampToValueAtTime(end,t+duration)
      env.gain.setValueAtTime(0,t)
      env.gain.linearRampToValueAtTime(volume,t+.004)
      env.gain.exponentialRampToValueAtTime(.0001,t+duration)
      env.connect(stereo).connect(bus)
      src.start(t);src.stop(t+duration+.003)
    }
    if(impact){
      const delay=type===1?.042:0
      sweep('noise',type===0?6900:9700,type===0?110:630,type===0?.62:.24,type===0?.69:.32,delay)
      sweep('sine',type===0?163:330,type===0?33:74,type===0?.53:.22,.52,delay)
      if(type===1)sweep('triangle',2490,1170,.13,.095,.05)
      if(type===2)sweep('sine',845,190,.29,.21,.031)
    }else if(type===0){
      sweep('triangle',250,50,.2,.39)
      sweep('noise',5200,290,.43,.57)
      sweep('sine',380,940,.32,.09,.027)
    }else if(type===1){
      sweep('sine',1950,129,.24,.29)
      sweep('triangle',2910,480,.14,.105)
      sweep('sine',1370,90,.21,.07,.065)
    }else{
      for(let i=-1;i<=1;i++)sweep('triangle',735+i*165,107+i*23,.24,.24,(i+1)*.029,i*.48)
      sweep('noise',5400,1700,.13,.2)
    }
  }
  function toggle(){
    enabled=!enabled
    if(ctx)bus.gain.setTargetAtTime(enabled?.48:0,ctx.currentTime,.008)
    return enabled
  }
  return {play,toggle,unlock}
}

export function createRockets(T,scene,renderer,badge,sound=shotSounds()){
  const V=T.Vector3
  const colors=[new T.Color(1,.17,.015),new T.Color(1,.67,.09),new T.Color(.12,.88,1),new T.Color(1,.97,.82)]
  const cloud=new T.BufferGeometry(),shots=[],dust=[],waves=[]
  const pos=new T.BufferAttribute(new Float32Array(3*maxPoints),3).setUsage(T.DynamicDrawUsage)
  const tint=new T.BufferAttribute(new Float32Array(3*maxPoints),3).setUsage(T.DynamicDrawUsage)
  const size=new T.BufferAttribute(new Float32Array(maxPoints),1).setUsage(T.DynamicDrawUsage)
  cloud.setAttribute('position',pos)
  cloud.setAttribute('tint',tint)
  cloud.setAttribute('diameter',size)
  const mist=new T.Points(cloud,new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:'attribute vec3 tint; attribute float diameter; varying vec3 tone; void main(){tone=tint;gl_PointSize=diameter;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec3 tone; void main(){float d=2.*length(gl_PointCoord-.5);float a=max(0.,1.-d);gl_FragColor=vec4(tone*(.45+1.7*a*a),a*a);}'
  }))
  mist.frustumCulled=false;mist.renderOrder=4;mist.visible=false
  scene.add(mist)
  const ring=new T.RingGeometry(.935,1,56)
  const axis=new V(0,0,1),ray=new T.Raycaster()
  const violet=new T.Color(.76,.1,1)
  let hits=0,fired=0,side=1,previous=0,weapon=0
  function select(index){
    if(!weapons[index])return
    weapon=index
    badge.hidden=false
    badge.textContent=weapons[weapon]+'  ·  1–3 switch'
  }
  function clear(armed=false){
    shots.length=dust.length=0
    for(const w of waves){scene.remove(w.mesh);w.mesh.material.dispose()}
    waves.length=0;mist.visible=false;previous=0;hits=fired=0
    badge.hidden=!armed
    if(armed)select(weapon)
  }
  function particle(origin,velocity,life,color,radius,gravity=0){
    if(dust.length<maxPoints-32)dust.push({point:origin.clone(),velocity,life,left:life,color,radius,gravity})
  }
  function fire(camera,model,x,y){
    if((weapon===2&&shots.length>7)||(!weapon&&shots.length>=10))return
    const meshes=solids(model)
    sound.play(weapon,false,x*.7)
    badge.hidden=false
    if(weapon===2){
      const aspect=camera.aspect||(camera.right-camera.left)/(camera.top-camera.bottom)
      const rail=side*=-1
      let contact=false
      for(let i=-3;i<=3;i++){
        const hit=launch(camera,model,meshes,x+i*.065/aspect,y-.008*i*i,rail)
        contact=contact||hit
      }
      badge.textContent='Plasma fan  ·  7 bolts'
      return contact
    }
    return launch(camera,model,meshes,x,y,side*=-1)
  }
  function launch(camera,model,meshes,x,y,rail){
    ray.far=Infinity
    ray.setFromCamera({x,y},camera)
    const hit=ray.intersectObjects(meshes,false)[0]
    const extent=Math.max(model.extent.x,model.extent.z)*1000
    // For a miss, aim at the cursor in the board's central plane. Aiming
    // behind it would drag off-board shots across the middle of the PCB.
    const end=hit?hit.point:ray.ray.at(camera.isPerspectiveCamera?extent:camera.position.z,new V())
    const length=camera.isPerspectiveCamera?Math.max(.06,end.distanceTo(camera.position)):extent
    // Alternate launch rails off the bottom of the screen. Home in on a
    // point local to the picked mesh, even during rotation or an exploded view.
    const start=new V(rail*.78,-1.07,0).unproject(camera)
    if(camera.isPerspectiveCamera){
      start.sub(camera.position).normalize().multiplyScalar(Math.min(.12,length*.16)).add(camera.position)
    }else start.z=extent*1.45
    const scale=Math.min(extent,length)
    if(weapon===1){
      // The beam resolves on the firing frame. Paint a hot core and two
      // fading helices around the path from the emitter to first contact.
      const delta=end.clone().sub(start)
      const u=new V(1,0,0).applyQuaternion(camera.quaternion)
      const v=u.clone().cross(delta).normalize()
      for(let i=0;i<=360;i++){
        const t=i/360,at=start.clone().lerp(end,t)
        particle(at,new V(),.145,colors[2],i%2?9:18)
        const r=.008*scale*Math.sin(t*Math.PI)
        for(const sign of [-1,1]){
          const a=at.clone().addScaledVector(u,sign*r*Math.cos(t*58)).addScaledVector(v,sign*r*Math.sin(t*58))
          particle(a,new V(),.22,colors[2],6)
        }
      }
      if(hit)burst(hit,scale*.65,weapon,x)
      else badge.textContent='Ion beam  ·  Miss'
      return !!hit
    }
    shots.push({start,weapon,pan:x,point:start.clone(),target:hit?.object,
      end:hit?hit.object.worldToLocal(end.clone()):end,age:0,
      duration:weapon===2?.23:camera.isPerspectiveCamera?T.MathUtils.clamp(.18+length*.016,.2,.8):.7,
      scale:weapon===2?scale*.33:scale,arc:camera.isPerspectiveCamera||weapon===2?0:camera.top*.32})
    fired++
    badge.hidden=false
    badge.textContent='Launch '+fired+'  ·  '+(hit?'Locked':'Free flight')
    return !!hit
  }
  function burst(hit,s,type,pan){
    sound.play(type,true,pan*.7)
    const point=hit.point
    const normal=hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
    if(normal.dot(ray.ray.direction)>0)normal.negate()
    const origin=point.clone().addScaledVector(normal,.002*s)
    const {kind,ref}=hit.object.userData
    badge.textContent=weapons[type]+'  ·  Hit '+(++hits)+'  ·  '+(kind==='part'?ref:kind==='board'?'PCB':kind.toUpperCase())
    const hot=type===2?violet:type===1?colors[2]:colors[0]
    for(let i=0;i<(type===2?48:210);i++){
      const v=new V(rand(),rand(),rand()).normalize()
      if(v.dot(normal)<0)v.reflect(normal)
      v.addScaledVector(normal,.12).multiplyScalar(s*(.038+Math.random()*.29))
      const color=type?(i%4?hot:colors[3]):colors[i%5===0?2:i%2]
      particle(origin,v,.32+Math.random()*.86,color,4+Math.random()*10,s*.29)
    }
    particle(origin,new V(),.24,colors[3],type===2?52:145)
    particle(origin,new V(),.49,hot,type===2?80:210)
    const mesh=new T.Mesh(ring,new T.MeshBasicMaterial({color:type?hot:0xffd576,transparent:true,
      blending:T.AdditiveBlending,side:T.DoubleSide,depthWrite:false}))
    mesh.quaternion.setFromUnitVectors(axis,normal)
    mesh.position.copy(origin);mesh.scale.setScalar(.001)
    scene.add(mesh)
    waves.push({mesh,age:0,s})
  }
  function step(ms,model){
    const dt=previous?Math.min(.09,(ms-previous)/1000):1/60
    previous=ms
    const meshes=shots.length?solids(model):null
    for(let i=shots.length-1;i>=0;i--){
      const shot=shots[i]
      shot.age+=dt
      const t=Math.min(1,shot.age/shot.duration)
      const to=shot.target?shot.target.localToWorld(shot.end.clone()):shot.end
      const next=shot.start.clone().lerp(to,t*(.65+.35*t))
      next.y+=shot.arc*Math.sin(Math.PI*t)
      // Sweep the full frame segment. A point test would tunnel straight
      // through thin PCB surfaces, particularly on a slow renderer.
      const delta=next.clone().sub(shot.point)
      ray.far=delta.length()+.0005
      ray.set(shot.point,delta.normalize())
      const hit=ray.intersectObjects(meshes,false)[0]
      if(hit)next.copy(hit.point)
      const n=Math.ceil(dt*480)
      for(let k=0;k<n;k++){
        const tail=shot.point.clone().lerp(next,k/n)
        const v=new V(rand(),rand(),rand()).multiplyScalar(.025*shot.scale)
        particle(tail,v,.19+Math.random()*.24,shot.weapon?violet:colors[k%3===0?0:1],9+Math.random()*11)
        if(k%2===0)particle(tail,new V(),.13,colors[3],12)
      }
      shot.point.copy(next)
      if(hit||t>=1){
        if(hit)burst(hit,shot.scale,shot.weapon,shot.pan)
        else badge.textContent='Miss  ·  '+hits+' hits'
        shots.splice(i,1)
      }
    }
    for(let i=waves.length-1;i>=0;i--){
      const w=waves[i],t=(w.age+=dt)/.48
      w.mesh.scale.setScalar(w.s*.15*(1-(1-t)**3))
      w.mesh.material.opacity=Math.max(0,1-t)**2
      if(t>=1){scene.remove(w.mesh);w.mesh.material.dispose();waves.splice(i,1)}
    }
    let count=0
    const dpr=renderer.getPixelRatio()
    function draw(v,c,r,f){
      pos.setXYZ(count,v.x,v.y,v.z)
      tint.setXYZ(count,c.r*f,c.g*f,c.b*f)
      size.setX(count++,dpr*r)
    }
    for(let i=dust.length-1;i>=0;i--){
      const p=dust[i]
      p.left-=dt
      if(p.left<=0){dust[i]=dust[dust.length-1];dust.pop();continue}
      p.velocity.multiplyScalar(Math.exp(-dt*1.4))
      p.velocity.y-=dt*p.gravity
      p.point.addScaledVector(p.velocity,dt)
      const f=p.left/p.life
      draw(p.point,p.color,p.radius*Math.sqrt(f),f)
    }
    for(const shot of shots){
      draw(shot.point,shot.weapon?violet:colors[0],shot.weapon?31:58,1)
      draw(shot.point,colors[3],24,1)
    }
    cloud.setDrawRange(0,count)
    pos.needsUpdate=tint.needsUpdate=size.needsUpdate=true
    mist.visible=count>0
    if(!count)previous=0
  }
  return {fire,step,clear,select,sound,get busy(){return shots.length+dust.length+waves.length>0}}
}
