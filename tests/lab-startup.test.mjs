import assert from "node:assert/strict";
import {startLab,describeLabStartupError} from "../src/lab-startup.mjs";

function fakeDocument(){
  const controls=[{disabled:false},{disabled:true},{disabled:false}];
  const elements={
    status:{textContent:"Lade Szene…"},
    loading:{textContent:"Lade Szene…",hidden:false,dataset:{},attributes:{},setAttribute(k,v){this.attributes[k]=v;}},
    canvas:{tabIndex:0},
  };
  return {controls,elements,doc:{getElementById:id=>elements[id],querySelectorAll:selector=>{
    assert.equal(selector,"main button, main select, main input, main textarea, header button");return controls;
  }}};
}

Deno.test("supported start creates exactly the original engine/options and hands it to initializer",async()=>{
  const {doc,controls,elements}=fakeDocument(),calls=[];
  let disposed=0;
  class Engine {
    constructor(...args){calls.push(args);}
    dispose(){disposed++;}
  }
  const outcome=await startLab({BABYLON:{Engine},doc,initialize:async engine=>{
    assert.ok(engine instanceof Engine);elements.status.textContent="Bereit";elements.loading.hidden=true;
  },logger:{error:()=>assert.fail("no failure expected")}});
  assert.deepEqual(outcome,{ok:true});
  assert.deepEqual(calls,[[elements.canvas,true,{preserveDrawingBuffer:true,stencil:true}]]);
  assert.equal(disposed,0);assert.equal(elements.loading.hidden,true);assert.equal(elements.status.textContent,"Bereit");
  assert.deepEqual(controls.map(c=>c.disabled),[false,true,false]);
});

Deno.test("startup boundary distinguishes missing library, WebGL and scene failures; partial engine disposed",async()=>{
  const cases=[
    {BABYLON:null,phase:"library",status:"3D-Bibliothek fehlt",text:/Babylon\.js konnte nicht geladen/},
    {BABYLON:{Engine:class{constructor(){throw Error("WebGL not supported");}}},phase:"engine",status:"WebGL nicht verfügbar",text:/Hardwarebeschleunigung/},
    {BABYLON:{Engine:class{constructor(){throw Error("Canvas is invalid");}}},phase:"engine",status:"3D-Start fehlgeschlagen",text:/Canvas is invalid/},
  ];
  for(const c of cases){
    const {doc,controls,elements}=fakeDocument(),logs=[];
    const result=await startLab({BABYLON:c.BABYLON,doc,initialize:()=>assert.fail("must not initialize"),logger:{error:e=>logs.push(e)}});
    assert.deepEqual(result,{ok:false,phase:c.phase});
    assert.equal(elements.status.textContent,c.status);assert.match(elements.loading.textContent,c.text);
    assert.equal(elements.loading.hidden,false);assert.equal(elements.loading.dataset.state,"error");
    assert.equal(elements.loading.attributes.role,"alert");assert.equal(elements.canvas.tabIndex,-1);
    assert.ok(controls.every(x=>x.disabled));assert.equal(logs.length,1);
  }
  const {doc,controls,elements}=fakeDocument(),logs=[];let disposed=0;
  const r=await startLab({BABYLON:{Engine:class{dispose(){disposed++;}}},doc,initialize:async()=>{
    elements.loading.hidden=true;throw Error("HTTP 503 character-lab.babylon");
  },logger:{error:e=>logs.push(e)}});
  assert.deepEqual(r,{ok:false,phase:"scene"});assert.equal(disposed,1);
  assert.equal(elements.loading.hidden,false);assert.equal(elements.status.textContent,"Ladefehler");
  assert.match(elements.loading.textContent,/HTTP 503 character-lab\.babylon/);
  assert.ok(controls.every(x=>x.disabled));assert.equal(logs.length,1);
  assert.equal(describeLabStartupError("WebGL context creation failed","engine").status,"WebGL nicht verfügbar");
});

Deno.test("both real browser entry modules catch Babylon engine constructor failure before any scene load",async()=>{
  const priorDoc=Object.getOwnPropertyDescriptor(globalThis,"document"),priorB=Object.getOwnPropertyDescriptor(globalThis,"BABYLON");
  const oldLog=console.error;
  try{
    console.error=()=>{};
    for(const entry of ["main","duet"])for(const missing of [false,true]){
      const {doc,controls,elements}=fakeDocument();
      Object.defineProperty(globalThis,"document",{value:doc,configurable:true});
      const BABYLON=missing?undefined:{Engine:class{constructor(){throw new Error("WebGL not supported");}}};
      Object.defineProperty(globalThis,"BABYLON",{value:BABYLON,configurable:true});
      const mod=await import(new URL("../src/"+entry+".mjs?missing="+missing,import.meta.url));
      assert.deepEqual(await mod.startup,{ok:false,phase:missing?"library":"engine"});
      assert.equal(elements.status.textContent,missing?"3D-Bibliothek fehlt":"WebGL nicht verfügbar");
      assert.equal(elements.loading.hidden,false);assert.equal(elements.loading.attributes.role,"alert");
      assert.ok(controls.every(c=>c.disabled));
    }
  }finally{
    console.error=oldLog;
    for(const [key,descriptor] of [["document",priorDoc],["BABYLON",priorB]]){
      if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key];
    }
  }
});
