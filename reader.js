import {parseBoard} from './kicad.js'

self.onmessage=async({data:file})=>{
  try{
    const board=parseBoard(await file.text())
    self.postMessage({board})
  }catch(e){self.postMessage({error:e.message})}
}
