import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("../",import.meta.url));
const port=Number(process.env.PORT)||5173;
const types={".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"text/javascript; charset=utf-8",".mjs":"text/javascript; charset=utf-8",".png":"image/png",".babylon":"application/json",".glb":"model/gltf-binary",".json":"application/json",".wasm":"application/wasm"};
const files=new Set(["/index.html","/duet.html","/duet.css","/src/duet.mjs","/src/duet-rig.mjs","/src/hand-proxies.mjs","/src/hand-proxy-data.mjs","/style.css","/src/main.mjs","/src/rig.mjs","/src/active-ragdoll.mjs","/node_modules/@babylonjs/havok/lib/esm/HavokPhysics_es.js","/node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm","/node_modules/babylonjs/babylon.js","/node_modules/babylonjs-loaders/babylonjs.loaders.min.js","/assets/character-lab.babylon",...["01","04","10","12","15"].map(x=>"/assets/"+x+".png")]);
http.createServer(async(req,res)=>{
  try{
    let pathname=new URL(req.url,"http://127.0.0.1").pathname;if(pathname==="/")pathname="/index.html";
    if(!files.has(pathname)){res.writeHead(404);res.end("Not found");return;}
    const file=path.join(root,pathname),data=await fs.readFile(file);
    res.writeHead(200,{"Content-Type":types[path.extname(file)]||"application/octet-stream","X-Content-Type-Options":"nosniff","Cache-Control":"no-cache"});
    res.end(data);
  }catch{res.writeHead(500);res.end("Unable to read project file. Run npm ci first.");}
}).listen(port,"127.0.0.1",()=>console.log("Character Lab: http://127.0.0.1:"+port));
