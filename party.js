import * as T from './three.module.js'
import {nightScene,scenes,smithLayout} from './night.js'
import {createSynth} from './synth.js'
import {createPlaylist,tracks,defaultBpm,minBpm,maxBpm} from './music.js'

const tau=Math.PI*2

// Place luminous tracks just above each face, below the pads and the ink.
// The regular depth test keeps all the light behind opaque parts.
function makeCircuit(board,model){
  const tracks=[],vias=[]
  function point(dest,side,x,z){
    const y=model.center.y+(side?-1:1)*(model.extent.y/2+.000016)
    dest.push(x/1000,y,z/1000)
  }
  function line(side,x,z,u,v){
    point(tracks,side,x,z);point(tracks,side,u,v)
  }
  for(const [side,x,z,u,v] of board.tracks)line(side,x,z,u,v)
  for(const [side,,x,z,r,start,end,negative] of board.arcs){
    let span=end-start
    if(negative&&span>0)span-=tau
    if(!negative&&span<0)span+=tau
    const steps=Math.max(2,Math.ceil(Math.abs(span)*12))
    const path=i=>[x+r*Math.cos(start+i*span/steps),z+r*Math.sin(start+i*span/steps)]
    for(let i=0;i<steps;i++)line(side,...path(i),...path(i+1))
  }
  for(const [x,z] of board.vias){
    point(vias,0,x,z);point(vias,1,x,z)
  }
  const uniforms={beat:{value:0},cyan:{value:new T.Color()},pink:{value:new T.Color()}}
  // Give only the solder mask a club palette. Keep the original material,
  // including its shared texture, intact for normal rendering and ray tracing.
  const masks=[]
  model.root.traverse(mesh=>{
    if(mesh.userData.kind!=='board')return
    masks.push([mesh,mesh.material])
    mesh.material=mesh.material.clone()
    mesh.material.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,uniforms)
      shader.fragmentShader='uniform float beat; uniform vec3 cyan,pink;\n'+shader.fragmentShader.replace(
        '#include <map_fragment>',`
        #include <map_fragment>
        vec3 ink=diffuseColor.rgb;
        if(ink.g>1.8*ink.r){
          float p=dot(vMapUv,vec2(8.,13.))-.79*beat;
          vec3 band=mix(cyan,pink,smoothstep(-.75,.75,sin(p)));
          float route=smoothstep(.24,.4,ink.g);
          float shine=pow(.5+.5*cos(2.*p),5.);
          diffuseColor.rgb=vec3(.009,.008,.048)+band*(.013+ink.g*.35);
          totalEmissiveRadiance+=band*(.03+.08*shine+route*(.18+shine*.4));
        }`)
    }
  })
  const group=new T.Group()
  for(const [data,dots] of [[tracks,false],[vias,true]]){
    if(!data.length)continue
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(data,3))
    const mat=new T.ShaderMaterial({
      uniforms,depthWrite:false,transparent:true,blending:T.AdditiveBlending,
      defines:dots?{VIA:1}:{},
      vertexShader:`
        varying vec2 coords;
        void main(){
          coords=position.xz*1000.;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
          gl_PointSize=7.;
        }`,
      fragmentShader:`
        uniform vec3 cyan,pink;
        uniform float beat;
        varying vec2 coords;
        void main(){
          float p=coords.x*.21+coords.y*.14-beat*1.57;
          float wave=pow(.5+.5*cos(p),7.);
          vec3 color=mix(cyan,pink,.5+.5*sin(.47*p+beat*.22));
          float power=.24+.76*wave;
          #ifdef VIA
            float glow=max(0.,1.-2.*length(gl_PointCoord-.5));
            power*=glow*glow;
          #endif
          gl_FragColor=vec4(color+.19*wave,power);
          #include <colorspace_fragment>
        }`
    })
    group.add(dots?new T.Points(geo,mat):new T.LineSegments(geo,mat))
  }
  model.root.add(group)
  return {
    light(beat,{a,b}){
      uniforms.beat.value=beat
      uniforms.cyan.value.set(a);uniforms.pink.value.set(b)
    },
    dispose(){
      group.removeFromParent()
      for(const [mesh,original] of masks){
        mesh.material.dispose()
        mesh.material=original
      }
      for(const m of group.children){m.geometry.dispose();m.material.dispose()}
    }
  }
}

export function createParty(frame,scene,motion,redraw,fire,clearRockets){
  const el=id=>document.getElementById(id)
  const player=el('party'),canvas=el('pcb'),anchor=el('viewbar')
  const description=canvas.getAttribute('aria-label')
  const play=el('play'),music=el('music'),preset=el('preset')
  const sky=nightScene(el('night'),el('sparks')),synth=createSynth()
  const playlist=createPlaylist(),song=el('song'),progress=el('trackProgress')
  const mir=tracks.findIndex(t=>t.voice==='lift')
  let automaticTempo=true,lastIndex=-1
  for(const [i,track] of tracks.entries()){
    song.add(new Option(String(i+1).padStart(2,'0')+'  '+track.title+' / '+track.style,String(i)))
  }
  const lights=scene.children.filter(n=>n.isDirectionalLight).map(light=>({
    light,color:light.color.clone(),intensity:light.intensity,position:light.position.clone()
  }))
  let bpm=defaultBpm,phase=0,epoch=0,running=false,sound=true,circuit,lastBar=0,visualOffset=0,probe
  function beat(){
    if(!running)return phase
    return synth.position()??phase+(performance.now()-epoch)*bpm/60000
  }
  function updateSong(t){
    const step=t*4
    playlist.sync(step)
    if(song.selectedIndex!==playlist.index)song.selectedIndex=playlist.index
    if(lastIndex!==playlist.index){
      lastIndex=playlist.index
      if(automaticTempo)tempo((tracks[lastIndex].bpm??defaultBpm)-bpm)
    }
    progress.style.setProperty('--progress',playlist.localStep(step)/playlist.span*100+'%')
  }
  function changeTrack(select){
    // Keep camera motion continuous while the new song starts on beat one.
    visualOffset+=beat()
    synth.stop()
    select()
    updateSong(0)
    phase=0;epoch=performance.now()
    transport()
    refresh()
  }
  function transport(){
    play.querySelector('span').textContent=running?'Pause':'Play'
    play.classList.toggle('stopped',!running)
    music.setAttribute('aria-pressed',String(sound))
    music.querySelector('span').textContent=sound?'Music on':'Music off'
    el('burst').disabled=!running
    if(!sound||!running||document.hidden)synth.stop()
    else synth.start(bpm,phase,playlist).catch(()=>{
      sound=false
      music.title='Playback unavailable. Click to retry.'
      transport()
      music.querySelector('span').textContent='Retry music'
    })
  }
  function tempo(change){
    phase=beat();epoch=performance.now()
    bpm=T.MathUtils.clamp(bpm+change,minBpm,maxBpm)
    el('slower').disabled=bpm===minBpm;el('faster').disabled=bpm===maxBpm
    el('tempo').textContent=String(bpm).padStart(3,' ')+' BPM'
    synth.setTempo(bpm,phase)
  }
  function launch(x,y){
    if(!running)return
    sky.burst(x,y,visualOffset+beat(),preset.selectedIndex)
  }
  function fireworks(){
    for(const side of [.18,.82])launch(frame.clientWidth*side,frame.clientHeight*(.18+Math.random()*.4))
  }
  function start(board,model){
    if(player.open)return
    circuit=makeCircuit(board,model)
    phase=lastBar=visualOffset=0;epoch=performance.now()
    running=false;sound=true
    lastIndex=-1;automaticTempo=true
    song.options[mir].text=String(mir+1).padStart(2,'0')+'  Euro-Mir / '+(tracks[mir].recording?'Local recording':tracks[mir].style)
    playlist.rewind()
    updateSong(0)
    running=motion
    el('partyBoard').textContent=board.name
    el('night').hidden=el('sparks').hidden=false
    el('partyStage').append(frame)
    canvas.setAttribute('aria-label','Party Mode. Press 1–3 to choose a weapon. Click to fire. Space for fireworks. Escape to exit.')
    player.showModal()
    canvas.focus({preventScroll:true})
    transport()
    refresh()
  }
  function stop(){
    if(!player.open)return
    clearRockets()
    synth.stop()
    circuit.dispose();circuit=null
    for(const {light,color,intensity,position} of lights){
      light.color.copy(color);light.intensity=intensity;light.position.copy(position)
    }
    sky.clear()
    probe=undefined
    el('night').hidden=el('sparks').hidden=true
    canvas.setAttribute('aria-label',description)
    frame.style.removeProperty('--neon')
    anchor.before(frame)
    player.close()
    redraw()
  }
  function refresh(){
    frame.style.setProperty('--neon',scenes[preset.selectedIndex].a+'60')
    redraw()
  }
  function tick(w,h){
    const playback=beat()
    updateSong(playback)
    const t=visualOffset+playback,theme=scenes[preset.selectedIndex],pulse=(.5+.5*Math.cos(playback*tau))**3
    const bar=Math.floor(t/8)
    if(bar!==lastBar&&running){
      lastBar=bar
      launch(w*(bar%2 ? .15 : .85),h*.26)
    }
    sky.draw(w,h,preset.selectedIndex,t,synth.spectrum(),probe)
    const colors=['#fff4fc',theme.a,theme.b,theme.c]
    const levels=[2.3,3.2,4.1,1.4]
    lights.forEach(({light},i)=>{
      const f=t*.24+i*1.57
      light.color.set(colors[i])
      light.intensity=levels[i]*(1+pulse*.17)
      light.position.set(6*Math.cos(f),i===3?-5:4+2*Math.cos(f),6*Math.sin(f))
    })
    circuit.light(t,theme)
    // Reassemble fully between each smooth eight-beat lift.
    const lift=.53*Math.max(0,Math.sin(t*tau/16))**4
    if(theme.smith){
      const slot=smithLayout(w,h)
      return {yaw:-35+t*4,tilt:38+14*Math.sin(t*tau/24),lift:lift*.72,
              zoom:.95+pulse*.021,slot,offset:slot.boardY+h*.012*Math.sin(t*tau/8)}
    }
    return {yaw:-35+t*6,tilt:35+13*Math.sin(t*tau/24),lift,
            zoom:.81+pulse*.014,offset:h*.026*Math.sin(t*tau/8)}
  }
  preset.onchange=()=>{probe=undefined;refresh()}
  function probeChart(e){
    if(!player.open||!scenes[preset.selectedIndex].smith)return
    probe=e.type==='pointermove'?{x:e.offsetX,y:e.offsetY}:undefined
    if(!running)redraw()
  }
  canvas.addEventListener('pointermove',probeChart)
  canvas.addEventListener('pointerleave',probeChart)
  canvas.addEventListener('pointercancel',probeChart)
  el('partyExit').onclick=stop
  player.oncancel=e=>{e.preventDefault();stop()}
  player.onkeydown=e=>{
    if(e.key==='F8'||e.key==='Escape'){
      e.preventDefault();e.stopPropagation()
      if(!e.repeat)stop()
    }else if(e.code==='Space'&&e.target===canvas){
      e.preventDefault()
      if(!e.repeat)fireworks()
    }
  }
  function manualTempo(change){automaticTempo=false;tempo(change)}
  el('slower').onclick=()=>manualTempo(-5)
  el('faster').onclick=()=>manualTempo(5)
  el('tempo').onclick=()=>manualTempo((bpm===140?defaultBpm:140)-bpm)
  el('prevSong').onclick=()=>changeTrack(()=>playlist.previous())
  el('nextSong').onclick=()=>changeTrack(()=>playlist.next())
  song.onchange=()=>changeTrack(()=>playlist.select(song.selectedIndex))
  el('orderMode').onchange=e=>{playlist.order=e.target.value}
  el('volume').oninput=e=>synth.setVolume(e.target.valueAsNumber/100)
  play.onclick=()=>{
    phase=beat();epoch=performance.now();running=!running
    transport();refresh()
  }
  music.onclick=()=>{
    phase=beat();epoch=performance.now()
    sound=!sound
    music.title='Toggle music'
    transport()
  }
  el('burst').onclick=fireworks
  canvas.addEventListener('click',e=>{
    if(player.open&&!fire(e.clientX,e.clientY))launch(e.offsetX,e.offsetY)
  })
  document.addEventListener('visibilitychange',()=>{
    if(!player.open)return
    if(document.hidden){
      phase=beat()
      synth.stop()
    }else{epoch=performance.now();transport()}
  })
  window.addEventListener('pagehide',stop)
  return {start,stop,tick,get active(){return player.open},get moving(){return running}}
}

