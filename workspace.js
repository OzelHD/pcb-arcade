// Folder access is read-only. Nothing in a user's layout becomes a URL.
const ignore=name=>name.startsWith('.')||/^(?:__MACOSX|node_modules)$|(?:-backups|\.bak)$/i.test(name)
const supported=name=>!/^([~#]|_autosave-)/.test(name)&&/\.(kicad_pcb|glb)$/i.test(name)
export async function directoryFiles(dir,path=dir.name){
  const files=[]
  for await(const entry of dir.values()){
    if(ignore(entry.name))continue
    const name=path+'/'+entry.name
    if(entry.kind==='directory'){
      files.push(...await directoryFiles(entry,name))
    }else if(supported(entry.name)){
      files.push([name,await entry.getFile()])
    }
  }
  return files
}
export function selectedFiles(list){
  return Array.from(list,f=>[f.webkitRelativePath||f.name,f])
    .filter(([name,f])=>supported(f.name)&&!name.split('/').some(ignore))
}
export function pairFiles(files){
  const models=new Map(files.filter(([n])=>/\.glb$/i.test(n)).map(([n,v])=>[n.toLowerCase(),v]))
  return files.filter(([n])=>/\.kicad_pcb$/i.test(n)).sort(([a],[b])=>a.localeCompare(b))
    .map(([name,file])=>{
      const path=name.replace(/\.kicad_pcb$/i,'')
      // Keep generated files out of the individual hardware repositories.
      // Mirror subdirectories to distinguish identically named layouts.
      const parts=path.toLowerCase().split('/')
      const cached=[parts[0],'pcb arcade models',...parts.slice(1)].join('/')+'.glb'
      const glb=models.get(path.toLowerCase()+'.glb')||models.get(cached)
      const version=[file.lastModified,file.size,glb?.size,glb?.lastModified].join('-')
      return {source:name,id:'local:'+path,name:path.split('/').pop(),file,glb,version}
    })
}
export function directoryHandle(value){
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('pcb-arcade-folders',1)
    request.onupgradeneeded=()=>request.result.createObjectStore('folders')
    request.onerror=()=>reject(request.error)
    request.onsuccess=()=>{
      const db=request.result
      const tx=db.transaction('folders',value===undefined?'readonly':'readwrite')
      const store=tx.objectStore('folders')
      const q=value===undefined?store.get('active'):value===null?store.delete('active'):store.put(value,'active')
      tx.oncomplete=()=>{db.close();resolve(q.result)}
      tx.onabort=()=>{db.close();reject(tx.error)}
    }
  })
}
function read(worker,file){
  return new Promise((resolve,reject)=>{
    worker.onmessage=e=>e.data.error?reject(Error(e.data.error)):resolve(e.data.board)
    worker.onerror=e=>reject(Error(e.message||'Could not start the board reader'))
    worker.postMessage(file)
  })
}
export async function scan(files,previous,progress){
  const entries=pairFiles(files)
  if(!entries.length)throw Error('No .kicad_pcb layouts found. Choose a KiCad project folder or its parent folder.')
  const old=new Map(previous.map(b=>[b.id,b]))
  const boards=[],errors=[]
  let worker
  try{
    for(const [i,{file,glb,source,id,name,version}] of entries.entries()){
      if(old.get(id)?.model===version){boards.push(old.get(id));continue}
      progress('Reading '+(i+1)+' / '+entries.length)
      try{
        worker??=new Worker(new URL('./reader.js',import.meta.url),{type:'module'})
        const b=await read(worker,file)
        const stale=glb&&glb.lastModified<file.lastModified
        if(stale)b.issues.push('The 3D export is older than this layout. Refresh the export if parts have moved.')
        boards.push({...b,name,source,id,model:version,glb,stale})
      }catch(error){errors.push(source+' — '+error.message)}
    }
  }finally{worker?.terminate()}
  if(!boards.length)throw Error(errors.join('\n'))
  return {boards,errors}
}
