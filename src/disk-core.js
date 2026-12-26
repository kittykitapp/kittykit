// Loaded by the existing FFmpeg worker, when private storage is available. Keep its
// input mounts, probe JSON and codecs unchanged. Back just the result node
// with a seekable OPFS handle so MP4 header rewrites work without MEMFS
// buffering the whole movie and readFile() copying it back to the tab.
export default async function create(options){
  // Offline cache responses have a clean URL. Use the worker load options.
  const params=new URL(options.mainScriptUrlOrBlob).searchParams
  const name=params.get('file')
  const url=new URL(params.get('core'))
  if(!/^[a-f0-9-]{36}$/.test(name) || url.origin!==self.location.origin)throw Error('Invalid converter options')
  const {default:createCore}=await import(/* @vite-ignore */ url.href)
  const core=await createCore(options)
  const dir=await (await navigator.storage.getDirectory()).getDirectoryHandle('kittykit-work')
  const entry=await dir.getFileHandle(name)
  const handle=await entry.createSyncAccessHandle()
  const exec=core.exec
  core.exec=(...args)=>{
    const path=args.at(-1)
    try{
      if(!/^result\.(mp4|mp3)$/.test(path))throw Error('Unknown output')
      const file=core.FS.create('/'+path,0o666)
      const {getattr,setattr}=file.node_ops
      file.node_ops={
        getattr,
        setattr(node,attrs){
          const {size,...meta}=attrs
          if(size!==undefined){
            handle.truncate(size)
            node.usedBytes=size
          }
          setattr(node,meta)
        },
      }
      file.stream_ops={
        llseek:file.stream_ops.llseek,
        read(_stream,buffer,offset,length,position){
          return handle.read(buffer.subarray(offset,offset+length),{at:position})
        },
        write(_stream,buffer,offset,length,position){
          let done=0
          while(done<length){
            const count=handle.write(buffer.subarray(offset+done,offset+length),{at:position+done})
            if(!count)throw Error('No space for output')
            done+=count
          }
          file.usedBytes=Math.max(file.usedBytes,position+done)
          return done
        },
      }
      exec(...args)
      handle.flush()
      if(!file.usedBytes || handle.getSize()!==file.usedBytes)throw Error('Incomplete output')
    }finally{
      handle.close()
    }
  }
  return core
}
