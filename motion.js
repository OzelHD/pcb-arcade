// World units are millimetres on the assembled board. The camera represents
// a 1.6 m eye height at 1:10,000, or ten metres for every millimetre.
export const eye=.16
const standing=.18,low=.088,halfWidth=.026
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b))
const damp=(a,b,k,dt)=>a+(b-a)*(1-Math.exp(-k*dt))
const angle=a=>Math.atan2(Math.sin(a),Math.cos(a))
const degree=Math.PI/180

// Ignore small pointer jitter and give the centre of the stick a finer
// response, while still allowing full travel from the keyboard.
function stickInput(value){
  const amount=clamp((Math.abs(value)-.045)/.955,0,1)
  return Math.sign(value)*amount*(.6+.4*amount)
}

// Index faces in horizontal tiles. At a proposed position, clip the real
// triangles to the player's footprint before testing their vertical spans.
// Both sides of every face count, including vertical walls and undersides.
function collisionIndex(width,depth,base){
  const tile=.48,cols=Math.ceil(width/tile),rows=Math.ceil(depth/tile)
  const column=x=>Math.floor((x+width/2)/tile),row=z=>Math.floor((z+depth/2)/tile)
  const bins=Array.from({length:cols*rows},()=>[])
  const scratch=[new Float64Array(27),new Float64Array(27)]
  function face(v,a,b,c){
    const l=Math.min(v[a],v[b],v[c])-halfWidth,r=Math.max(v[a],v[b],v[c])+halfWidth
    const t=Math.min(v[a+2],v[b+2],v[c+2])-halfWidth,d=Math.max(v[a+2],v[b+2],v[c+2])+halfWidth
    const f={v,a,b,c,l,r,t,d}
    for(let j=Math.max(0,row(t));j<=Math.min(rows-1,row(d));j++){
      for(let i=Math.max(0,column(l));i<=Math.min(cols-1,column(r));i++)bins[j*cols+i].push(f)
    }
  }
  function clip(src,n,dst,axis,bound,sign){
    let end=0
    for(let i=0,j=n-3;i<n;j=i,i+=3){
      const a=(src[j+axis]-bound)*sign,b=(src[i+axis]-bound)*sign
      if((a<0)!==(b<0)){
        const u=a/(a-b)
        for(let k=0;k<3;k++)dst[end++]=src[j+k]+u*(src[i+k]-src[j+k])
      }
      if(b>=0)for(let k=0;k<3;k++)dst[end++]=src[i+k]
    }
    return end
  }
  function space(x,z,y){
    const col=column(x),line=row(z)
    let floor=base,ceiling=Infinity
    if(col<0||col>=cols||line<0||line>=rows)return {floor,ceiling}
    const [p,q]=scratch
    for(const {v,a,b,c,l,r,t,d} of bins[line*cols+col]){
      if(x<l||x>r||z<t||z>d)continue
      for(let k=0;k<3;k++){p[k]=v[a+k];p[k+3]=v[b+k];p[k+6]=v[c+k]}
      let n=clip(p,9,q,0,x-halfWidth,1)
      n=clip(q,n,p,0,x+halfWidth,-1)
      n=clip(p,n,q,2,z-halfWidth,1)
      n=clip(q,n,p,2,z+halfWidth,-1)
      if(!n)continue
      let lo=Infinity,hi=-Infinity
      for(let i=1;i<n;i+=3){lo=Math.min(lo,p[i]);hi=Math.max(hi,p[i])}
      if(hi<=y+1e-7)floor=Math.max(floor,hi)
      else if(lo>y)ceiling=Math.min(ceiling,lo)
      else return {floor:Infinity,ceiling:-Infinity}
    }
    return {floor,ceiling}
  }
  return {face,space}
}

// The overhead map is for navigation, spawn selection and distant
// terrain warnings. Movement uses the separate 3D triangle index.
export function surfaceMap(width,depth,base){
  const collision=collisionIndex(width,depth,base)
  const cell=Math.max(.032,width/1440,depth/1440)
  const nx=Math.ceil(width/cell),nz=Math.ceil(depth/cell)
  const heights=new Float32Array(nx*nz),mask=new Uint8Array(nx*nz)
  const x0=width/2,z0=depth/2
  let peak=base
  function add(position,index,matrix,board=false){
    const m=matrix.elements,v=new Float32Array(position.length),world=new Float64Array(position.length)
    for(let i=0;i<v.length;i+=3){
      const x=position[i],y=position[i+1],z=position[i+2]
      world[i]=x*m[0]+y*m[4]+z*m[8]+m[12]
      world[i+1]=x*m[1]+y*m[5]+z*m[9]+m[13]
      world[i+2]=x*m[2]+y*m[6]+z*m[10]+m[14]
      v[i]=(world[i]+x0)/cell-.5
      v[i+1]=world[i+1]
      v[i+2]=(world[i+2]+z0)/cell-.5
    }
    for(let i=0;i<index.length;i+=3){
      const a=index[i]*3,b=index[i+1]*3,c=index[i+2]*3
      const ay=v[a+1],by=v[b+1],cy=v[c+1]
      if(Math.max(ay,by,cy)<base-.001)continue
      if(!board)collision.face(world,a,b,c)
      const ax=v[a],az=v[a+2],bx=v[b],bz=v[b+2],cx=v[c],cz=v[c+2]
      const ux=bx-ax,uz=bz-az,vx=cx-ax,vz=cz-az,det=ux*vz-uz*vx
      if(Math.abs(det)<1e-9)continue
      const l=Math.max(0,Math.ceil(Math.min(ax,bx,cx))),r=Math.min(nx-1,Math.floor(Math.max(ax,bx,cx)))
      const t=Math.max(0,Math.ceil(Math.min(az,bz,cz))),end=Math.min(nz-1,Math.floor(Math.max(az,bz,cz)))
      for(let z=t;z<=end;z++)for(let x=l;x<=r;x++){
        const u=((x-ax)*vz-(z-az)*vx)/det,w=((z-az)*ux-(x-ax)*uz)/det
        if(u<-.00001||w<-.00001||u+w>1.00001)continue
        const j=z*nx+x,y=ay+u*(by-ay)+w*(cy-ay)
        if(board&&y>=base-.001)mask[j]=1
        if(y>heights[j])heights[j]=y
        if(y>peak)peak=y
      }
    }
  }
  function sample(x,z,air=false){
    const i=Math.floor((x+x0)/cell),k=Math.floor((z+z0)/cell)
    if(i<0||i>=nx||k<0||k>=nz)return air?base:Infinity
    const j=k*nx+i
    return mask[j]||air?Math.max(base,heights[j]):Infinity
  }
  function floor(x,z,air=false){
    const r=halfWidth
    return Math.max(sample(x,z,air),sample(x-r,z-r,air),sample(x+r,z-r,air),
      sample(x-r,z+r,air),sample(x+r,z+r,air))
  }
  // Flood the empty cells reachable from outside. A drill or internal slot
  // has no connection to that region and must never attract the player.
  let exterior,border
  function indexRim(){
    exterior=new Uint8Array(mask.length)
    const queue=new Int32Array(mask.length)
    let count=0
    function visit(i){
      if(mask[i]||exterior[i])return
      exterior[i]=1
      queue[count++]=i
    }
    for(let i=0;i<nx;i++){visit(i);visit(i+(nz-1)*nx)}
    for(let j=0;j<nz;j++){visit(j*nx);visit((j+1)*nx-1)}
    for(let i=0;i<count;i++){
      const k=queue[i]
      if(k%nx)visit(k-1)
      if(k%nx!==nx-1)visit(k+1)
      if(k>=nx)visit(k-nx)
      if(k+nx<mask.length)visit(k+nx)
    }
    border=[]
    for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
      const k=j*nx+i
      if(!mask[k])continue
      const dx=Number(i===nx-1||exterior[k+1])-Number(i===0||exterior[k-1])
      const dz=Number(j===nz-1||exterior[k+nx])-Number(j===0||exterior[k-nx])
      if(dx||dz)border.push({x:(i+.5+dx*.5)*cell-x0,z:(j+.5+dz*.5)*cell-z0,dx,dz})
    }
  }
  function outside(x,z){
    if(!exterior)indexRim()
    const i=Math.floor((x+x0)/cell),j=Math.floor((z+z0)/cell)
    return i<0||j<0||i>=nx||j>=nz||!!exterior[j*nx+i]
  }
  function rim(x,z){
    const r=halfWidth
    if(!outside(x,z)&&!outside(x-r,z-r)&&!outside(x+r,z-r)&&
       !outside(x-r,z+r)&&!outside(x+r,z+r))return null
    let nearest,dist=Infinity
    for(const point of border){
      const d=(point.x-x)**2+(point.z-z)**2
      if(d<dist){nearest=point;dist=d}
    }
    if(!nearest)return null
    // Average the raster steps at a corner to get a smooth outward normal.
    let dx=0,dz=0
    for(const point of border){
      const weight=1-((point.x-nearest.x)**2+(point.z-nearest.z)**2)/.04
      if(weight>0){dx+=weight*point.dx;dz+=weight*point.dz}
    }
    if(Math.hypot(dx,dz)<.001){dx=nearest.dx;dz=nearest.dz}
    const length=Math.hypot(dx,dz)
    return {x:nearest.x,z:nearest.z,nx:dx/length,nz:dz/length,distance:Math.sqrt(dist)}
  }
  // Find an open approach with a view of several packages down the lane.
  function spawn(target){
    let best,score=-Infinity
    const tx=target?.x||0,tz=target?.z||0
    const radius=target?Math.min(14,target.radius+6):Math.hypot(x0,z0)
    for(let i=0;i<1900;i++){
      const a=i*2.399963,r=radius*Math.sqrt(i/1900)
      const x=tx+Math.sin(a)*r,z=tz+Math.cos(a)*r,y=floor(x,z)
      if(!Number.isFinite(y))continue
      if(!best)best={x,y,z,yaw:-a,pitch:0}
      if(y>base+.1)continue
      const yaw=angle(-a+(target?0:1.1*Math.sin(i)))
      let value=target?-Math.abs(r-target.radius-1.6):-.03*r
      let lastDistance=0
      for(const offset of [-.8,-.55,-.27,0,.27,.55,.8]){
        const s=Math.sin(yaw+offset),c=Math.cos(yaw+offset)
        for(let d=.2;d<14;d+=.18){
          const h=sample(x+s*d,z-c*d)-base
          if(h<.15)continue
          if(!isFinite(h))value-=1
          else if(d<.7)value-=7
          else if(target)value-=Math.abs(d-(r-target.radius))*(offset===0?1:.1)
          else{
            // Reward variety across the field of view. Penalize close
            // walls and leave a path down the middle for a running start.
            const middle=Math.abs(offset)<.3
            value+=3-Math.abs(d-(middle?5.8:2.8))*.44
            value-=Math.max(0,h/d-(middle?.37:.9))*7
            if(middle&&d<2.1)value-=6
            if(lastDistance)value+=Math.min(3,Math.abs(lastDistance-d))
            lastDistance=d
          }
          break
        }
      }
      if(value>score){
        score=value
        best={x,y,z,yaw,pitch:target?clamp(Math.atan2(target.y-y-eye,r),-.4,.65):.065}
      }
    }
    if(!best&&target)return spawn()
    if(!best)throw Error('No walkable surface on this board')
    return best
  }
  return {width,depth,base,add,floor,spawn,space:collision.space,outside,rim,indexRim,get peak(){return peak}}
}

// Each route becomes two banks with sloped end caps. The renderer and
// collision sampler share this profile, including the mirrored back side.
export function tracePark(board,center,back,map){
  const segments=[],side=Number(back),base=map.base
  const slope=.76
  function add(x,z,u,v,width){
    const len=Math.hypot(u-x,v-z)
    if(len<1e-6)return
    const dx=(u-x)/len,dz=(v-z)/len*(back?-1:1)
    x-=center.x*1000;z=(z-center.z*1000)*(back?-1:1)
    const w=clamp(width*.92+.15,.245,.78)
    segments.push({x,z,dx,dz,len,w,h:w*slope})
  }
  for(const [layer,...args] of board.tracks||[])if(layer===side)add(...args)
  for(const [layer,width,x,z,r,a,b,negative] of board.arcs||[]){
    if(layer!==side)continue
    let span=b-a
    if(negative&&span>0)span-=2*Math.PI
    if(!negative&&span<0)span+=2*Math.PI
    const n=Math.max(2,Math.ceil(Math.abs(span)*Math.max(9,Math.sqrt(r/.02))))
    const at=i=>[x+r*Math.cos(a+span*i/n),z+r*Math.sin(a+span*i/n)]
    for(let i=0;i<n;i++)add(...at(i),...at(i+1),width)
  }
  segments.sort((a,b)=>b.len-a.len)
  function sample(x,z){
    let y=base,gx=0,gz=0
    for(const s of segments){
      const a=x-s.x,b=z-s.z,along=a*s.dx+b*s.dz
      if(along < -s.w||along>s.len+s.w)continue
      const across=b*s.dx-a*s.dz,end=Math.max(0,-along,along-s.len)
      const height=base+s.h-slope*(Math.abs(across)+end)
      if(height<=y)continue
      const bank=-slope*Math.sign(across),cap=along<0?slope:along>s.len?-slope:0
      y=height;gx=cap*s.dx-bank*s.dz;gz=cap*s.dz+bank*s.dx
    }
    return {y,gx,gz}
  }
  // During Surf the components are holograms. Only the board boundary
  // and the same banks used by the rendering pass constrain movement.
  let start=null,best=0
  for(const s of segments){
    if(s.len<=best)break
    const steps=Math.ceil(s.len/.14)
    let run=0
    for(let i=0;i<steps;i++){
      const u=(i+.5)*s.len/steps
      const x=s.x+s.dx*u-s.dz*s.w*.22,z=s.z+s.dz*u+s.dx*s.w*.22
      if(!isFinite(map.floor(x,z))){
        run=0;continue
      }
      run++
      const distance=run*s.len/steps
      if(distance<=best)continue
      best=distance
      const offset=(run-1)*s.len/steps*.87
      const px=x-s.dx*offset,pz=z-s.dz*offset
      start=isFinite(map.floor(px,pz))
        ?{x:px,z:pz,y:sample(px,pz).y,yaw:Math.atan2(s.dx,-s.dz)}
        :{x,y:sample(x,z).y,z,yaw:Math.atan2(-s.dx,s.dz)}
    }
  }
  const contains=(x,z)=>!map.outside(x,z)
  return {segments,sample,start,base,contains}
}

export function pilot(map,park,opposite){
  const p={flying:false}
  const open={floor:map.base,ceiling:Infinity}
  function reset(target){
    Object.assign(p,map.spawn(target),{flying:false,roll:0,speed:0,vx:0,vy:0,vz:0,stride:0,
      airborne:false,short:false,clearance:Infinity,barrel:null,spin:0,loop:null,loopAngle:0,surfing:false,
      hops:0,slide:0,landTime:1,jumpBuffer:0,run:0,flip:null,falling:false,trick:null,tumble:0})
    p.y=map.space(p.x,p.z,Infinity).floor
  }
  reset()
  function fly(on,aim=true){
    if(p.flip)return
    p.hops=p.slide=p.jumpBuffer=0
    if(p.surfing){
      p.surfing=false
      p.airborne=true
      p.vx=p.vy=p.vz=p.speed=p.roll=0
      // We may be inside a hologram when switching the real solids back on.
      if(!isFinite(map.floor(p.x,p.z))){p.x=p.safeX;p.z=p.safeZ}
      p.y=Math.max(p.y,map.space(p.x,p.z,Infinity).floor)
      p.clearance=map.space(p.x,p.z,p.y+.0001).ceiling-p.y
      p.short=p.riding=false
    }
    if(on===p.flying)return
    p.flying=on
    p.vx=p.vz=p.roll=p.spin=0
    p.barrel=p.loop=p.trick=null;p.loopAngle=p.tumble=0
    if(on){
      p.falling=false
      Object.assign(p,{speed:2.5,vy:2.6,pitch:0,aim,aimYaw:p.yaw,aimPitch:0,throttle:.65,power:.65,repeat:0,
        returning:false,edge:false,rudder:0,flaps:0,gear:false,grounded:false,
        brake:false,burner:false,manual:0,assist:1,held:false,scan:0,stall:false,blocked:false})
    }else{
      if(opposite&&map.outside(p.x,p.z)){
        p.falling=p.airborne=true
        p.vx=Math.sin(p.yaw)*p.speed
        p.vz=-Math.cos(p.yaw)*p.speed
        p.vy=Math.min(0,p.vy)
        return
      }
      // Aim for the nearest legal landing site, even above a cutout.
      if(!isFinite(map.floor(p.x,p.z))){
        p.x=clamp(p.x,-map.width/2+.12,map.width/2-.12)
        p.z=clamp(p.z,-map.depth/2+.12,map.depth/2-.12)
        for(let i=1;i<=4000;i++){
          const r=Math.sqrt(i)*.12,a=i*2.399963
          const x=p.x+r*Math.sin(a),z=p.z+r*Math.cos(a)
          if(isFinite(map.floor(x,z))){p.x=x;p.z=z;break}
        }
        if(!isFinite(map.floor(p.x,p.z)))return reset()
        p.y=Math.max(p.y,map.space(p.x,p.z,Infinity).floor)
      }
      const room=map.space(p.x,p.z,p.y+.001)
      if(!Number.isFinite(room.floor))return reset()
      p.y=Math.max(p.y,room.floor)
      p.short=room.ceiling-p.y<standing
      p.airborne=true;p.speed=0;p.vy=Math.min(0,p.vy);p.pitch=clamp(p.pitch,-.6,.4)
    }
  }
  function surf(){
    if(p.flip||!park?.start)return false
    Object.assign(p,park.start,{surfing:true,flying:false,short:false,airborne:false,
      ready:true,falling:false,pitch:-.21,safeX:park.start.x,safeZ:park.start.z,
      vx:0,vy:0,vz:0,speed:0,roll:0,spin:0,barrel:null,loop:null,loopAngle:0,
      slide:0,hops:0,landTime:1,jumpBuffer:0,run:0,riding:true,clearance:Infinity,trick:null,tumble:0})
    return true
  }
  function look(dx,dy){
    if(p.flying&&p.aim){
      if(!dx&&!dy)return
      interrupt()
      if(dx)p.held=false
      const delta=angle(p.aimYaw-p.yaw)+dx
      p.aimYaw=angle(p.yaw+clamp(delta,-1.55,1.55))
      p.aimPitch=clamp(p.aimPitch+dy,-65*degree,65*degree)
      return
    }
    p.yaw+=dx
    const limit=p.flying?1.03:1.47
    p.pitch=clamp(p.pitch+dy,-limit,limit)
  }
  // Unfold travel at the rim into two directions. Motion parallel to the
  // edge continues unchanged. Only the outward component bends around it.
  function catchEdge(rim,vx,vz){
    const {x,z,nx,nz,distance}=rim
    const normal=vx*nx+vz*nz,tangent=vz*nx-vx*nz
    if(p.flying&&normal<-.01)return false
    const pace=Math.max(.35,Math.hypot(normal,p.vy))
    const length=Math.PI*.5*(map.base+p.y)+(p.flying?0:distance)
    const duration=clamp(length/pace,1.14,3.15)
    const drift=tangent*duration
    const next=opposite.map
    // Preserve the pilot's distance from the board on a wide dive.
    // Ground travel follows the rim, shortening drift only at a corner.
    let u=p.x-nz*drift,v=p.z+nx*drift
    if(!p.flying){
      let supported=false
      for(let i=0;i<=24&&!supported;i++){
        const offset=drift*(1-i/24)
        for(const inset of [.075,.15,.28,.55]){
          u=x-nx*inset-nz*offset;v=z-nz*inset+nx*offset
          if(isFinite(next.floor(u,-v))){supported=true;break}
        }
      }
      if(!supported)return false
    }
    const floor=p.surfing?opposite.park.sample(u,-v).y:next.space(u,-v,Infinity).floor
    const height=p.flying?Math.max(floor+.24,p.y):floor
    p.flip={nx,nz,x:p.x,y:p.y,z:p.z,time:0,theta:0,duration,
      endX:u,endY:height,endZ:v,drift,travel:normal*duration,
      entrySpeed:p.speed,vertical:clamp(p.vy*duration,-1.6*p.y,4),turn:angle(2*Math.atan2(nx,nz)),
      vx:vx-2*normal*nx,vz:-(vz-2*normal*nz)}
    p.falling=p.grounded=p.returning=p.riding=false
    p.airborne=true;p.clearance=Infinity;p.slide=0
    return true
  }
  function aroundEdge(dt,k){
    const f=p.flip,{nx,nz}=f
    if(!p.flying)look(k.turn*dt*1.8,k.look*dt*1.45)
    else if(p.aim){
      look(k.turn*dt*1.18,k.look*dt*.86)
      p.yaw=angle(p.yaw+clamp(angle(p.aimYaw-p.yaw)*6,-1.38,1.38)*dt)
      p.pitch=damp(p.pitch,p.aimPitch,8,dt)
    }
    else look(k.turn*dt,k.look*dt*.9)
    const t=Math.min(1,(f.time+=dt)/f.duration)
    // The curve matches velocity and zero acceleration at both seams.
    // Its tangent runs outwards at entry and inwards at exit. The local
    // up vector starts and finishes turning at zero angular velocity.
    f.theta=Math.PI*t*t*(3-2*t)
    const q=t*t*t*(10+t*(-15+6*t))
    const bend=f.travel*t*(1-2*t*t+t*t*t)
    const clearance=Math.max(0,map.base*.76-f.travel*.3125)
    const outward=bend+clearance*(4*t*(1-t))**3
    const slide=f.drift*(t-q)
    const x=f.x+(f.endX-f.x)*q+nx*outward-nz*slide
    const z=f.z+(f.endZ-f.z)*q+nz*outward+nx*slide
    const y=f.y-(f.y+f.endY)*q+f.vertical*t*(1-t)**3*(1+3*t)
    if(!p.flying){
      p.speed=Math.hypot(x-p.x,z-p.z,y-p.y)/dt
      p.run+=p.speed*dt
    }
    p.x=x;p.z=z;p.y=y
    if(t<1)return

    // Parallel transport the view and velocity around the edge, then
    // express them in the same coordinates as a manual Front/Back switch.
    const from={map,park}
    map=opposite.map;park=opposite.park;opposite=from
    p.yaw=angle(p.yaw+f.turn)
    p.x=f.endX;p.z=-f.endZ;p.y=f.endY
    p.safeX=p.x;p.safeZ=p.z
    p.vx=f.vx;p.vz=f.vz;p.vy=0
    p.flip=null;p.outside=p.edge=false
    p.airborne=p.flying
    if(p.flying){
      p.aimYaw=angle(p.aimYaw+f.turn)
      p.scan=0;p.blocked=false
      if(f.queued)command(f.queued.code,f.queued.shift)
    }else p.speed=Math.hypot(p.vx,p.vz)
  }
  function walk(dt,k){
    look(k.turn*dt*1.8,k.look*dt*1.45)
    const s=Math.sin(p.yaw),c=Math.cos(p.yaw)
    const room=p.surfing||p.falling?open:map.space(p.x,p.z,p.y+.0001)
    if(p.surfing&&p.ready){
      if(!k.drive&&!k.steer&&!k.up&&!k.fast&&!p.trick)return
      p.ready=false
      if(k.drive>=0){p.vx=s*2.7;p.vz=-c*2.7}
    }
    const crouch=!!k.crouch
    p.short=crouch||room.ceiling-p.y<standing
    const height=p.short?low:standing
    const speed=Math.hypot(p.vx,p.vz)
    const input=Math.max(1,Math.hypot(k.drive,k.steer))
    const dx=(s*k.drive+c*k.steer)/input,dz=(-c*k.drive+s*k.steer)/input
    p.jumpBuffer=k.up?.115:Math.max(0,p.jumpBuffer-dt)
    p.landTime+=dt
    p.slide=Math.max(0,p.slide-dt)
    if(!crouch||p.airborne||speed<.3)p.slide=0
    else if(!p.slide&&speed>.58&&(!p.crouched||p.landTime<.09))p.slide=.48
    p.crouched=crouch
    const slidingOut=p.slide&&p.landTime<.078
    if(!p.airborne&&!slidingOut&&p.jumpBuffer>0&&room.ceiling-p.y>height+.01){
      const chained=p.landTime<.18&&speed>.3
      const launch=chained?(crouch?1.2:1.07):p.slide?1.12:1
      p.hops=chained?p.hops+1:1
      p.vx*=launch;p.vz*=launch
      p.vy=Math.max(0,p.vy)+(p.surfing?1.52:p.trick?1.34:1.16)
      p.airborne=true;p.slide=p.jumpBuffer=0
    }
    if(!p.airborne&&p.landTime>.18)p.hops=0
    if(p.surfing||p.slide||p.airborne){
      // Limit acceleration along the wish direction only. Turning while
      // strafing adds speed without discarding sideways momentum.
      const drag=p.slide?.32:p.airborne?.024:p.riding?.065:1.22
      const decay=Math.exp(-drag*dt)
      p.vx*=decay;p.vz*=decay
      const wish=p.surfing?(k.fast?6.5:3.4):k.fast?1.35:.48
      const accel=p.surfing?(p.airborne?3.8:7.5):p.slide?1.6:2.7
      const add=clamp(wish-p.vx*dx-p.vz*dz,0,dt*accel)
      p.vx+=dx*add;p.vz+=dz*add
      const limit=Math.max(1,Math.hypot(p.vx,p.vz)/(p.surfing?8:3.8))
      p.vx/=limit;p.vz/=limit
    }else{
      const rate=p.short?.25:k.fast?1.35:.36
      p.vx=damp(p.vx,dx*rate,14,dt)
      p.vz=damp(p.vz,dz*rate,14,dt)
    }
    p.vy-=3.1*dt
    const step=p.airborne?.003:p.short?.04:.079
    const x=p.x+p.vx*dt,z=p.z+p.vz*dt
    const oldX=p.x,oldZ=p.z
    if(opposite&&!isFinite(map.floor(x,z))){
      // Blend a jump's vertical velocity into the arc before a boosted
      // rider can overshoot the rim and need a long return trip.
      const edge=map.rim(x,z)
      if(edge){
        const descending=p.vy<=0&&(p.y<=map.base+.85||edge.distance>.65)
        if((descending||p.surfing&&edge.distance>.45)&&catchEdge(edge,p.vx,p.vz))return
        p.falling=p.airborne=true
        p.x=x;p.z=z;p.y+=p.vy*dt;p.riding=false;p.clearance=Infinity
        p.speed=Math.hypot(p.vx,p.vz);p.run+=p.speed*dt
        return
      }
    }
    p.falling=false
    // Resolve axes separately so the player slides along the sides of chips.
    let gap=room
    function move(x,z){
      if(p.surfing?!park.contains(x,z):!isFinite(map.floor(x,z)))return
      const place=p.surfing?open:map.space(x,z,p.y+step)
      const ramp=p.surfing?park.sample(x,z).y:map.base
      const feet=Math.max(place.floor,p.y,ramp)
      if(feet+height>Math.min(gap.ceiling,place.ceiling))return
      p.x=x;p.z=z;p.y=Math.max(place.floor,p.y)
      gap=place
    }
    if(p.x!==x)move(x,p.z)
    if(p.z!==z)move(p.x,z)
    if(p.x!==x)p.vx=0
    if(p.z!==z)p.vz=0
    if(p.surfing&&isFinite(map.floor(p.x,p.z))){p.safeX=p.x;p.safeZ=p.z}
    p.y+=p.vy*dt
    if(p.y+height>gap.ceiling){p.y=gap.ceiling-height;p.vy=0}
    const ramp=p.surfing?park.sample(p.x,p.z):null
    const floor=ramp?Math.max(ramp.y,gap.floor):gap.floor
    p.riding=!!ramp&&ramp.y>gap.floor&&p.y<=floor+.00001
    if(p.airborne&&p.y<=floor+.00001)p.landTime=0
    p.airborne=p.y>floor+.00001
    if(!p.airborne){
      p.y=floor
      if(p.riding){
        // Project onto the contact plane. Gravity pulls you down the bank,
        // and climbing the opposite face can launch you over its crest.
        const {gx,gz}=ramp
        const impulse=Math.max(0,(gx*p.vx+gz*p.vz-p.vy)/(1+gx*gx+gz*gz))
        p.vx-=impulse*gx;p.vz-=impulse*gz;p.vy+=impulse
      }else p.vy=0
    }
    p.clearance=gap.ceiling-p.y
    p.speed=Math.hypot(p.x-oldX,p.z-oldZ)/dt
    if(!p.airborne)p.stride+=p.speed*dt*15
    p.run+=p.speed*dt
    const bank=p.riding?.25*(ramp.gx*c+ramp.gz*s):0
    p.roll=damp(p.roll,bank-k.steer*(p.surfing?.07:.022),7,dt)
  }
  function interrupt(){
    p.manual=.38
    p.assist=0
    p.returning=false
  }
  function command(code,shift=false){
    if(code==='KeyO'&&!p.flying&&!p.flip&&!p.trick){
      if(!p.surfing&&map.space(p.x,p.z,p.y+.0001).ceiling-p.y<standing+.05)return
      if(!p.airborne)p.jumpBuffer=.18
      p.trick={direction:shift?-1:1,time:0,duration:p.surfing?.9:.78}
    }
    if(!p.flying)return
    if(p.flip&&(code==='KeyE'||code==='KeyO')){p.flip.queued={code,shift};return}
    if(code==='KeyJ'){
      p.aim=!p.aim
      p.held=false
      p.aimPitch=p.pitch;p.aimYaw=p.yaw
      interrupt()
    }
    if(code==='KeyH'&&!p.grounded&&!p.barrel&&!p.loop){
      p.returning=!p.returning
      if(p.returning)p.aimPitch=0
      p.held=false
      p.manual=0
    }
    if(code==='KeyV'){
      p.held=!p.held
      p.aimPitch=p.pitch;p.aimYaw=p.yaw
      interrupt()
    }
    if(code==='KeyE'&&!p.grounded&&!p.barrel&&!p.loop){
      interrupt()
      p.barrel={time:0,direction:shift?-1:1,radius:clamp(p.speed*.16,.21,.74)}
    }
    if(code==='KeyO'&&!p.grounded&&!p.barrel&&!p.loop){
      interrupt()
      const direction=shift?-1:1,duration=2.32
      const radius=clamp(p.speed*duration/(2*Math.PI),.54,2.5)
      // A forward loop needs space below the pilot. Build just enough
      // height before pitching down, particularly after a low takeoff.
      const drop=radius*(1-direction*Math.cos(p.pitch))
      const lift=Math.max(0,map.base+.08+drop-p.y)
      p.loop={time:0,direction,radius,duration,lift,lead:lift?Math.max(.36,lift/2.8):0}
    }
    if(code==='Tab')p.burner=!p.burner
    if(code==='KeyB')p.brake=!p.brake
    if(code==='KeyG')p.gear=!p.gear
    if(code==='KeyF')p.flaps=p.flaps?0:1
    if(code==='KeyS')p.flaps=Math.min(1,p.flaps+.25)
    if(code==='KeyW')p.flaps=Math.max(0,p.flaps-.25)
    if(code==='KeyQ'||code==='KeyA'){
      p.throttle=clamp(p.throttle+(code==='KeyQ'?.05:-.05),0,1)
      p.repeat=.28
    }
  }

  // Predict a flare if the stick is neutral. Ignore a high roof if there
  // is a channel ahead at our current height, and keep gear-down approaches
  // manual. This advisory is separate from the actual collision checks.
  function guidance(s,c,horizontal,height){
    let cruise=horizontal,roof=map.base
    for(let d=.045;d<horizontal*1.35+.13;d+=.044){
      const x=p.x+s*d,z=p.z-c*d
      let h=map.floor(x,z,true)
      if(h>p.y){
        const passage=map.space(x,z,p.y+height/2)
        if(passage.floor<=p.y&&passage.ceiling>=p.y+height)h=passage.floor
      }
      const gap=h+.24-p.y
      if(gap>0)cruise=Math.min(cruise,d/(gap/3.5+.07))
      roof=Math.max(roof,h)
    }
    p.cruise=cruise;p.roof=roof
  }

  function glide(dt,k){
    const height=p.short?low:standing
    p.repeat-=dt
    if(k.power&&p.repeat<=0){
      command(k.power>0?'KeyQ':'KeyA')
      p.repeat=.095
    }
    const pitchInput=stickInput(k.look),rollInput=stickInput(k.turn)
    if(p.aim&&(k.turn||k.look))look(k.turn*dt*1.18,k.look*dt*.86)
    p.rudder=damp(p.rudder,k.rudder||0,8,dt)
    // Cancel guidance even inside the stick dead zone. Never trim one
    // axis while the pilot is working the other.
    if(k.look||k.turn||k.rudder||p.barrel||p.loop||p.held)interrupt()
    else if(p.manual>0)p.manual=Math.max(0,p.manual-dt)
    else p.assist=damp(p.assist,1,2.3,dt)

    // The engine spools toward a held throttle setting. Drag increases
    // with airspeed squared and with deployed gear, flaps and speed brake.
    p.power=damp(p.power,p.throttle*(p.burner?1.95:1),2.8,dt)
    const drag=.055+.045*p.flaps+.026*Number(p.gear)+.19*Number(p.brake)
    const load=p.speed/(2.15-.55*p.flaps)
    const authority=clamp(load*load,.14,1)
    p.stall=load<1&&!p.grounded
    const acceleration=p.power*1.35-.12-drag*p.speed**2-(p.aim?.58:2.45)*Math.sin(p.pitch)
    if(!p.loop)p.speed=clamp(p.speed+dt*acceleration,p.grounded?0:.3,9)

    const limitX=map.width/2,limitZ=map.depth/2
    const s=Math.sin(p.yaw),c=Math.cos(p.yaw),horizontal=p.speed*Math.cos(p.pitch)
    // The perimeter is a warning only. H makes one gentle turn toward the
    // centre, ending on alignment or as soon as the pilot takes the stick.
    const ahead=horizontal*1.2
    p.outside=Math.abs(p.x)>limitX||Math.abs(p.z)>limitZ
    p.edge=p.outside||(p.x*s>0&&Math.abs(p.x+s*ahead)>=limitX)||
           (p.z*c<0&&Math.abs(p.z-c*ahead)>=limitZ)
    const home=angle(Math.atan2(-p.x,p.z)-p.yaw)
    if(p.grounded||Math.abs(home)<3*degree||Math.hypot(p.x,p.z)<1)p.returning=false
    const pull=pitchInput*authority
    if(p.aim){
      // A mouse displacement specifies a direction in space, never a
      // persistent turn rate. Follow the shortest arc without overshoot.
      const rate=authority*1.1+.28
      const error=p.returning?home:angle(p.aimYaw-p.yaw)
      const turn=p.held?-Math.sin(p.roll)*1.23:clamp(error*6,-rate,rate)
      const slip=p.rudder*.36*dt
      p.yaw=angle(p.yaw+turn*dt+slip)
      p.aimYaw=p.returning||p.held?p.yaw:angle(p.aimYaw+slip)
      if(!p.held)p.roll=damp(p.roll,-turn*.32,5.8,dt)
      p.pitch=damp(p.pitch,p.aimPitch,4+authority*4,dt)
    }else{
      // Manual stick mode integrates bank and pitch independently.
      if(p.returning)p.roll=damp(p.roll,-clamp(home*2.2,-.86,.86)*26*degree,4.6,dt)
      else if(rollInput)p.roll=clamp(p.roll-rollInput*authority*dt*72*degree,-26*degree,26*degree)
      else p.roll=damp(p.roll,0,3.1*p.assist,dt)
      const yawRate=clamp(-Math.sin(p.roll)*1.23+p.rudder*.32,-36*degree,36*degree)
      p.yaw=angle(p.yaw+dt*yawRate)
      if(pitchInput)p.pitch=clamp(p.pitch+pull*dt*53*degree,-32*degree,32*degree)
      else p.pitch=damp(p.pitch,-21*degree*(1-authority),2.8*p.assist,dt)
    }
    let climb=p.speed*Math.sin(p.pitch)-2.2*(1-authority)
    if(!p.aim)climb+=.16*p.flaps-.58*(1-Math.cos(p.roll))
    let cruise=horizontal
    const room=map.space(p.x,p.z,p.y+height*.5)
    if(p.assist>0&&!p.gear&&!p.stall&&(!p.aim||Math.abs(p.aimPitch)<.008)){
      p.scan-=dt
      if(p.scan<=0){
        guidance(s,c,horizontal,height)
        p.scan=.045
      }
      cruise+=p.assist*(Math.min(horizontal,p.cruise)-cruise)
      const desired=Math.min(Math.max(room.floor,p.roof)+1.7,room.ceiling-height-.06)
      const flare=Math.max(climb,Math.min(4.6,(desired-p.y)*2))
      climb+=p.assist*((!p.aim&&p.y>desired+.5?Math.min(flare,-.55):flare)-climb)
    }else p.scan=0
    if(p.y>map.peak+Math.max(map.width,map.depth)*.65){
      climb=Math.min(climb,0)
    }
    if(p.returning)cruise*=clamp(Math.cos(home),.15,1)
    if(p.grounded){
      p.roll=0
      if(p.brake)p.speed=Math.max(0,p.speed-3*dt)
      if(load>1&&(p.aim?p.aimPitch>.045:pull>.12))p.grounded=false
      else{climb=0;p.pitch=0}
    }
    // Roll about a point above the flight path. Integrate the helical
    // displacement through the same collision checks as normal flight.
    let lateral=0,rise=0
    if(p.barrel){
      const b=p.barrel,t=Math.min(1,(b.time+=dt)/1.65)
      const spin=-b.direction*2*Math.PI*t*t*(3-2*t)
      lateral=b.radius*(Math.sin(p.spin)-Math.sin(spin))
      rise=b.radius*(Math.cos(p.spin)-Math.cos(spin))
      p.spin=spin
      if(t===1){p.spin=0;p.barrel=null}
    }
    // Integrate a vertical circle in the current heading plane. The nose
    // and the tangent of the path use the same unwrapped pitch, even when
    // inverted. Pilot steering and the collision sweep remain active.
    if(p.loop){
      const l=p.loop,previous=l.time
      l.time+=dt
      const t=clamp((l.time-l.lead)/l.duration,0,1)
      const phase=2*Math.PI*t
      const next=l.direction*phase+.22*Math.sin(phase)
      const a=p.pitch+p.loopAngle,b=p.pitch+next,r=l.direction*l.radius
      const ramp=time=>l.lead?(1-Math.cos(Math.PI*Math.min(1,time/l.lead)))*.5:0
      cruise=r*(Math.sin(b)-Math.sin(a))/dt
      p.vy=(r*(Math.cos(a)-Math.cos(b))+l.lift*(ramp(l.time)-ramp(previous)))/dt
      p.loopAngle=next
      if(t>=1){
        p.loopAngle=0;p.loop=null
        p.vy=p.speed*Math.sin(p.pitch)
      }
    }else p.vy=damp(p.vy,climb,p.aim?8:4.5,dt)
    // High or level passes remain free flight. A low dive past the
    // outline is captured only after any deliberate roll has finished.
    if(opposite&&!p.grounded&&!p.barrel&&!p.loop&&p.vy<-.035&&p.y<=map.base+.85&&
       !isFinite(map.floor(p.x,p.z))){
      const edge=map.rim(p.x,p.z)
      if(edge&&catchEdge(edge,s*horizontal,-c*horizontal))return
    }
    p.y=clamp(p.y+p.vy*dt+rise,room.floor,room.ceiling-height)
    if(p.y<=room.floor&&p.vy<=0){
      p.vy=0
      if(p.gear&&!p.barrel&&!p.loop&&!p.outside)p.grounded=true
    }else if(p.y+height>=room.ceiling-.000001&&p.vy>0)p.vy=0
    // Allow a circuit around the board without hitting an invisible wall
    // at the outline. Ground movement stays on the PCB.
    const margin=p.grounded?-.04:Math.max(map.width,map.depth)*.65
    const x=clamp(p.x+s*cruise*dt+c*lateral,-limitX-margin,limitX+margin)
    const z=clamp(p.z-c*cruise*dt+s*lateral,-limitZ-margin,limitZ+margin)
    function moveTo(x,z){
      const next=map.space(x,z,p.y+height*.5)
      const feet=Math.max(p.y,next.floor)
      if(feet>p.y+(p.grounded?.079:.002)||feet+height>next.ceiling)return false
      p.x=x;p.z=z;p.y=feet;p.clearance=next.ceiling-feet
      return true
    }
    p.blocked=!moveTo(x,z)
    if(p.blocked){
      // A glancing hit only blocks the normal component of travel. Avoid
      // repeated impact braking below stall speed while against a wall.
      p.clearance=room.ceiling-p.y
      if(x!==p.x)moveTo(x,p.z)
      if(z!==p.z)moveTo(p.x,z)
      if(p.grounded)p.speed=Math.max(0,p.speed-dt*3)
      else if(p.speed>2.3)p.speed=Math.max(2.3,p.speed-dt*1.4)
      if(p.assist&&!p.gear&&(!p.aim||Math.abs(p.aimPitch)<.008))p.vy=Math.max(1.6*p.assist,p.vy)
    }
    p.stride+=dt*7
  }
  function advance(seconds,keys){
    // Short steps also keep collisions stable on slower GPUs.
    const n=Math.ceil(seconds/(p.flying||p.surfing?.002:.008))
    for(let i=0;i<n;i++){
      const dt=seconds/n
      const step=p.flip?aroundEdge:p.flying?glide:walk
      step(dt,keys)
      if(p.trick){
        const t=Math.min(1,(p.trick.time+=dt)/p.trick.duration)
        p.tumble=p.trick.direction*2*Math.PI*t*t*(3-2*t)
        if(t===1){p.tumble=0;p.trick=null}
      }
    }
  }
  return {p,advance,look,fly,surf,reset,command,interrupt,get map(){return map}}
}
