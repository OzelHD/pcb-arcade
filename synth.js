import {pitch,trackSteps} from './music.js'

// Eight bars in F# minor. The second pass adds a higher answering pattern.
// Each row holds the bass root, three chord tones and eight melody slots.
const score=[
  [42,57,61,64, 73, 0, 0,69, 0,68,66,64],
  [38,54,57,61, 66, 0, 0, 0, 0,69,73, 0],
  [45,52,59,61, 71, 0,73, 0,76, 0,73, 0],
  [40,56,59,64,  0,71,68, 0, 0,64, 0,68],
  [42,57,61,64, 69, 0, 0,73, 0,76, 0,73],
  [38,54,57,64, 78, 0,76, 0, 0,73,69, 0],
  [47,54,57,62, 71, 0, 0,69, 0,66,64, 0],
  [37,53,56,59, 65, 0,68, 0,71, 0,68,65]
]
const hz=midi=>440*2**((midi-69)/12)

export function instruments({ctx,out,echo}){
  const noise=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.25),ctx.sampleRate)
  const samples=noise.getChannelData(0)
  for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1
  const wave=partials=>ctx.createPeriodicWave(new Float32Array(partials.length),new Float32Array(partials))
  const bass=wave([0,1,.33,.16,.05]),chip=wave([0,1,0,.24,0,.07,0,.02])
  const grit=wave([0,1,.45,.35,.22,.18,.1,.1,.08])
  const voices={
    saw:wave([0,1,.45,.22,.25,.13,.08,.09,.07]),
    bell:wave([0,1,.62,0,0,.17,0,0,.09]),
    square:chip,acid:'sawtooth',brass:wave([0,.44,1,.57,.21,.1]),
    pluck:wave([0,1,.57,.34,.16,.09]),glass:wave([0,1,0,.18,.64,0,.13]),
    organ:wave([0,1,.45,.28,.58,0,.12,0,.23]),stack:grit
  }
  const wet=ctx.createGain(),pan=ctx.createStereoPanner()
  wet.gain.value=.23
  pan.pan.value=.55
  echo.connect(wet).connect(pan).connect(out)

  // Shape every voice separately so short notes never click at their edges.
  function note(t,source,duration,level,send=false,filter=null){
    const env=ctx.createGain(),gain=env.gain
    gain.setValueAtTime(0,t)
    gain.linearRampToValueAtTime(level,t+(send ? .009 : .003))
    if(!filter)gain.linearRampToValueAtTime(level*.66,t+duration*(send ? .6 : .32))
    gain.exponentialRampToValueAtTime(.0001,t+duration)
    if(filter)source.connect(filter).connect(env)
    else source.connect(env)
    env.connect(out)
    if(send)env.connect(echo)
    source.start(t)
    source.stop(t+duration+.002)
  }
  function tone(t,pitch,shape,duration,level,send=false,cents=0,filter=null){
    const osc=ctx.createOscillator()
    if(typeof shape==='string')osc.type=shape
    else osc.setPeriodicWave(shape)
    osc.frequency.value=hz(pitch)
    osc.detune.value=cents
    note(t,osc,duration,level,send,filter)
  }
  function hit(t,snare){
    const src=ctx.createBufferSource(),filter=ctx.createBiquadFilter()
    src.buffer=noise
    filter.type='bandpass'
    filter.frequency.value=snare?1950:7800
    filter.Q.value=.8
    note(t,src,snare ? .21 : .085,snare ? .3 : .083,false,filter)
  }
  function drum(t,hard){
    const kick=ctx.createOscillator()
    kick.frequency.setValueAtTime(hard?195:148,t)
    kick.frequency.exponentialRampToValueAtTime(hard?45:49,t+(hard ? .064 : .085))
    note(t,kick,hard ? .31 : .26,hard ? .59 : .51)
    if(hard)tone(t,41,grit,.105,.13)
  }
  function original(step,t,q){
    const bar=(step>>4)&7,i=step&15,row=score[bar],answer=step&128
    if(i%4===0){
      const kick=ctx.createOscillator()
      kick.frequency.setValueAtTime(148,t)
      kick.frequency.exponentialRampToValueAtTime(49,t+.085)
      note(t,kick,.29,.55)
    }
    if(i%8===4){
      hit(t,true)
      tone(t,51,'triangle',.15,.18)
    }
    if(i%4===2||(bar===7&&i===15))hit(t,false)
    if([0,3,6,8,11,14].includes(i))tone(t,row[0]+(i===11?12:0),bass,q*.59,.29)
    const up=answer&&i%4===3
    const chordTone=row[[1,2,3,2][i%4]]
    tone(t,chordTone+(up?12:0),'triangle',q*.34,up ? .075 : .046,true)
    if(i%2===0){
      const j=4+i/2
      if(row[j])tone(t,row[j],chip,q*(j===11||row[j+1] ? .42 : .85),.12,true)
    }
  }

  // The two space tracks share a stereo hall and a ducked backing bus.
  // Build them only when either track is actually queued.
  let space
  function spaceBand(){
    const left=ctx.createStereoPanner(),right=ctx.createStereoPanner()
    left.pan.value=-.75;right.pan.value=.75
    const backing=ctx.createGain(),hall=ctx.createConvolver(),room=ctx.createGain()
    const ir=ctx.createBuffer(2,Math.ceil(ctx.sampleRate*1.65),ctx.sampleRate)
    for(let c=0;c<2;c++){
      const tail=ir.getChannelData(c)
      let tap=0
      for(let n=Math.floor(ctx.sampleRate*.026);n<tail.length;n++){
        tap=.69*tap+.31*(Math.random()*2-1)
        tail[n]=tap*(1-n/tail.length)**4
      }
    }
    hall.buffer=ir
    room.gain.value=.22
    hall.connect(room).connect(out)
    for(const bus of [left,right,backing]){bus.connect(out);bus.connect(hall)}
    const reed=wave([0,1,.21,.12,.026,.09,.06,.03])
    const string=wave([0,1,.58,.33,.25,.17,.14,.1,.09,.08,.055,.04,.04,.03])
    const ping=wave([0,1,.12,.025,.27,0,.02,.08])

    function voice(t,key,shape,bus,level,length,attack,release,cents=0,slide=0,vibrato=false){
      const osc=ctx.createOscillator(),env=ctx.createGain(),amp=env.gain
      osc.setPeriodicWave(shape)
      osc.frequency.value=hz(key)
      osc.detune.setValueAtTime(cents+slide*100,t)
      const settle=t+Math.min(length*.42,.082)
      osc.detune.linearRampToValueAtTime(cents,settle)
      if(vibrato){
        // Let long notes bloom into vibrato after the initial pitch scoop.
        for(let n=1;n*.048<length;n++){
          osc.detune.linearRampToValueAtTime(cents+Math.sin(n*Math.PI/2)*Math.min(17,n*2),settle+n*.048)
        }
      }
      amp.setValueAtTime(0,t)
      amp.linearRampToValueAtTime(level,t+Math.min(attack,length*.8))
      amp.linearRampToValueAtTime(level*.76,t+length)
      amp.exponentialRampToValueAtTime(.0001,t+length+release)
      osc.connect(env).connect(bus)
      if(bus!==backing)env.connect(echo)
      osc.start(t);osc.stop(t+length+release+.003)
    }
    function sweep(t,duration,up){
      const wash=ctx.createBufferSource(),hp=ctx.createBiquadFilter(),env=ctx.createGain()
      wash.buffer=noise;wash.loop=true
      hp.type='bandpass';hp.Q.value=1.4
      hp.frequency.setValueAtTime(up?310:8500,t)
      hp.frequency.exponentialRampToValueAtTime(up?10500:380,t+duration)
      env.gain.setValueAtTime(0,t)
      env.gain.linearRampToValueAtTime(.12,t+duration*(up ? .94 : .02))
      env.gain.linearRampToValueAtTime(0,t+duration)
      wash.connect(hp).connect(env).connect(out)
      env.connect(hall)
      wash.start(t);wash.stop(t+duration)
    }
    return (song,step,t,q)=>{
      const i=step%16,bar=step>>4,part=bar>>3,j=bar%8
      const dream=song.voice==='orbit',drop=part===3,breakdown=part===2
      const lifting=breakdown&&j>=4,cut=j===7&&i>=12
      const driving=!cut&&(!breakdown||(lifting&&j<6))
      const chord=song.chords[j],root=pitch(song,chord)
      // Raise the leading tone on the last chord of each phrase.
      const key=d=>pitch(song,d)+(j===7&&(d%7+7)%7===6?1:0)
      const line=(part===1?song.answer:breakdown?song.bridge:song.hooks)[j]
      if(i===0){
        if(!j&&!breakdown)sweep(t,3*q,false)
        if(j===7||bar===21)sweep(t,4*q,true)
        // A short ascending radio call at launch and at the end of the break.
        if(!dream&&(bar===0||bar===23)){
          for(const [n,d] of [0,4,7].entries())tone(t+n*q*.25,pitch(song,d)+12,ping,q*.22,.071,true)
        }
        for(const [n,d] of [0,2,4,8].entries()){
          const k=key(chord+d)
          const note=k>song.root+9?k-24:k-12
          voice(t,note,string,backing,breakdown ? .048 : .031,q*3.82,q*.38,q*.8,n%2?6:-6)
        }
      }
      if(i%4===0){
        const gain=backing.gain
        gain.setValueAtTime(1,t)
        if(driving){
          gain.linearRampToValueAtTime(.16,t+.012)
          gain.setValueAtTime(.16,t+q*.19)
          gain.linearRampToValueAtTime(1,t+q*.51)
        }
      }
      if(driving&&song.kick.includes(i))drum(t,true)
      if(driving&&song.snare.includes(i)){
        hit(t,true);hit(t+.014,true)
        tone(t,55,'triangle',.135,.19)
      }
      if(driving&&song.hats.includes(i)){
        hit(t,false)
        if(i%4===2)hit(t+.049,false)
      }
      if(lifting&&!cut&&i%(j<6?4:j===6?2:1)===0)hit(t,true)
      if(cut&&!breakdown&&i!==15)hit(t,i===12||i===14)
      if(driving&&song.bass[i]!=='.'){
        const sub=root>69?root-36:root-24
        const offset=Number(song.bass[i])
        const k=sub+key(chord+offset)-root
        const length=q*(song.bass[i+1]==='.' ? .48 : .24)
        tone(t,k,grit,length,offset ? .18 : .31)
        if(!offset)tone(t,k,'sine',length,.11)
      }
      if(cut)return
      // Alternating stereo sequencer. The rave part replies on the offbeat
      // with short, deliberately detuned organ chords.
      if(dream||breakdown||part===1||drop){
        const d=[0,4,7,2,4,7,9,4][i%8]
        const k=key(chord+d)-(root>song.root+3?12:0)
        tone(t,k,ping,q*.38,breakdown ? .066 : .046,true)
        if(i%2===1)voice(t,k+12,ping,i%4===1?left:right,.024,q*.07,.003,q*.22)
      }
      if(!dream&&!breakdown&&i%4===2){
        for(const d of [0,2,4])tone(t,key(chord+d)-12,voices.organ,q*.41,.063,true)
      }
      if(i%2)return
      const slot=i/2
      if(!/\d/.test(line[slot]))return
      let len=1
      while(line[slot+len]==='-')len++
      const k=key(Number(line[slot])),span=q*.5*len
      if(dream){
        const prev=line.slice(0,slot).replace(/-+$/,'').at(-1)
        const slide=/\d/.test(prev)?key(Number(prev))-k:-.58
        voice(t,k,reed,left,.142,span*.92,.03,.21,0,slide,true)
        voice(t,k,reed,right,.097,span*.93,.041,.28,6,slide,true)
        voice(t,k+12,ping,right,.038,span*.67,.014,.19,-4,slide)
        if(drop||part===1)voice(t,k-12,string,backing,drop ? .126 : .068,span*.88,.012,.14)
      }else{
        const length=span*(len>1 ? .88 : .64)
        voice(t,k,string,left,.114,length,.008,.085,-10,-.29)
        voice(t,k,string,right,.111,length,.009,.085,10,-.29)
        voice(t,k-12,voices.brass,backing,.098,length,.008,.1)
        if(drop)voice(t,k+12,reed,right,.047,length,.012,.1,3)
        if(len===1&&slot%4===3)tone(t+q*.25,k-12,grit,q*.22,.082,true)
      }
    }
  }

  // Four eight-bar phrases: hook, variation, breakdown/build and final drop.
  return (song,absoluteStep,time,q)=>{
    const step=absoluteStep%trackSteps
    if(song.original)return original(step,time,q)
    if(song.voice==='rave'||song.voice==='orbit'){
      space??=spaceBand()
      return space(song,step,time,q)
    }
    const i=step%16,bar=Math.floor(step/16),section=Math.floor(bar/8)
    const phrase=bar%8,root=song.chords[phrase],notes=song.hooks[phrase]
    const t=time+(i%2 ? (song.swing||0)*q/4 : 0)
    const breakdown=section===2&&phrase<4
    const build=section===2&&phrase>=4
    const fill=phrase===7&&i>=12
    const driving=!breakdown&&!(build&&phrase>=6)&&!fill
    const accent=section===3
    if(driving&&song.kick.includes(i))drum(t,song.drive)
    if(!breakdown&&song.snare.includes(i)){
      hit(t,true)
      tone(t,51,'triangle',.16,.16)
      if(song.drive)hit(t+.018,true)
    }
    if(!breakdown&&song.hats.includes(i))hit(t,false)
    if(build&&i%(phrase<6?4:phrase===6?2:1)===0&&!song.snare.includes(i))hit(t,true)
    if(fill&&!build&&i!==12&&i!==15)hit(t,i===14)
    if(!i&&phrase===0&&!breakdown){
      const wash=ctx.createBufferSource(),hp=ctx.createBiquadFilter()
      hp.type='highpass';hp.frequency.value=5300
      wash.buffer=noise;wash.loop=true
      note(t,wash,q*2,.106,true,hp)
    }
    const degree=song.bass[i]
    if(driving&&degree!=='.'){
      let low=pitch(song,root+Number(degree))-24
      if(pitch(song,root)>68)low-=12
      const length=(song.bass[i+1]==='.' ? .52 : .23)*q
      tone(t,low,song.drive?grit:bass,length,.30)
      if(song.drive)tone(t,low,'sine',length,.115,false,-7)
    }
    if(song.comp==='arp'&&!breakdown){
      const arpeggio=[0,2,4,7,4,2,7,4]
      tone(t,pitch(song,root+arpeggio[i%8])-12,'triangle',q*.32,.065,true)
    }else if(song.comp==='echo'&&i%4===3){
      tone(t,pitch(song,root+4),chip,q*.22,.049,true)
    }else{
      const pad=breakdown||song.comp==='pad'
      const stabs=song.comp==='funk'?[2,5,10,13]:song.comp==='stabs'?[0,3,11]:[2,6,10,14]
      if(pad?i===0:stabs.includes(i)){
        for(const chord of [0,2,4]){
          const key=pitch(song,root+chord)-12
          tone(t,key,pad?'triangle':voices.pluck,q*(pad?3.95:.44),pad ? .073 : .05,true)
        }
      }
    }
    if(i%2)return
    const k=i/2,symbol=notes[k]
    if(symbol==='.'||symbol==='-')return
    let length=1
    while(notes[k+length]==='-')length++
    const key=pitch(song,Number(symbol))
    const duration=q*(length*.5-.062)
    const lead=breakdown?'triangle':voices[song.voice]
    const double=song.voice==='stack'||song.voice==='saw'
    let filter=null
    if(song.voice==='acid'&&!breakdown){
      filter=ctx.createBiquadFilter()
      filter.type='lowpass';filter.Q.value=5
      filter.frequency.setValueAtTime(1600+1000*Math.sin(step*.11),t)
      filter.frequency.exponentialRampToValueAtTime(330,t+duration)
    }
    tone(t,key,lead,duration,filter ? .074 : double ? .109 : .144,true,double?-7:0,filter)
    if(double&&!breakdown)tone(t,key,lead,duration,.065,false,9)
    if(section===1&&length===1&&k%2===1){
      tone(t+q*.25,key-12,chip,q*.23,.075,true)
    }
    if(accent)tone(t,key-12,voices.organ,duration,.078)
  }
}

export function createSynth(){
  let current,volume=.52
  function stop(){
    if(!current)return
    const {ctx,timer,out}=current
    current=null
    clearInterval(timer)
    const close=()=>ctx.close().catch(()=>{})
    if(ctx.state!=='running'||!out)return close()
    out.gain.setTargetAtTime(0,ctx.currentTime,.009)
    setTimeout(close,65)
  }
  function setTempo(bpm,beat){
    if(!current)return
    const {ctx,echo}=current
    current.q=60/bpm
    current.origin=ctx.currentTime-beat*current.q
    current.stamp=performance.now()
    current.beat=beat
    echo.delayTime.setTargetAtTime(current.q*.75,ctx.currentTime,.035)
  }
  function setVolume(value){
    volume=Math.min(1,Math.max(0,value))
    if(current)current.out.gain.setTargetAtTime(volume*.8,current.ctx.currentTime,.02)
  }
  function spectrum(){
    if(!current?.analyser||!volume)return null
    current.analyser.getByteFrequencyData(current.bins)
    return current.bins
  }
  function position(){
    if(!current?.timer)return
    return (current.ctx.currentTime-current.origin)/current.q
  }
  async function start(bpm,beat,playlist){
    stop()
    const song=current={ctx:new AudioContext()}
    const {ctx}=song
    try{
      song.out=ctx.createGain()
      song.out.gain.value=volume*.8
      song.analyser=ctx.createAnalyser()
      song.analyser.fftSize=1024
      song.analyser.smoothingTimeConstant=.66
      song.bins=new Uint8Array(song.analyser.frequencyBinCount)
      const limiter=ctx.createDynamicsCompressor()
      limiter.threshold.value=-8;limiter.knee.value=6;limiter.ratio.value=6
      limiter.attack.value=.003;limiter.release.value=.12
      song.out.connect(limiter).connect(song.analyser).connect(ctx.destination)
      song.echo=ctx.createDelay(1)
      setTempo(bpm,beat)
      await ctx.resume()
      if(song!==current)return
      if(ctx.state!=='running')throw Error('Audio playback unavailable')
      const play=instruments(song)
      // Account for the time spent opening the device, then use its clock.
      song.origin=ctx.currentTime-song.beat*song.q-(performance.now()-song.stamp)/1000
      let step=Math.ceil(song.beat*4)
      function queue(){
        const {q,origin}=song,now=ctx.currentTime
        const position=(now-origin)*4/q
        playlist.sync(position)
        // Keep the first downbeat even if the device takes time to wake.
        if(step||position>2)step=Math.max(step,Math.floor(position))
        while(origin+step*q/4<now+.2){
          play(playlist.at(step),step,Math.max(now,origin+step*q/4),q)
          step++
        }
      }
      queue()
      song.timer=setInterval(queue,32)
    }catch(error){
      if(song!==current)return
      stop()
      throw error
    }
  }
  return {start,stop,setTempo,setVolume,spectrum,position}
}
