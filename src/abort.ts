// Older mobile browsers have AbortController but cannot yet combine signals.
// Preserve cancellation and timeout reasons for both the lookup and the file.
if(typeof AbortSignal.any!=='function'){
  AbortSignal.any=(signals:AbortSignal[])=>{
    const controller=new AbortController()
    const cancel=(event:Event)=>{
      controller.abort((event.target as AbortSignal).reason)
      for(const signal of signals)signal.removeEventListener('abort',cancel)
    }
    const aborted=signals.find(signal=>signal.aborted)
    if(aborted)controller.abort(aborted.reason)
    else for(const signal of signals)signal.addEventListener('abort',cancel,{once:true})
    return controller.signal
  }
}
