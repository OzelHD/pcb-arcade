import * as T from './three.module.js'

// KiCad stores model references, not STEP geometry, in a board file. Construct
// packages over the actual pads when no companion KiCad GLB is available.
const box=new T.BoxGeometry(1,1,1),round=new T.CylinderGeometry(.5,.5,1,16)
const black=0x272832,tin=0xb7bcc3,gold=0xe4aa38
const material=(color,metalness=0)=>new T.MeshStandardMaterial({color,metalness,side:T.DoubleSide,roughness:metalness?.31:.68})
function mesh(geometry,mat,kind){
  if(!geometry.index){
    const idx=Uint32Array.from({length:geometry.attributes.position.count},(_,i)=>i)
    geometry.setIndex(new T.BufferAttribute(idx,1))
  }
  const m=new T.Mesh(geometry,mat)
  m.userData.kind=kind
  return m
}
// Combine shapes by finish within a component. The resulting triangles are
// shared by collision detection, picking, the rasterizer and the ray tracer.
function batch(parent,kind){
  const buckets=new Map()
  function block(mat,x,y,z,w,h,d,angle=0,geometry=box){
    if(!buckets.has(mat))buckets.set(mat,{pos:[],norm:[],idx:[]})
    const {pos,norm,idx}=buckets.get(mat),start=pos.length/3
    const {position:p,normal:n}=geometry.attributes
    const s=Math.sin(angle),c=Math.cos(angle)
    for(let i=0;i<p.count;i++){
      const a=p.getX(i)*w,b=p.getZ(i)*d
      pos.push((x+c*a+s*b)/1000,y/1000+p.getY(i)*h/1000,(z-s*a+c*b)/1000)
      norm.push(c*n.getX(i)+s*n.getZ(i),n.getY(i),c*n.getZ(i)-s*n.getX(i))
    }
    for(const i of geometry.index.array)idx.push(i+start)
  }
  block.finish=()=>{
    for(const [mat,{pos,norm,idx}] of buckets){
      const g=new T.BufferGeometry()
      g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
      g.setAttribute('normal',new T.Float32BufferAttribute(norm,3))
      g.setIndex(idx)
      parent.add(mesh(g,mat,kind))
    }
  }
  return block
}
function substrate(b){
  const loops=b.outlines.map(path=>path.map(([x,z])=>new T.Vector2(x,-z)))
  loops.sort((a,c)=>Math.abs(T.ShapeUtils.area(c))-Math.abs(T.ShapeUtils.area(a)))
  const shapes=[]
  for(const loop of loops){
    const x=loop[0].x,y=loop[0].y
    const shell=shapes.find(shape=>{
      const a=shape.getPoints()
      let inside=false
      for(let i=0,j=a.length-1;i<a.length;j=i++){
        const p=a[i],q=a[j]
        if((p.y>y)!==(q.y>y)&&x<(q.x-p.x)*(y-p.y)/(q.y-p.y)+p.x)inside=!inside
      }
      return inside
    })
    if(shell)shell.holes.push(new T.Path(loop))
    else shapes.push(new T.Shape(loop))
  }
  const g=new T.ExtrudeGeometry(shapes,{depth:b.thickness,bevelEnabled:false,steps:1})
  g.rotateX(-Math.PI/2).translate(0,-b.thickness/2,0).scale(.001,.001,.001)
  return mesh(g,material(0xffffff),'board')
}
export function buildPackages(b){
  const base=new T.Group()
  base.name='=> layout'
  base.add(substrate(b))
  const all=[base],pad=batch(base,'pad'),copper=material(0xffc34a,.56)
  const palette=new Map()
  const finish=c=>{
    if(!palette.has(c))palette.set(c,material(c,(c===tin||c===gold) ? .55 : .04))
    return palette.get(c)
  }
  const slab=b.thickness/2
  for(const part of b.packages){
    const {ref,x,z,pads,back,angle,footprint}=part
    const name=footprint+' '+part.value
    const sign=back?-1:1
    for(const p of pads){
      if(!p.plated)continue
      for(const side of p.both?[1,-1]:[p.back?-1:1]){
        pad(copper,p.x,side*(slab+.019),p.z,p.w,.038,p.h,p.angle,/^(circle|oval)$/.test(p.shape)?round:box)
      }
    }
    if(!ref||!pads.some(p=>p.plated)||/mountinghole|fiducial|testpoint|solderjumper/i.test(footprint))continue
    const group=new T.Group()
    group.name=ref
    group.position.set(x/1000,sign*(slab+.038)/1000,z/1000)
    group.rotation.y=angle
    const partBox=batch(group,'part')
    const body=(col,u,y,v,w,h,d,g=box)=>partBox(finish(col),u,sign*(y+h/2),v,w,h,d,0,g)
    const bounds=[Infinity,Infinity,-Infinity,-Infinity]
    for(const p of pads){
      const c=Math.abs(Math.cos(angle-p.angle)),s=Math.abs(Math.sin(angle-p.angle))
      const w=(c*p.w+s*p.h)/2,h=(s*p.w+c*p.h)/2
      bounds[0]=Math.min(bounds[0],p.u-w);bounds[1]=Math.min(bounds[1],p.v-h)
      bounds[2]=Math.max(bounds[2],p.u+w);bounds[3]=Math.max(bounds[3],p.v+h)
    }
    const [l,t,r,d]=bounds,cx=(l+r)/2,cz=(t+d)/2
    const w=r-l,h=d-t
    if(pads.length===2&&!pads[0].hole){
      const horizontal=Math.abs(pads[0].u-pads[1].u)>Math.abs(pads[0].v-pads[1].v)
      const length=horizontal?w:h,depth=horizontal?h:w
      const cap=/^C\d/.test(ref),led=/LED/i.test(name)
      const height=Math.min(2.3,depth*(cap?.78:.43))
      const lump=(color,offset,width,zHeight)=>body(color,cx+(horizontal?offset:0),0,cz+(horizontal?0:offset),horizontal?width:depth*.8,zHeight,horizontal?depth*.8:width)
      lump(cap?0xa2784c:led?0xffde71:black,0,length*.51,height)
      for(const dir of [1,-1])lump(tin,dir*length*.325,length*.15,height*1.02)
    }else if(/pinheader|pin_header|pin socket/i.test(footprint)){
      body(black,cx,.08,cz,w+.23,1.55,h+.23)
      for(const p of pads)body(gold,p.u,0,p.v,.45,4.5,.45)
    }else{
      const isIC=/^(U|IC|Q)\d/.test(ref),connector=/^(J|P)\d/.test(ref)
      const w1=w*(isIC?.72:.91),d1=h*(isIC?.72:.91),height=connector?3.45:isIC?1.15:1.4
      const can=/USB|crystal|oscillator/i.test(name)
      body(can?tin:black,cx,.14,cz,w1,height,d1)
      if(isIC)body(0xb6b8c1,cx-.32*w1,height+.14,cz-.32*d1,.35,.025,.35,round)
      for(const p of pads)if(p.plated){
        const dx=p.u-cx,dz=p.v-cz,across=Math.abs(dx)/w>Math.abs(dz)/h
        const gap=across?Math.abs(dx)-w1/2:Math.abs(dz)-d1/2
        const size=Math.max(.12,Math.min(p.w,p.h)*.68)
        const reach=Math.max(gap,0)
        body(tin,p.u-(across?Math.sign(dx)*reach*.5:0),0,p.v-(across?0:Math.sign(dz)*reach*.5),size+(across?reach:0),.28,size+(across?0:reach))
      }
    }
    partBox.finish()
    all.push(group)
  }
  pad.finish()
  return all
}
export function printSilk(ctx,b,back){
  ctx.strokeStyle=ctx.fillStyle='#f5ffeb'
  for(const e of b.silk||[]){
    if(+e.back!==back)continue
    if(e.text){
      ctx.save()
      ctx.translate(...e.point);ctx.rotate(-e.angle)
      if(back)ctx.scale(-1,1)
      ctx.font='bold '+(Math.max(.2,e.size)*1.26)+'px monospace'
      ctx.textAlign='center';ctx.textBaseline='middle'
      const lines=e.text.split('\n')
      lines.forEach((ln,i)=>ctx.fillText(ln,0,(i-(lines.length-1)/2)*1.44*e.size))
      ctx.restore()
    }else if(e.path){
      ctx.beginPath()
      for(const [x,z] of e.path)ctx.lineTo(x,z)
      ctx.lineWidth=Math.max(.05,e.width)
      if(e.fill)ctx.fill()
      else ctx.stroke()
    }
  }
}
