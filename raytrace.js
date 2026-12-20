import * as T from './three.module.js'
import {vertex,traceFragment,displayFragment} from './lighting.js'

const samples=16
function texture(data,width=2048){
  const t=new T.DataTexture(data,width,data.length/(width*4),T.RGBAFormat,T.FloatType)
  t.needsUpdate=true
  return t
}
function halton(i,base){
  let x=0,f=1
  while(i){f/=base;x+=f*(i%base);i=Math.floor(i/base)}
  return x
}

export function createTracer(renderer,status,onError){
  const label=status.querySelector('span')
  function progress(text,amount=0){
    if(label.textContent!==text){
      label.textContent=text
      status.style.setProperty('--p',Math.round(amount*100)+'%')
    }
    status.hidden=false
  }
  const uniforms={}
  for(const name of ['tree','faces','materials','mask','selection','nodeCount','pass','resolution',
                     'boardSize','offset','cameraBasis','eye','pixel','showGhost','accumulation','size','samples']){
    uniforms[name]={value:null}
  }
  const setup={uniforms,vertexShader:vertex,glslVersion:T.GLSL3,depthTest:false,depthWrite:false}
  const trace=new T.RawShaderMaterial({...setup,fragmentShader:traceFragment,transparent:true,
    blending:T.CustomBlending,blendEquation:T.AddEquation,blendSrc:T.OneFactor,blendDst:T.OneFactor})
  const display=new T.RawShaderMaterial({...setup,fragmentShader:displayFragment,blending:T.NoBlending})
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),trace),camera=new T.Camera()
  quad.frustumCulled=false
  let worker,assembly,spread,target,pass=0,row=0,previous=0,budget=65536
  const ids=new Map()
  function reset(enabled){
    pass=row=previous=0
    if(enabled)progress('Preview')
    else status.hidden=true
  }
  function release(){
    worker?.terminate()
    worker=null
    assembly=null
    target?.dispose()
    target=null
    ids.clear()
    for(const name of ['tree','faces','materials','selection']){
      uniforms[name].value?.dispose()
      uniforms[name].value=null
    }
    uniforms.mask.value=uniforms.accumulation.value=null
    reset(false)
  }
  function fail(error){
    release()
    onError(error)
  }
  function prepare(model,exploded){
    release()
    if(!renderer.extensions.has('EXT_color_buffer_float'))throw Error('Floating-point rendering unavailable')
    assembly=model
    spread=exploded
    progress('Preparing…')
    const inverse=model.pivot.matrixWorld.clone().invert()
    const meshes=[],materials=new Map(),values=[]
    // A connector or mounting kit can have multiple GLB nodes under one ref.
    for(const {obj} of model.parts)if(!ids.has(obj.name))ids.set(obj.name,ids.size+1)
    model.root.traverse(m=>{
      if(!m.isMesh)return
      const mat=m.material,geo=m.geometry
      const kind=m.userData.kind,ghost=mat.transparent
      if(kind==='board')uniforms.mask.value=mat.map
      if(!materials.has(mat)){
        materials.set(mat,materials.size)
        const code=ghost?4:({board:1,silk:2,pad:3}[kind]||0)
        values.push(mat.color.r,mat.color.g,mat.color.b,mat.metalness,mat.roughness,code,mat.opacity,0)
      }
      const matrix=inverse.clone().multiply(m.matrixWorld)
      // The ray tracer has no raster polygon offset. Bias the two ink faces
      // outwards by 0.6 µm in its acceleration structure only.
      if(kind==='silk')matrix.premultiply(new T.Matrix4().makeScale(1,1+.0006/(500*model.extent.y),1))
      meshes.push({position:geo.attributes.position.array,normal:geo.attributes.normal.array,
        index:geo.index.array,matrix:matrix.toArray(),
        material:materials.get(mat),id:ids.get(m.userData.ref)||0,ghost})
    })
    const table=new Float32Array(Math.ceil(values.length/8192)*8192)
    table.set(values)
    uniforms.materials.value=texture(table)
    uniforms.selection.value=texture(new Float32Array(Math.ceil((ids.size+1)/2048)*8192))
    uniforms.boardSize.value=new T.Vector2(model.extent.x,model.extent.z).multiplyScalar(1000)
    const task=new Worker(new URL('./bvh.js',import.meta.url),{type:'module'})
    worker=task
    task.onerror=e=>{if(worker===task)fail(Error(e.message||'Failed to build ray tracing geometry'))}
    task.onmessage=({data})=>{
      if(worker!==task)return
      task.terminate()
      worker=null
      if(data.error)return fail(Error(data.error))
      const {tree,triangles,used,width}=data
      if(triangles.length/(4*width)>renderer.capabilities.maxTextureSize)return fail(Error('Geometry exceeds GPU texture size'))
      uniforms.tree.value=texture(tree,width)
      uniforms.faces.value=texture(triangles,width)
      uniforms.nodeCount.value=used
    }
    task.postMessage(meshes)
  }
  function begin(cam,showGhost,refs){
    const size=renderer.getDrawingBufferSize(new T.Vector2())
    const scale=Math.min(1,Math.sqrt(1000000/(size.x*size.y)))
    const w=Math.round(size.x*scale),h=Math.round(size.y*scale)
    if(!target)target=new T.WebGLRenderTarget(w,h,{type:T.HalfFloatType,depthBuffer:false})
    else target.setSize(w,h)
    uniforms.size.value=size
    uniforms.resolution.value=new T.Vector2(w,h)
    uniforms.accumulation.value=target.texture
    uniforms.pixel.value=(cam.right-cam.left)/w
    const inverse=assembly.pivot.matrixWorld.clone().invert()
    uniforms.cameraBasis.value=new T.Matrix3().setFromMatrix4(inverse)
    uniforms.eye.value=cam.position.clone().applyMatrix4(inverse)
    uniforms.showGhost.value=showGhost
    const selected=uniforms.selection.value
    selected.image.data.fill(0)
    for(const ref of refs)if(ids.has(ref))selected.image.data[4*ids.get(ref)]=1
    selected.needsUpdate=true
    progress('Tracing…')
  }
  // Draw in horizontal strips so even a detailed connector won't block orbit input
  // for a full sample. Present complete passes only to avoid visible scan lines.
  function sample(ms){
    const w=target.width,h=target.height
    if(previous){
      const time=ms-previous
      if(time>44)budget=Math.max(16384,budget*.66)
      else if(time<25)budget=Math.min(196608,budget*1.16)
    }
    previous=ms
    const rows=Math.min(h-row,Math.max(1,Math.floor(budget/w)))
    uniforms.pass.value=pass
    uniforms.offset.value=new T.Vector2(halton(pass+1,2)-.5,halton(pass+1,3)-.5)
    quad.material=trace
    target.scissorTest=!!(pass||row)
    target.scissor.set(0,row,w,rows)
    renderer.setRenderTarget(target)
    if(!pass&&!row){
      renderer.clear()
      target.scissorTest=true
      renderer.setRenderTarget(target)
    }
    renderer.render(quad,camera)
    renderer.setRenderTarget(null)
    row+=rows
    if(row<h)return
    row=0
    uniforms.samples.value=++pass
    quad.material=display
    renderer.render(quad,camera)
    progress(pass===samples?'Ray traced':pass+' / '+samples+' spp',pass/samples)
  }
  function step(model,cam,exploded,showGhost,refs,ms){
    const autoClear=renderer.autoClear,handler=renderer.debug.onShaderError
    try{
      if(assembly!==model||spread!==exploded)prepare(model,exploded)
      if(worker||pass===samples)return
      if(!row&&!pass)begin(cam,showGhost,refs)
      renderer.autoClear=false
      renderer.debug.onShaderError=(gl,program,vs,fs)=>{
        throw Error(gl.getShaderInfoLog(fs)||gl.getShaderInfoLog(vs)||gl.getProgramInfoLog(program))
      }
      sample(ms)
    }catch(error){
      renderer.setRenderTarget(null)
      fail(error)
    }finally{
      renderer.autoClear=autoClear
      renderer.debug.onShaderError=handler
    }
  }
  return {step,reset,release}
}

