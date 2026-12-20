import test from 'node:test'
import assert from 'node:assert/strict'
import {parseBoard} from './kicad.js'
import {buildPackages} from './packages.js'
import {pairFiles,selectedFiles,directoryFiles} from './workspace.js'
import {componentIndex} from './tracker.js'
import {readFileSync} from 'node:fs'
import {Box3} from './three.module.js'

const fixture='(kicad_pcb (general (thickness 1.6)) (layers (0 "F.Cu" signal)(31 "B.Cu" signal))'+
 '(footprint "edge" (at 10 15 90)(fp_rect(start -5 -10)(end 5 10)(layer "Edge.Cuts")))'+
 '(footprint "Cap:C_0603" (at 10 15 90)(layer "B.Cu")(attr smd dnp)(property "Reference" "C1")(property "Value" "10n")'+
 '(pad "1" smd rect (at -1 0 90)(size 1 1)(layers "B.Cu"))(pad "2" smd rect (at 1 0 90)(size 1 1)(layers "B.Cu")))'+
 '(footprint "IC:QFN" (at 12 12) (property "Reference" "U1") (property "MPN" "QFN-1") (property "Value" "a (b)") )'+
 '(via (at 4 13)(size 0.5)(drill 0.2))(arc(start 4 11)(mid 5 12)(end 6 11)(layer "B.Cu")(width .3)))'

test('rotated footprint outline, DNP, arc and reference metadata',()=>{
  const b=parseBoard(fixture)
  assert.deepEqual(b.size,[20,10])
  assert.deepEqual(b.arcs[0].slice(0,5),[1,.3,5,11,1])
  assert.deepEqual(b.vias[0],[4,13,.5,.2])
  assert.equal(b.parts.length,1)
  assert.equal(componentIndex(b).get('U1').pn,'QFN-1')
  assert.equal(componentIndex(b).get('C1').dnp,true)
  assert.equal(b.packages[0].pads[0].z,16)
  const [base,component]=buildPackages(b)
  assert.ok(new Box3().setFromObject(component).max.y<0)
  assert.ok(base.children[0].geometry.index.count>0)
})
test('leaves unrelated folders and backups alone, preserves identical stems',async()=>{
  const pcb={name:'Test A.kicad_pcb',webkitRelativePath:'R/one/Test A.kicad_pcb'}
  const glb={name:'Test A.glb',webkitRelativePath:'R/one/Test A.glb'}
  const files=selectedFiles([pcb,glb,{...pcb,webkitRelativePath:'R/two/Test A.kicad_pcb'},
   {...pcb,webkitRelativePath:'R/A-backups/Test A.kicad_pcb'},{name:'~Test.kicad_pcb'},{name:'notes.txt'}])
  const boards=pairFiles(files)
  assert.equal(boards.length,2)
  assert.notEqual(boards[0].id,boards[1].id)
  assert.equal(boards[0].glb,glb)
  assert.equal(boards[1].glb,undefined)
  const folder={name:'R',async *values(){
    yield {kind:'directory',name:'one',async *values(){
      yield {kind:'file',name:pcb.name,getFile:async()=>pcb}
      yield {kind:'file',name:glb.name,getFile:async()=>glb}
      yield {kind:'file',name:'passwords.txt',getFile:()=>assert.fail()}
    }}
  }}
  assert.deepEqual(await directoryFiles(folder),files.slice(0,2))
})
test('a broken layout is rejected without accepting schematics',()=>{
  for(const s of ['(kicad_sch)','(kicad_pcb','(kicad_pcb)','not a board'])assert.throws(()=>parseBoard(s))
})
test('uses matching KiCad exports in a mirrored cache with sidecar priority',()=>{
  const layout={name:'radio.kicad_pcb',size:678,lastModified:11}
  const a={size:6200,lastModified:32},b={size:8200,lastModified:30}
  const cached=[
    ['Boards/alpha/PCB/radio.kicad_pcb',layout],
    ['Boards/beta/PCB/radio.kicad_pcb',layout],
    ['Boards/PCB Arcade Models/alpha/PCB/radio.glb',a]
  ]
  assert.deepEqual(pairFiles(cached).map(f=>f.glb),[a,undefined])
  assert.deepEqual(pairFiles([...cached,['Boards/alpha/PCB/radio.glb',b]]).map(f=>f.glb),[b,undefined])
})
test('demo is a self-contained KiCad 3D model and playable trace map',()=>{
  const board=JSON.parse(readFileSync(new URL('./demo/board.json',import.meta.url)))
  const file=readFileSync(new URL('./demo/eos-Taks-PCB.glb',import.meta.url))
  const doc=JSON.parse(file.toString('utf8',20,20+file.readUInt32LE(12)))
  assert.equal(board.name,'eos-Taks-PCB')
  assert.equal(file.readUInt32LE(8),file.length)
  assert.ok(doc.meshes.some(m=>m.name?.endsWith('_PCB')))
  assert.ok(doc.buffers.every(b=>!b.uri))
  assert.ok(board.tracks.length>0)
  assert.equal(board.parts.length,22)
})
