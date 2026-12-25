// One error boundary for both labs, including the synchronous Babylon engine
// constructor. Do not initialize a second context or use a different backend.
export function describeLabStartupError(error,phase){
  const detail=String(error?.message??error??"Unbekannter Fehler").slice(0,240);
  if(phase==="library")return {
    status:"3D-Bibliothek fehlt",
    message:"Babylon.js konnte nicht geladen werden. Lade die Seite erneut; prüfe bei lokalem Start den Deno-Server."
  };
  if(/webgl/i.test(detail))return {
    status:"WebGL nicht verfügbar",
    message:"Die 3D-Darstellung benötigt WebGL. In diesem Browser konnte WebGL nicht gestartet werden. Aktiviere die Hardwarebeschleunigung oder öffne das Lab in einem WebGL-fähigen Browser."
  };
  if(phase==="engine")return {
    status:"3D-Start fehlgeschlagen",
    message:"Die 3D-Grafik konnte nicht initialisiert werden: "+detail+". Lade die Seite erneut."
  };
  return {
    status:"Ladefehler",
    message:"Szene konnte nicht geladen werden: "+detail+". Lade die Seite erneut; prüfe bei lokalem Start den Deno-Server."
  };
}

export function showLabStartupError(doc,error,phase){
  const failure=describeLabStartupError(error,phase);
  const status=doc.getElementById("status"),loading=doc.getElementById("loading"),canvas=doc.getElementById("canvas");
  if(status)status.textContent=failure.status;
  if(loading){
    loading.hidden=false;
    loading.dataset.state="error";
    loading.setAttribute("role","alert");
    loading.textContent=failure.message;
  }
  // Disable even the Solo editor's initially enabled controls and any partial
  // initialization handlers. Navigation links and the build stamp remain usable.
  for(const control of doc.querySelectorAll("main button, main select, main input, main textarea, header button"))
    control.disabled=true;
  if(canvas)canvas.tabIndex=-1;
  return failure;
}

export async function startLab({BABYLON,doc,initialize,logger=console}){
  let engine=null,phase="library";
  try{
    if(typeof BABYLON?.Engine!=="function")throw Error("Babylon Engine unavailable");
    phase="engine";
    engine=new BABYLON.Engine(doc.getElementById("canvas"),true,{preserveDrawingBuffer:true,stencil:true});
    phase="scene";
    await initialize(engine);
    return {ok:true};
  }catch(error){
    logger.error(error);
    // If initialization failed after an engine was allocated, stop/dispose a
    // partial render loop rather than let controls access invalid state.
    if(engine)try{engine.dispose();}catch(disposalError){logger.error(disposalError);}
    showLabStartupError(doc,error,phase);
    return {ok:false,phase};
  }
}
