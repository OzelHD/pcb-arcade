// Relative camera movement is safe only while the browser owns the pointer.
// A hidden cursor, pointer capture and a successful request alone do not
// guarantee that the mouse is confined to this document.
export function pointerCapture(canvas,changed){
  const doc=canvas.ownerDocument
  const locked=()=>doc.pointerLockElement===canvas
  let pending=null,wanted=false,active=false

  function denied(token,reason){
    if(!token||token!==pending||locked())return
    clearTimeout(token.timeout)
    pending=null
    wanted=false
    changed('blocked',reason)
  }
  function sync(){
    if(locked()){
      if(!wanted){doc.exitPointerLock();return}
      clearTimeout(pending?.timeout)
      pending=null
      if(!active){
        active=true
        changed('locked')
      }
    }else if(active){
      active=false
      wanted=false
      changed('free')
    }
  }
  function request(){
    if(locked()||pending)return
    canvas.focus({preventScroll:true})
    wanted=true
    const token=pending={}
    changed('pending')
    if(!canvas.requestPointerLock)return denied(token,'Pointer lock is unavailable')
    token.timeout=setTimeout(()=>{
      if(locked())sync()
      else denied(token,'The browser did not confirm pointer lock')
    },4000)
    // Keep this call synchronous with the click or key that asked for it.
    // Some browsers return a Promise, others signal only through events.
    try{
      const result=canvas.requestPointerLock()
      result?.then(sync,error=>denied(token,error?.name))
    }catch(error){denied(token,error.name)}
  }
  function release(){
    wanted=false
    clearTimeout(pending?.timeout)
    pending=null
    if(locked())doc.exitPointerLock()
    active=false
    changed('free')
  }
  doc.addEventListener('pointerlockchange',sync)
  doc.addEventListener('pointerlockerror',()=>denied(pending,'Pointer lock denied'))
  return {request,release,locked:()=>wanted&&locked(),get pending(){return !!pending}}
}
