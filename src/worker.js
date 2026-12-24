// Off-main-thread geometry worker (loaded only when origin permits Web Workers, e.g. HTTP).
importScripts('../vendor/manifold-static.js','../assets/terrain.js','geometry.js','models.js');
let ready=setup(),rawTris=null,rawName='model';
function packTerrain(t,label,triCount){
 return {builtin:t.builtin,name:t.name,uncut:t.uncut,zip:t.zip,image:t.image,imageRect:t.imageRect,parts:t.parts,
  box:t.box,area:t.area,top:t.top,outside:t.outside,examples:t.examples,map:t.map,label,triCount};
}
onmessage=async e=>{
 const {id,cmd}=e.data;
 try{
  await ready;
  if(cmd==='init'){postMessage({id,ok:true,terrain:packTerrain(terrace,terrace.label,0)});return}
  if(cmd==='useBuiltin'){rawTris=null;useTerrain(terrace);postMessage({id,ok:true,terrain:packTerrain(terrace,terrace.label,0)});return}
  if(cmd==='parseModel'){
   const tris=readModel(e.data.name,e.data.buffer);
   const up=/\.(glb|gltf|obj)$/i.test(e.data.name)?'y':'z';
   const native=modelExtent(tris);
   const size=native>=20?+native.toFixed(1):150;
   const name=e.data.name.replace(/\.[^.]+$/,'').replace(/[^\w-]+/g,'_')||'model';
   const o=orient(tris,up,size,false);
   const t=customTerrain(o.tris,name);
   useTerrain(t);rawTris=tris;rawName=name;
   const label=o.size.map(v=>v.toFixed(0)).join(' × ')+' mm';
   postMessage({id,ok:true,up,size,terrain:packTerrain(t,label,o.tris.length/9)});
   return;
  }
  if(cmd==='rebuildModel'){
   if(!rawTris)throw Error('No custom model loaded.');
   const o=orient(rawTris,e.data.up,e.data.size,false);
   const t=customTerrain(o.tris,rawName);
   useTerrain(t);
   const label=o.size.map(v=>v.toFixed(0)).join(' × ')+' mm';
   postMessage({id,ok:true,terrain:packTerrain(t,label,o.tris.length/9)});
   return;
  }
  if(cmd==='cut'){
   const {ps,db,dt,b,g,withSTL}=e.data;
   const out=generateParts(ps,db,dt,b,g,withSTL);
   const transfer=[];
   out.meshes.forEach(m=>{transfer.push(m.positions.buffer,m.normals.buffer)});
   out.files.forEach(([,bytes])=>{if(bytes?.buffer)transfer.push(bytes.buffer)});
   postMessage({id,ok:true,files:out.files,meshes:out.meshes,offsets:out.offsets},transfer);
   return;
  }
 }catch(err){
  postMessage({id,ok:false,error:err?.message||String(err)});
 }
};
