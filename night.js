// The skyline is drawn at a fixed pixel scale once per scene and resize.
// The grid, stars, meters and sparks use the same beat clock as the board.
export const scenes=[
  {sky:['#050525','#2c0d55','#b51d85','#ff7965'],floor:'#190835',a:'#2bfaff',b:'#ff2aad',c:'#ffe773'},
  {sky:['#010e23','#062752','#156e88','#35dfc7'],floor:'#02152e',a:'#53ffce',b:'#aa88ff',c:'#baff71'},
  {sky:['#070621','#15124c','#3e3388','#cb80fe'],floor:'#0b092a',a:'#85bfff',b:'#d26fff',c:'#ffad95'},
  {smith:true,sky:['#010412','#050d29','#141043','#193c72'],floor:'#020618',a:'#1dffed',b:'#ba6aff',c:'#ffd571'}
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
  if(scenes[index].smith){
    const {x,y,r}=smithLayout(w,ctx.canvas.height)
    glow(ctx,x,y,r*1.9,'#024dcc88')
    glow(ctx,x-r*.54,y+r*.52,r*1.45,'#9722ed55')
    glow(ctx,w*.22,h*.67,h*.6,'#006b883d')
    ctx.fillStyle=floor
    ctx.fillRect(0,h,w,ctx.canvas.height-h)
    return
  }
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

// Both renderers share one layout. Keep room for the outer spectrum ring.
export function smithLayout(w,h){
  return w/h>1.16
    ? {x:w*.742,y:h*.453,r:Math.min(w*.201,h*.335),
       boardX:-w*.232,boardY:h*.018,width:w*.55,height:h*.85}
    : {x:w*.5,y:h*.277,r:Math.min(w*.36,h*.205),
       boardX:0,boardY:-h*.243,width:w*.94,height:h*.46}
}

// Inverse stereographic projection of Gamma = (z-1)/(z+1), z = r + jx.
// The matched load faces the viewer and the open circuit is at (1,0,0).
function smithPoint(r,x){
  const d=2/(1+r*r+x*x)
  return [1-d,x*d,r*d]
}
function smithGrid(){
  const rings=[]
  // Fixed r and fixed x cut the unit sphere with planes Z=r(1-X)
  // and Y=x(1-X). Parameterize the circles directly, including infinity.
  for(const k of [0,.1,.2,.3,.4,.5,.6,.8,1,1.2,1.5,2,3,4,5,7,10]){
    const d=1/(1+k*k),n=144
    for(const v of k?[k,-k]:[0]){
      for(const real of [true,false]){
        const points=new Float32Array((n+1)*3)
        for(let j=0;j<=n;j++){
          const angle=j*tau/n,p=(1+Math.cos(angle))*d,s=Math.sin(angle)*Math.sqrt(d)
          points[j*3]=1-p
          points[j*3+1]=real?s:v*p
          points[j*3+2]=real?v*p:s
        }
        const major=[.2,.5,1,2,5].includes(k)
        rings.push({points,pen:!k?4:(real?0:2)+(major?1:0)})
      }
    }
  }
  return rings
}

function smithScene(ctx,w,h,theme,beat,spectrum,rings,pointer){
  const {a,b,c}=theme,{x,y,r}=smithLayout(w,h)
  if(r<1)return
  const kick=(.5+.5*Math.cos(beat*tau))**5
  const bass=spectrum?Math.max(...spectrum.subarray(1,6))/255:kick*.8
  const yaw=.79*Math.sin(beat*tau/48-.64)
  const tilt=.31*Math.sin(beat*tau/32+.92),roll=-.21+.13*Math.sin(beat*tau/64)
  const cy=Math.cos(yaw),sy=Math.sin(yaw),ct=Math.cos(tilt),st=Math.sin(tilt)
  const cr=Math.cos(roll),sr=Math.sin(roll)
  // Orthographic camera, with the same rotation for the grid, markers and sweep.
  const xx=r*cr*cy,xy=r*(cr*sy*st-sr*ct),xz=r*(cr*sy*ct+sr*st)
  const yx=-r*sr*cy,yy=-r*(sr*sy*st+cr*ct),yz=-r*(sr*sy*ct-cr*st)
  const zx=-sy,zy=cy*st,zz=cy*ct
  const project=([u,v,z])=>[xx*u+xy*v+xz*z,yx*u+yy*v+yz*z,zx*u+zy*v+zz*z]
  const scale=Math.min(1.6,Math.max(.68,r/235))
  ctx.save()
  ctx.translate(x,y)
  ctx.lineCap='round'
  function arc(rad,start,end,color,width){
    ctx.beginPath();ctx.arc(0,0,rad,start,end)
    ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()
  }
  // A circular spectrum analyzer, with a pair of counter-rotating tuning arcs.
  ctx.globalCompositeOperation='lighter'
  glow(ctx,0,0,r*1.42,'#058fb048')
  const spin=beat*tau/32
  for(let p=0;p<4;p++){
    const start=spin+p*tau/4
    arc(r*1.065,start,start+1.26,p%2?a+'88':b+'a8',1.6*scale)
    arc(r*1.083,-start,-start+.38,'#c4fff8bb',scale)
  }
  for(let j=0;j<144;j++){
    const f=Math.abs(j/72-1),angle=j*tau/144+Math.PI*.5
    const power=spectrum?spectrum[Math.round(190**f)]/255:.25+.2*Math.cos(beat*2+j*.36)+kick*.32
    const u=r*Math.cos(angle),v=r*Math.sin(angle),tip=1.105+.09*power+(j%6?0:.027)
    ctx.strokeStyle=j%6? (f>.52?b+'b0':a+'a8'):'#ddfffc'
    ctx.lineWidth=j%6?1:scale*2
    ctx.beginPath();ctx.moveTo(u*1.093,v*1.093);ctx.lineTo(u*tip,v*tip);ctx.stroke()
  }
  ctx.globalCompositeOperation='source-over'
  const glass=ctx.createRadialGradient(-r*.22,-r*.24,.02*r,0,0,r)
  glass.addColorStop(0,'#103369');glass.addColorStop(.55,'#071a42')
  glass.addColorStop(.86,'#100e3e');glass.addColorStop(.975,'#113672');glass.addColorStop(1,'#329cbc')
  ctx.fillStyle=glass;ctx.beginPath();ctx.arc(0,0,r,0,tau);ctx.fill()

  // Batch the near and far segments separately. The far surface stays
  // faintly visible through the glass, even at the edges of the grid.
  const paths=Array.from({length:10},()=>new Path2D())
  for(const {points,pen} of rings){
    let prev=-1,px,py
    for(let i=0;i<points.length;i+=3){
      const u=points[i],v=points[i+1],z=points[i+2]
      const X=xx*u+xy*v+xz*z,Y=yx*u+yy*v+yz*z
      const brush=pen+(zx*u+zy*v+zz*z>0?5:0)
      if(prev!==brush)paths[brush].moveTo(i?px:X,i?py:Y)
      paths[brush].lineTo(X,Y)
      prev=brush;px=X;py=Y
    }
  }
  const colors=[a+'68',a+'ee',b+'7a','#dc91ff','#edffff']
  ctx.globalCompositeOperation='lighter'
  for(let i=0;i<10;i++){
    ctx.globalAlpha=i<5 ? .16 : .78
    ctx.lineWidth=scale*[.82,1.46,.82,1.46,1.94][i%5]
    ctx.strokeStyle=colors[i%5];ctx.stroke(paths[i])
  }
  ctx.globalAlpha=1
  arc(r,0,tau,a+'99',1.3*scale)
  arc(r*1.015,0,tau,'#8ebdff4d',scale)
  // Synthetic moving load, referenced to 50 ohms. Never infer RF data
  // from the PCB layout. The gold trace and readout share the same samples.
  function load(t){
    const theta=t*tau/12
    return [1+.58*Math.cos(theta)+.19*Math.sin(3*theta),
            .97*Math.sin(theta)+.34*Math.sin(2*theta+t*tau/32)]
  }
  let [res,react]=load(beat)
  let prev
  for(let i=96;i>=0;i--){
    const dot=project(smithPoint(...load(beat-i/12)))
    if(prev){
      const f=1-i/97
      ctx.globalAlpha=f*(dot[2]<0 ? .23 : 1)
      ctx.strokeStyle=c;ctx.lineWidth=scale*(.6+f*3)
      ctx.beginPath();ctx.moveTo(prev[0],prev[1]);ctx.lineTo(dot[0],dot[1]);ctx.stroke()
    }
    prev=dot
  }
  ctx.globalAlpha=1
  const [px,py,pz]=prev
  ctx.globalAlpha=pz<0 ? .48 : 1
  glow(ctx,px,py,(20+13*bass)*scale,'#ff8117fa')
  ctx.fillStyle='#fffbdc';ctx.beginPath();ctx.arc(px,py,(4+kick)*scale,0,tau);ctx.fill()
  ctx.beginPath();ctx.arc(px,py,scale*(7+beat%1*13),0,tau)
  ctx.strokeStyle=c;ctx.globalAlpha*=1-beat%1;ctx.lineWidth=1.4;ctx.stroke()
  ctx.globalAlpha=1
  // Invert the camera rotation at the near intersection with the sphere.
  // The two highlighted circles are the actual r and x through the cursor.
  const u=(pointer?.x-x)/r,v=(pointer?.y-y)/r
  const probe=u*u+v*v<=1
  let open=false
  if(probe){
    const depth=Math.sqrt(Math.max(0,1-u*u-v*v))
    const X=(xx*u+yx*v)/r+zx*depth
    const Y=(xy*u+yy*v)/r+zy*depth
    const Z=(xz*u+yz*v)/r+zz*depth
    open=1-X<.0001
    if(!open){
      res=Z/(1-X);react=Y/(1-X)
      for(const [value,real] of [[res,true],[react,false]]){
        const d=1/(1+value*value)
        ctx.beginPath()
        for(let j=0;j<=128;j++){
          const angle=j*tau/128,p=(1+Math.cos(angle))*d,s=Math.sin(angle)*Math.sqrt(d)
          const [cx,cy,cz]=project(real?[1-p,s,value*p]:[1-p,value*p,s])
          if(cz<0||!j)ctx.moveTo(cx,cy)
          else ctx.lineTo(cx,cy)
        }
        ctx.strokeStyle=real?a:b;ctx.lineWidth=2.6*scale;ctx.stroke()
      }
    }
    glow(ctx,u*r,v*r,18*scale,'#27edffce')
    ctx.beginPath();ctx.arc(u*r,v*r,7,0,tau)
    ctx.strokeStyle='#ffffff';ctx.lineWidth=1.5;ctx.stroke()
  }
  ctx.globalCompositeOperation='source-over'
  const size=Math.max(10,Math.min(15,r*.065))
  ctx.font='bold '+size+'px Consolas, monospace'
  ctx.textAlign='center';ctx.textBaseline='middle'
  ctx.lineJoin='round'
  for(const [p,label] of [[[0,0,1],'50 Ω'],[[1,0,0],'∞'],[[-1,0,0],'0'],[[0,1,0],'+j50'],[[0,-1,0],'−j50']]){
    const [u,v,z]=project(p)
    if(z<-.18||r<83)continue
    const tx=u*.87,ty=v*.87+(p[2]?size*1.28:0)
    ctx.strokeStyle='#010923';ctx.lineWidth=4
    ctx.strokeText(label,tx,ty);ctx.fillStyle='#ecffff';ctx.fillText(label,tx,ty)
    ctx.fillRect(u-2,v-2,4,4)
  }
  if(r>=98||probe){
    const gamma=Math.hypot(res-1,react)/Math.hypot(res+1,react)
    const label=open?'OPEN   |Γ| 1.00':(probe?'PROBE':'SIM')+'  Z '+(res*50).toFixed(1)+(react<0?' − j':' + j')+Math.abs(react*50).toFixed(1)+' Ω   |Γ| '+gamma.toFixed(2)
    const baseline=1.22*r+size*.62
    ctx.fillStyle='#030d23e6'
    const textWidth=Math.min(ctx.measureText(label).width,2*Math.min(x,w-x)-16)
    ctx.fillRect(-textWidth/2-7,baseline-size*.8,textWidth+14,size*1.6)
    ctx.fillStyle=probe?a:c;ctx.fillText(label,0,baseline,textWidth)
  }
  ctx.restore()
}

export function nightScene(canvas,overlay){
  const backdrop=document.createElement('canvas')
  const ctx=canvas.getContext('2d'),fx=overlay.getContext('2d')
  const rand=randomSequence()
  const stars=Array.from({length:165},()=>[rand(),rand(),rand(),rand()])
  let sparks=[],lastScene=-1,w=0,h=0,base=0,smith
  function burst(x,y,beat,index){
    const {a,b,c}=scenes[index]
    for(let i=0;i<65;i++){
      const alpha=Math.random()*tau,radius=(.05+.17*Math.random())*Math.min(w,h)
      sparks.push({x,y,t:beat,dx:Math.cos(alpha)*radius,dy:Math.sin(alpha)*radius,
        color:pick([a,b,c,'#fff'],i),life:1.6+Math.random()*1.6})
    }
    sparks=sparks.slice(-520)
  }
  function draw(width,height,index,beat,spectrum,pointer){
    const {a,b,c,floor,smith:isSmith}=scenes[index]
    if(w!==width||h!==height||lastScene!==index){
      lastScene=index;w=width;h=height;base=Math.round(h*(isSmith ? .8 : .66))
      for(const el of [canvas,overlay,backdrop]){el.width=w;el.height=h}
      skyline(backdrop.getContext('2d'),w,base,index)
    }
    ctx.drawImage(backdrop,0,0)
    for(const [x,y,z,p] of stars){
      const u=Math.floor(((x+beat*.00075*z)%1)*w),v=Math.floor(y*base*(isSmith?1:.59))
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
    if(isSmith)smithScene(ctx,w,h,scenes[index],beat,spectrum,smith??=smithGrid(),pointer)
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

