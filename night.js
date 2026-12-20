// The skyline is drawn at a fixed pixel scale once per scene and resize.
// The grid, stars, meters and sparks use the same beat clock as the board.
export const scenes=[
  {sky:['#050525','#2c0d55','#b51d85','#ff7965'],floor:'#190835',a:'#2bfaff',b:'#ff2aad',c:'#ffe773'},
  {sky:['#010e23','#062752','#156e88','#35dfc7'],floor:'#02152e',a:'#53ffce',b:'#aa88ff',c:'#baff71'},
  {sky:['#070621','#15124c','#3e3388','#cb80fe'],floor:'#0b092a',a:'#85bfff',b:'#d26fff',c:'#ffad95'}
]
const tau=2*Math.PI
const pick=(list,i)=>list[i%list.length]
function randomSequence(){
  let s=365
  return ()=>((s=Math.imul(1664525,s)+1013904223)>>>0)/4294967296
}
function gradient(ctx,h,colors){
  const grad=ctx.createLinearGradient(0,0,0,h)
  colors.forEach((c,i)=>grad.addColorStop(i/(colors.length-1),c))
  return grad
}
function glow(ctx,x,y,r,color){
  const g=ctx.createRadialGradient(x,y,0,x,y,r)
  g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00')
  ctx.fillStyle=g;ctx.fillRect(x-r,y-r,2*r,2*r)
}

function skyline(ctx,w,h,index){
  const {sky,floor,a,b,c}=scenes[index],rand=randomSequence()
  ctx.fillStyle=gradient(ctx,h,sky)
  ctx.fillRect(0,0,w,h)
  const x=w*.76,y=h*.41,r=Math.min(w*.153,h*.32)
  glow(ctx,x,y,r*2.6,index===0?'#ff543571':b+'56')
  if(index===1){
    // Aurora curtains and layered, snow-lit peaks.
    for(let j=0;j<3;j++){
      for(let u=0;u<w;u+=2){
        const v=h*(.32+j*.115+.105*Math.sin(8*u/w+j*2)+.04*Math.sin(u/w*19+j))
        const color=[a,b,c][j],g=ctx.createLinearGradient(0,v-h*.42,0,v+6)
        g.addColorStop(0,color+'00');g.addColorStop(.89,color+'6b');g.addColorStop(1,color+'00')
        ctx.fillStyle=g;ctx.fillRect(u,v-h*.42,2,h*.42+6)
      }
    }
  }else{
    ctx.save()
    ctx.translate(x,y)
    if(index===2)ctx.rotate(-.28)
    ctx.beginPath();ctx.arc(0,0,r,0,tau);ctx.clip()
    ctx.translate(0,-r)
    ctx.fillStyle=gradient(ctx,r*2,index===0?['#fff889','#ff8c54','#ff166c']:['#fff4da','#fa8abd','#5b47cf'])
    ctx.fillRect(-r,0,2*r,2*r)
    if(index===0){
      // Repaint the cutouts from the sky, keeping its gradient continuous.
      ctx.translate(0,r-y)
      ctx.fillStyle=gradient(ctx,h,sky)
      for(let i=0;i<10;i++)ctx.fillRect(-r,y+r*(i*.13-.28),2*r,r*(.009+i*.009))
    }else{
      for(let i=0;i<25;i++){
        ctx.fillStyle=rand()>.5?'#69276c22':'#ffeedf18'
        ctx.fillRect(-r,rand()*2*r,r*2,rand()*r*.12)
      }
    }
    ctx.restore()
    if(index===2){
      for(let k=0;k<6;k++){
        ctx.beginPath();ctx.ellipse(x,y,r*(1.32+k*.074),r*(.23+.015*k),-.28,-.06,Math.PI+.06)
        ctx.strokeStyle=k===2?'#fff7dd':c+'a1';ctx.lineWidth=k===2?r*.06:1.3;ctx.stroke()
      }
    }
  }
  for(let j=0;j<3;j++){
    const step=w/(18+8*j)
    let prev=h
    for(let i=0;i<=w+step;i+=step){
      const next=h*(.74+.087*j-.24*rand()*(.6+Math.abs(i/w-.5)))
      ctx.fillStyle=index===1?['#195188','#103661','#071937'][j]:['#502067','#261446','#100c2c'][j]
      ctx.beginPath();ctx.moveTo(i-step,h);ctx.lineTo(i-step,prev)
      ctx.lineTo(i,next);ctx.lineTo(i,h);ctx.fill()
      if(index===1&&next<prev){
        ctx.fillStyle=['#74ddfd','#3f97cb','#305198'][j]
        ctx.beginPath();ctx.moveTo(i-step,prev);ctx.lineTo(i,next);ctx.lineTo(i-.42*step,next+(prev-next)*.8);ctx.fill()
      }
      prev=next
    }
  }
  if(index===0){
    for(let i=0;i<w;){
      const bw=8+Math.floor(rand()*19),bh=8+Math.floor(h*rand()**2*.34)
      ctx.fillStyle='#10082c';ctx.fillRect(i,h-bh,bw,bh)
      if(bh>h*.19){
        ctx.fillRect(i+3,h-bh-5,bw-6,5);ctx.fillRect(i+6,h-bh-15,1,15)
        ctx.fillStyle=b;ctx.fillRect(i+5,h-bh-16,3,2)
      }
      ctx.fillStyle=rand()>.5?'#ff6ea678':'#65bbff85'
      for(let u=3;u<bw-2;u+=5)for(let v=4;v<bh;v+=6)if(rand()>.62)ctx.fillRect(i+u,h-bh+v,2,2)
      i+=bw+Math.round(rand()*3)
    }
  }
  ctx.fillStyle=floor
  ctx.fillRect(0,h,w,ctx.canvas.height-h)
}

export function nightScene(canvas,overlay){
  const backdrop=document.createElement('canvas')
  const ctx=canvas.getContext('2d'),fx=overlay.getContext('2d')
  const rand=randomSequence()
  const stars=Array.from({length:165},()=>[rand(),rand(),rand(),rand()])
  let sparks=[],lastScene=-1,w=0,h=0,base=0
  function burst(x,y,beat,index){
    const {a,b,c}=scenes[index]
    for(let i=0;i<65;i++){
      const alpha=Math.random()*tau,radius=(.05+.17*Math.random())*Math.min(w,h)
      sparks.push({x,y,t:beat,dx:Math.cos(alpha)*radius,dy:Math.sin(alpha)*radius,
        color:pick([a,b,c,'#fff'],i),life:1.6+Math.random()*1.6})
    }
    sparks=sparks.slice(-520)
  }
  function draw(width,height,index,beat,spectrum){
    const {a,b,c,floor}=scenes[index]
    if(w!==width||h!==height||lastScene!==index){
      lastScene=index;w=width;h=height;base=Math.round(h*.66)
      for(const el of [canvas,overlay,backdrop]){el.width=w;el.height=h}
      skyline(backdrop.getContext('2d'),w,base,index)
    }
    ctx.drawImage(backdrop,0,0)
    for(const [x,y,z,p] of stars){
      const u=Math.floor(((x+beat*.00075*z)%1)*w),v=Math.floor(y*base*.59)
      ctx.fillStyle=z>.55?'#fff':a
      ctx.globalAlpha=(.66+.33*Math.sin(beat*.75+p*7))*(1-y*.67)
      ctx.fillRect(u,v,z>.8?2:1,z>.8?2:1)
      if(z>.953){ctx.fillRect(u-2,v,6,1);ctx.fillRect(u,v-2,1,6)}
    }
    ctx.globalAlpha=1
    // A perspective floor with moving transverse lines.
    const depth=h-base
    ctx.save()
    ctx.translate(0,base)
    ctx.fillStyle=gradient(ctx,depth,[b+'50',floor+'00',a+'0d'])
    ctx.fillRect(0,0,w,depth)
    ctx.strokeStyle=b+'a5';ctx.lineWidth=1;ctx.beginPath()
    for(let i=-20;i<=20;i++){
      ctx.moveTo(w*.5+i*w*.007,0);ctx.lineTo(w*.5+i*w*.083,depth)
    }
    for(let i=0;i<16;i++){
      const f=((i+beat*.58)%16)/16,v=depth*f**2.8
      ctx.moveTo(0,v);ctx.lineTo(w,v)
    }
    ctx.stroke()
    ctx.fillStyle=a;ctx.shadowColor=a;ctx.shadowBlur=7;ctx.fillRect(0,0,w,2)
    ctx.restore()
    // The meters mirror the actual bass through treble of the synth output.
    // Keep a rhythmic idle pattern available when music is disabled.
    const n=Math.max(1,Math.min(56,Math.floor(w/15))),size=Math.floor(w*.44/n),unit=h>550?4:3
    for(let i=0;i<n;i++){
      let peak
      if(spectrum){
        const start=Math.floor(210**(i/n)),end=Math.ceil(210**((i+1)/n))
        let level=0
        for(let k=start;k<end;k++)level=Math.max(level,spectrum[k])
        peak=1+Math.round(level*(.045+.018*i/n))
      }else{
        peak=1+Math.floor((3+3*Math.cos(i*.64+beat*1.4)+1.4*Math.sin(i*.25-beat*2)+
          6*(.5+.5*Math.cos(beat*tau-i*.24))**3)*(1-.65*i/n)+1.6)
      }
      for(let j=0;j<peak;j++){
        ctx.fillStyle=j===peak-1?'#fffaef':j<4?a:j<7?b:c
        const u=12+i*size,v=h-10-j*unit
        ctx.fillRect(u,v,size-2,unit-1);ctx.fillRect(w-u-size+2,v,size-2,unit-1)
      }
    }
    fx.clearRect(0,0,w,h)
    sparks=sparks.filter(s=>beat-s.t<s.life)
    for(const s of sparks){
      const age=(beat-s.t)/s.life,f=1-(1-age)**3
      const u=s.x+s.dx*f,v=s.y+s.dy*f+h*.16*age*age
      fx.globalAlpha=1-age**1.6;fx.fillStyle=s.color
      fx.fillRect(u-3,v,8,2);fx.fillRect(u,v-3,2,8)
      fx.globalAlpha*=.42;fx.fillRect(u-s.dx*.06,v-s.dy*.06-4*age,3,3)
    }
    fx.globalAlpha=1
  }
  function clear(){
    sparks=[];w=h=0
    for(const el of [canvas,overlay,backdrop])el.width=el.height=0
  }
  return {draw,burst,clear}
}

