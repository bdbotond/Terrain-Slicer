const $=id=>document.getElementById(id),map=$('map'),fit=['bdiam','tdiam','depth','gap'],values=()=>fit.map(id=>+$(id).value),examples=()=>terrain.examples.map(p=>[p[0],p[1],32,32,5,0.25]);
const setActiveCam=name=>document.querySelectorAll('[data-cam]').forEach(b=>b.classList.toggle('active',b.dataset.cam===name));
const inspector=createInspector($('model'),setActiveCam);
setActiveCam('iso');
let inspecting=false,cache=null,renderTimer,links=[],terrainId=0,raw=null,modelJob=0,cutJob=0,lastCount=-1;
let ps=examples(),sel=0,ready=false,drag=null,history=[],engineStatus='Loading local cutting engine…';
let worker=null,nextId=1,pending=new Map();
const isLocalHost=location.protocol==='file:'||/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
$('fallback').hidden=!isLocalHost;$('size').textContent=(isLocalHost?'Offline · ':'Online · ')+terrain.label;
try{
 if(location.protocol!=='file:'&&typeof Worker==='function'){
  worker=new Worker('src/worker.js');
  worker.onmessage=e=>{
   const msg=e.data,cb=pending.get(msg.id);if(!cb)return;pending.delete(msg.id);
   msg.ok?cb.resolve(msg):cb.reject(Error(msg.error));
  };
  worker.onerror=err=>{
   pending.forEach(cb=>cb.reject(Error('Worker error: '+(err.message||'unknown'))));pending.clear();
   worker=null;
  };
 }
}catch{worker=null}
const callWorker=(cmd,payload={},transfer=[])=>new Promise((resolve,reject)=>{
 if(!worker){reject(Error('Worker unavailable'));return}
 const id=nextId++;pending.set(id,{resolve,reject});worker.postMessage({id,cmd,...payload},transfer);
});
function hydrateTerrain(meta){
 const ops=makeSurfaceOps(meta.map);
 return {...meta,surface:ops.surface,lowest:ops.lowest,below:ops.below};
}
const copy=()=>JSON.stringify([ps,sel,values()]);
function remember(state=copy()){if(history.at(-1)!==state)history.push(state);if(history.length>80)history.shift()}
function status(s,bad=false,noteOnly=false){
 if(!noteOnly){$('message').textContent=s;$('message').className=bad?'bad':''}
 if(inspecting){$('note').textContent=s;$('note').className=bad?'bad':''}
}
function setBusy(on){
 $('modelFile').disabled=on;
 for(const id of ['upAxis','modelSize','builtin'])$(id).disabled=on||terrain.builtin;
}
function marker([x,y],n,r,inner,active){let color=active?'#006951':'#29445e';return '<g transform="translate('+x+' '+(-y)+')" style="cursor:grab"><circle r="'+r+'" fill="'+color+'" fill-opacity=".26" stroke="'+color+'" stroke-width=".88"/><circle r="'+inner+'" stroke="white" stroke-opacity=".75" stroke-width=".35" fill="none" stroke-dasharray="1.2 1"/><circle r="4.6" fill="'+color+'"/><text fill="white" font-size="4.8" y="1.72" text-anchor="middle">'+(n+1)+'</text></g>'}
function profile(p,db,dt,b,g){
 if(!p){$('section').innerHTML='';$('type').textContent='';$('seat').textContent='Add a circle';return}
 const r=Math.max(db,dt)/2+g,z=floorZ(p,db,dt,b,g),start=p[1]-r,n=97,at=i=>start+2*r*i/n;
 const hs=Array.from({length:n},(_,i)=>{const v=terrain.surface(p[0],at(i+.5));return Number.isFinite(v)?v:z+b});
 const peak=Math.max(0.01,...hs)-z;
 const sx=y=>16+258*(y-start)/(2*r),sy=h=>72-(h-z)*Math.min(58/peak,4);
 let pts='16,72';hs.forEach((h,i)=>pts+=' '+sx(at(i))+','+sy(h)+' '+sx(at(i+1))+','+sy(h));pts+=' 274,72';
 const c=p[1],seat=sy(z+b),high=sy(z+peak);
 const wall=db!==dt?'<path d="M'+sx(c-r)+' '+high+' V72 M'+sx(c+r)+' '+high+' V72" fill="none" stroke="#8ab0cc" stroke-dasharray="3 2" stroke-width="1"/>':'';
 $('section').innerHTML='<polygon points="'+pts+'" fill="#badaca" stroke="#216854" stroke-width="1.7"/><path d="M16 '+seat+' H274" stroke="#216854" stroke-dasharray="4 3"/>'+wall+
  '<path d="M'+sx(c-dt/2)+' '+high+' V'+seat+' L'+sx(c-db/2)+' 72 H'+sx(c+db/2)+' L'+sx(c+dt/2)+' '+seat+' V'+high+'" fill="none" stroke="#c27a1a" stroke-width="1.3"/>';
 $('seat').textContent='Floor Z '+z.toFixed(2)+' mm';$('type').textContent=peak>b+.01?(terrain.builtin?'Steps · ':'Relief · ')+peak.toFixed(2)+' mm high':'Flat · '+b+' mm deep';
}
function render(){
 const p=ps[sel],dims=p?p.slice(2):values(),[db,dt,b,g]=dims,rt=dt/2+g,rb=db/2+g,err=problem(ps,...values());
 $('hover').innerHTML='';$('markers').innerHTML=ps.map((pt,i)=>{const [,,d0,d1,,gap]=pt,r=Math.max(d0,d1)/2+gap;return marker(pt,i,Math.max(2,r),Math.max(1,d0===d1?r-1.3:Math.min(d0,d1)/2+gap),sel===i)}).join('');
 if(ps.length!==lastCount){$('which').innerHTML=ps.map((_,i)=>'<option value="'+i+'">#'+(i+1)+'</option>').join('');lastCount=ps.length}
 $('which').value=String(sel);
 $('x').value=p?.[0]??'';$('y').value=p?.[1]??'';for(let id of ['x','y','which','remove'])$(id).disabled=!p;
 $('fitScope').textContent=p?'Base #'+(sel+1)+' · mm':'New base · mm';
 $('whichlabel').textContent=p?'Insert #'+(sel+1):'No insert selected';$('total').textContent=ps.length+' base'+(ps.length===1?'':'s');$('hole').textContent='Opening Ø '+(2*Math.max(rb,rt)).toFixed(2)+(db===dt?'':' · insert top Ø '+dt.toFixed(2))+' mm';
 $('undo').disabled=!history.length;$('clear').disabled=!ps.length;$('save').disabled=!!err||!ps.length;$('download').disabled=!ready||!!err||!ps.length;
 profile(err?null:p,db,dt,b,g);
 status(err||(!ready?engineStatus:ps.length?'Placement valid.':'Click on the model to add a base.'),!!err);
 onLayoutChange(err);
}
function setFit(v){fit.forEach((id,i)=>$(id).value=v[i])}
fit.forEach((id,i)=>{$(id).onfocus=()=>remember();$(id).oninput=()=>{if(ps[sel])ps[sel][i+2]=+$(id).value;render()}});
function point(e){const ctm=map.getScreenCTM();if(!ctm)return [0,0];const v=new DOMPoint(e.clientX,e.clientY).matrixTransform(ctm.inverse());return [Math.round(v.x*2)/2,-Math.round(v.y*2)/2]}
function radius(){const [db,dt,,g]=values();return Math.max(db,dt)/2+g}
function locate(pt){return ps.findIndex(p=>Math.hypot(p[0]-pt[0],p[1]-pt[1])<=Math.max(p[2],p[3])/2+p[5])}
map.onpointerdown=e=>{if(e.button!==0)return;let pt=point(e),i=locate(pt),old=copy();if(i<0){const np=[pt[0],pt[1],...values()],err=problem([...ps,np],...values());if(err){status(err,true);return}remember(old);ps.push(np);sel=ps.length-1}else{sel=i;setFit(ps[sel].slice(2))}
 drag={pt,prev:[...ps[sel]],old,saved:i<0};if(e.isTrusted)map.setPointerCapture(e.pointerId);render()};
map.onpointermove=e=>{let pt=point(e);$('coords').textContent='X '+pt[0]+'   Y '+pt[1];if(drag){const newpt=[pt[0]-drag.pt[0]+drag.prev[0],pt[1]-drag.pt[1]+drag.prev[1],...drag.prev.slice(2)],candidate=ps.map((p,i)=>i===sel?newpt:p),err=problem(candidate,...values());if(err){status(err,true);return}if(!drag.saved){remember(drag.old);drag.saved=true}ps=candidate;render();return}
 const err=problem([...ps,[pt[0],pt[1],...values()]],...values());$('hover').innerHTML=locate(pt)>=0?'':'<circle cx="'+pt[0]+'" cy="'+(-pt[1])+'" r="'+radius()+'" stroke="'+(err?'#bd4229':'#057558')+'" fill="none" stroke-width=".75" stroke-dasharray="2 1"/>'};
map.onpointerup=map.onpointercancel=map.onlostpointercapture=()=>{if(drag){drag=null;render()}};map.onpointerleave=()=>$('hover').innerHTML='';
$('which').onchange=()=>{sel=+$('which').value;if(ps[sel])setFit(ps[sel].slice(2));render()};
for(let i=0;i<2;i++){let el=$(i?'y':'x');el.onchange=()=>{if(!ps[sel])return;const val=Math.round(+el.value*100)/100;if(!Number.isFinite(val))return;remember();ps[sel][i]=val;render()}}
$('remove').onclick=()=>{remember();ps.splice(sel,1);sel=Math.min(sel,ps.length-1);if(ps[sel])setFit(ps[sel].slice(2));render()};$('clear').onclick=()=>{remember();ps=[];sel=-1;render()};$('reset').onclick=()=>{remember();ps=examples();sel=ps.length?0:-1;setFit(ps[sel]?ps[sel].slice(2):[32,32,5,.25]);render()};$('undo').onclick=()=>{if(history.length){let [pts,i,v]=JSON.parse(history.pop());ps=pts;sel=i;setFit(v);render()}};

function layout(){return JSON.stringify([ps,...values()])}
function key(){return terrainId+layout()}
function discardLinks(){links.forEach(u=>URL.revokeObjectURL(u));links=[];$('files').replaceChildren()}
async function runCut(withSTL){
 const stamp=key(),[db,dt,b,g]=values();
 if(cache?.stamp===stamp&&(!withSTL||cache.files.length))return cache;
 let out;
 if(worker)out=await callWorker('cut',{ps,db,dt,b,g,withSTL});
 else out=generateParts(ps,db,dt,b,g,withSTL);
 cache={stamp,files:out.files,meshes:out.meshes,offsets:out.offsets};
 return cache;
}
function onLayoutChange(err){
 const valid=!err&&ps.length>0;
 if($('files').dataset.layout!==key())discardLinks();
 $('layoutCode').value=valid&&terrain.builtin?layout():'';
 $('folder').disabled=!ready||!valid;
 clearTimeout(renderTimer);
 if(!inspecting)return;
 $('partInfo').textContent=ps.length?'Selected #'+(sel+1):'No base';
 if(err||!ready){inspector.clear();cache=null;status(err||engineStatus,!!err,true);return}
 if(!ps.length)$('mode').value='holes';
 const needCut=cache?.stamp!==key();
 if(needCut)status('Building cut geometry…',false,true);
 const job=++cutJob;
 renderTimer=setTimeout(async()=>{
  try{
   const res=await runCut(false);if(job!==cutJob)return;
   inspector.loadRaw(res.meshes,res.offsets);
   inspector.display($('mode').value,sel);
   status(ps.length?'Placement valid.':'Click on the model to add a base.',false,true);
  }catch(e){
   if(job!==cutJob)return;
   cache=null;inspector.clear();status(e.message,true);
  }
 },70);
}
function switchTab(v){
 inspecting=v;map.style.display=v?'none':'';$('inspect').hidden=!v;$('front').hidden=v;$('coords').hidden=v;
 $('orient').textContent=v?'Print geometry':'Top · rear';$('hints').textContent=v?'Drag to orbit · Scroll to zoom · Choose a camera to reset':'Click to add · Drag to move · Select a circle to edit';
 $('planTab').classList.toggle('active',!v);$('viewTab').classList.toggle('active',v);render();
}
$('planTab').onclick=()=>switchTab(false);$('viewTab').onclick=()=>switchTab(true);
$('mode').onchange=()=>onLayoutChange(problem(ps,...values()));
document.querySelectorAll('[data-cam]').forEach(b=>b.onclick=()=>inspector.view(b.dataset.cam));
function fileLink(name,blob){
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);links.push(a.href);a.textContent='↓ '+name;a.download=name;$('files').append(a);return a;
}
function fileBlob(name,bytes){return new Blob([bytes],{type:name.endsWith('.scad')?'text/plain':'application/octet-stream'})}
function showFiles(){discardLinks();$('files').dataset.layout=key()}
async function exportSet(){
 const stamp=key();
 try{
  status('Building export ZIP…');$('download').disabled=true;
  const {files}=await runCut(true);
  if(stamp!==key())return;
  showFiles();
  const link=fileLink(terrain.zip,zip(files));
  files.forEach(([n,b])=>fileLink(n,fileBlob(n,b)));
  status('ZIP built. Use the links below for individual files'+(terrain.builtin?', or use Local export if downloads are blocked.':'.'));link.click();
 }catch(e){status(e.message,true)}finally{const err=problem(ps,...values());$('download').disabled=!ready||!!err||!ps.length}
}
$('download').onclick=exportSet;
$('save').onclick=()=>{showFiles();fileLink(terrain.name+'.scad',new Blob([source(ps,...values())],{type:'text/plain'})).click();status(usesBuiltinTemplate(normList(ps,...values()))?'OpenSCAD source ready below.':'OpenSCAD source ready below. It imports '+(terrain.builtin?terrain.name+'-uncut.stl':terrain.uncut)+' from the ZIP.')};
$('folder').hidden=typeof window.showDirectoryPicker!=='function';
$('folder').onclick=async()=>{
 let root;
 try{root=await window.showDirectoryPicker({mode:'readwrite'})}
 catch(e){if(e.name!=='AbortError')status('Folder access unavailable.'+(terrain.builtin?' Use the Local export instructions below.':''),true);return}
 $('folder').disabled=true;
 try{
  status('Building export files…');
  const {files}=await runCut(true);const name='Terrace-'+Date.now()+'-'+crypto.getRandomValues(new Uint16Array(1))[0];
  const dir=await root.getDirectoryHandle(name,{create:true});
  for(const [n,bytes] of files){const handle=await dir.getFileHandle(n,{create:true}),stream=await handle.createWritable();await stream.write(bytes);await stream.close();if((await handle.getFile()).size!==bytes.length)throw Error('File size mismatch: '+n)}
  status('Saved '+files.length+' files to '+root.name+'/'+name);
 }catch(e){status(e.message,true)}finally{$('folder').disabled=!ready||!!problem(ps,...values())||!ps.length}
};
$('layoutCode').onclick=e=>e.target.select();
$('copy').onclick=async()=>{const input=$('layoutCode');input.select();try{await navigator.clipboard.writeText(input.value);status('Layout copied. Paste it into Export layout.cmd.')}catch{input.focus();input.select();status('Press Ctrl+C to copy the selected layout.')}};

// Map background and viewBox follow the current terrain (full model active).
function applyMap(){
 const t=terrain,[bx0,by0,bx1,by1]=t.box,img=$('mapImage');
 map.setAttribute('viewBox',[bx0,-by1,bx1-bx0,by1-by0].join(' '));
 img.setAttribute('href',t.image);['x','y','width','height'].forEach((k,i)=>img.setAttribute(k,t.imageRect[i]));
 $('size').textContent=(isLocalHost?'Offline · ':'Online · ')+t.label;
}
function switchTerrain(t,displayName){
 if(!worker)useTerrain(t);else terrain=t;
 terrainId++;cache=null;inspector.clear();history=[];ps=examples();sel=ps.length?0:-1;lastCount=-1;if(ps[sel])setFit(ps[sel].slice(2));
 $('builtin').disabled=t.builtin;$('modelSize').disabled=t.builtin;$('upAxis').disabled=t.builtin;$('fallback').hidden=!t.builtin||!isLocalHost;
 $('modelName').textContent=t.builtin?'Terrace ruins':displayName;if(t.builtin)$('modelInfo').textContent='Built-in terrace';
 applyMap();render();
}
function finishCustom(t,triCount,displayName){
 const m=t.map;
 t.image=reliefImage(m);t.imageRect=[m.x0-m.cell/2,-(m.y0+(m.ny-1)*m.cell)-m.cell/2,m.nx*m.cell,m.ny*m.cell];
 switchTerrain(t,displayName);
 const extra=t.parts>1?' · '+t.parts+' parts':'';
 $('modelInfo').textContent=Math.round(triCount).toLocaleString()+' triangles · '+t.label+extra;
}
async function rebuildModel(){
 if(terrain.builtin)return;
 const size=+$('modelSize').value;
 if(!(size>0&&Number.isFinite(size))){status('Longest side must be > 0 mm.',true);return}
 const job=++modelJob;setBusy(true);status('Rebuilding model…');
 try{
  await engine;
  const up=$('upAxis').value;
  if(worker){
   const res=await callWorker('rebuildModel',{up,size});if(job!==modelJob)return;
   finishCustom(hydrateTerrain(res.terrain),res.terrain.triCount,$('modelName').textContent);
  }else{
   if(!raw)return;
   const o=orient(raw.tris,up,size,false),t=customTerrain(o.tris,raw.name);t.label=o.size.map(v=>v.toFixed(0)).join(' × ')+' mm';
   if(job!==modelJob)return;
   finishCustom(t,o.tris.length/9,raw.name);
  }
 }catch(e){if(job===modelJob)status(e.message,true)}finally{if(job===modelJob)setBusy(false)}
}
async function loadBuffer(name,buffer){
 const job=++modelJob;setBusy(true);status('Loading '+name+'…');
 await new Promise(r=>setTimeout(r,20));
 try{
  await engine;
  if(worker){
   const res=await callWorker('parseModel',{name,buffer},[buffer]);if(job!==modelJob)return;
   $('upAxis').value=res.up;$('modelSize').value=res.size;
   finishCustom(hydrateTerrain(res.terrain),res.terrain.triCount,res.terrain.name.replace(/-sockets$/,''));
  }else{
   const tris=readModel(name,buffer);
   const up=/\.(glb|gltf|obj)$/i.test(name)?'y':'z',native=modelExtent(tris),size=native>=20?+native.toFixed(1):150;
   const cleanName=name.replace(/\.[^.]+$/,'').replace(/[^\w-]+/g,'_')||'model';
   const o=orient(tris,up,size,false),t=customTerrain(o.tris,cleanName);t.label=o.size.map(v=>v.toFixed(0)).join(' × ')+' mm';
   if(job!==modelJob)return;
   raw={tris,name:cleanName};$('upAxis').value=up;$('modelSize').value=size;
   finishCustom(t,o.tris.length/9,cleanName);
  }
 }catch(e){
  if(job===modelJob)status(e.message,true);
 }finally{if(job===modelJob)setBusy(false)}
}
$('modelFile').onchange=async e=>{
 const f=e.target.files[0];if(!f)return;
 e.target.value='';
 try{await loadBuffer(f.name,await f.arrayBuffer())}catch(err){status(err.message,true)}
};
document.addEventListener('dragover',e=>e.preventDefault());
document.addEventListener('drop',async e=>{
 e.preventDefault();const f=e.dataTransfer?.files?.[0];if(!f)return;
 try{await loadBuffer(f.name,await f.arrayBuffer())}catch(err){status(err.message,true)}
});
$('upAxis').onchange=$('modelSize').onchange=rebuildModel;
async function resetTerrain(){
 raw=null;$('modelFile').value='';$('modelSize').value='';$('upAxis').value='z';
 let target=terrace;
 if(worker){try{const res=await callWorker('useBuiltin');target=hydrateTerrain(res.terrain)}catch{}}
 switchTerrain(target,'Terrace ruins');
}
$('builtin').onclick=resetTerrain;
const engine=worker?callWorker('init').then(res=>{terrain=hydrateTerrain(res.terrain);ready=true;render()}).catch(e=>{engineStatus='Engine failed to load: '+e.message;render()}):setup().then(()=>{ready=true;render()}).catch(e=>{engineStatus='Engine failed to load: '+e.message;render()});
render();
