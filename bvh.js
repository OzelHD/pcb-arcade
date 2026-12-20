// Pack a threaded bounding volume hierarchy in a worker. Keeping vertices
// relative to the pivot lets the camera orbit without rebuilding the tree.
const width=2048
function storage(texels){
  return new Float32Array(width*Math.ceil(texels/width)*4)
}

export function buildTree(meshes){
  const count=meshes.reduce((n,m)=>n+m.index.length/3,0)
  if(!count||count>1400000)throw Error('Mesh size outside ray tracing budget')
  const bounds=new Float32Array(count*6)
  const faces=new Float32Array(count*24)
  const ids=new Uint32Array(count)
  let t=0
  for(const {position,normal,index,matrix:m,material,id,ghost} of meshes){
    // All KiCad placements are rigid transforms with one common unit scale.
    const vertices=new Float32Array(position.length)
    const normals=new Float32Array(normal.length)
    for(let i=0;i<position.length;i+=3){
      for(let j=0;j<3;j++){
        vertices[i+j]=m[j]*position[i]+m[j+4]*position[i+1]+m[j+8]*position[i+2]+m[j+12]
        normals[i+j]=m[j]*normal[i]+m[j+4]*normal[i+1]+m[j+8]*normal[i+2]
      }
    }
    for(let i=0;i<index.length;i+=3,t++){
      const a=index[i]*3,b=index[i+1]*3,c=index[i+2]*3,k=t*24
      ids[t]=t
      for(let j=0;j<3;j++){
        const x=vertices[a+j],y=vertices[b+j],z=vertices[c+j]
        faces[k+j]=x;faces[k+j+4]=y-x;faces[k+j+8]=z-x
        faces[k+j+12]=normals[a+j];faces[k+j+16]=normals[b+j];faces[k+j+20]=normals[c+j]
        bounds[t*6+j]=Math.min(x,y,z)
        bounds[t*6+j+3]=Math.max(x,y,z)
      }
      faces[k+3]=material
      faces[k+7]=id
      faces[k+11]=ghost?1:0
    }
  }
  const triangles=storage(6*count)
  const nodes=new Float32Array(count*16)
  let used=0
  const bins=12, binBounds=new Float64Array(6*bins), sizes=new Int32Array(bins)
  const cost=new Float64Array(bins)
  const centroid=(id,j)=>(bounds[id*6+j]+bounds[id*6+j+3])*.5
  function expand(box,k,other,l){
    for(let j=0;j<3;j++){
      box[k+j]=Math.min(box[k+j],other[l+j])
      box[k+j+3]=Math.max(box[k+j+3],other[l+j+3])
    }
  }
  function area(box){
    const a=box[3]-box[0],b=box[4]-box[1],c=box[5]-box[2]
    return a*b+b*c+c*a
  }
  const empty=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity]
  function split(begin,end,depth){
    const k=8*used++, n=end-begin
    const box=empty.slice(), range=empty.slice()
    for(let i=begin;i<end;i++){
      expand(box,0,bounds,ids[i]*6)
      for(let j=0;j<3;j++){
        const c=centroid(ids[i],j)
        range[j]=Math.min(c,range[j]);range[j+3]=Math.max(c,range[j+3])
      }
    }
    // Small tolerance for zero-thickness silk, flat pins and coplanar pads.
    for(let j=0;j<3;j++){
      nodes[k+j]=box[j]-.0001;nodes[k+4+j]=box[j+3]+.0001
    }
    let mid=begin
    if(n>5&&depth<36){
      let axis=-1,cut=0,best=Infinity
      for(let j=0;j<3;j++){
        const span=range[j+3]-range[j]
        if(span<1e-6)continue
        const factor=bins/span
        sizes.fill(0)
        for(let i=0;i<bins;i++)binBounds.set(empty,i*6)
        for(let i=begin;i<end;i++){
          const b=Math.min(bins-1,Math.floor((centroid(ids[i],j)-range[j])*factor))
          sizes[b]++
          expand(binBounds,b*6,bounds,ids[i]*6)
        }
        const left=empty.slice(),right=empty.slice()
        let l=0,r=0
        for(let i=0;i<bins-1;i++){
          l+=sizes[i];expand(left,0,binBounds,i*6)
          cost[i]=l?area(left)*l:Infinity
        }
        for(let i=bins-1;i>0;i--){
          r+=sizes[i];expand(right,0,binBounds,i*6)
          const score=cost[i-1]+area(right)*r
          if(r&&score<best){best=score;axis=j;cut=range[j]+i/factor}
        }
      }
      if(axis>=0){
        for(let i=begin;i<end;i++){
          if(centroid(ids[i],axis)>=cut)continue
          const tmp=ids[mid];ids[mid++]=ids[i];ids[i]=tmp
        }
      }
    }
    if(n>5&&(mid===begin||mid===end))mid=(begin+end)>>1
    if(n<=5){
      nodes[k+3]=begin
      nodes[k+7]=n
      for(let i=begin;i<end;i++)triangles.set(faces.subarray(24*ids[i],24*ids[i]+24),i*24)
    }else{
      split(begin,mid,depth+1)
      split(mid,end,depth+1)
      nodes[k+3]=used // next node after both children on a miss
    }
  }
  split(0,count,0)
  const tree=storage(used*2)
  tree.set(nodes.subarray(0,used*8))
  return {tree,triangles,used,width}
}

if(typeof self!=='undefined'&&typeof document==='undefined'){
  self.onmessage=e=>{
    try{
      const result=buildTree(e.data)
      self.postMessage(result,[result.tree.buffer,result.triangles.buffer])
    }catch(error){self.postMessage({error:error.message})}
  }
}

