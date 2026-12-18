import { searchBuilds } from "./strategy-brain.mjs";

let cancelled=false;
self.addEventListener("message",async event=>{
  const message=event.data||{};
  if(message.type==="cancel"){cancelled=true;return;}
  if(message.type!=="start")return;
  cancelled=false;
  try{
    const result=await searchBuilds({
      ...message.payload,
      shouldCancel:()=>cancelled,
      onProgress:progress=>self.postMessage({type:"progress",progress}),
      yieldControl:()=>new Promise(resolve=>setTimeout(resolve,0))
    });
    self.postMessage({type:"complete",result});
  }catch(error){
    self.postMessage({type:"error",message:error?.message||"The strategy search failed."});
  }
});
