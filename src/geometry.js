const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const enc=s=>new TextEncoder().encode(s);
let M,base,terrain;
const flights=[[-84,5,3.65,2.55],[-44.75,8,3.65,2.85],[2.45,7,3.75,3]];
function height(y){return flights.reduce((h,[a,n,t,r])=>h+Math.max(0,Math.min(n,Math.floor((y-a)/t+1e-7)+1))*r,19.8)}
// Built-in terrace. Shares the same heightmap interface as custom models so placement works on the full model.
const terrace={builtin:true,name:'terrace-ruins-v2',zip:'Terrace-print-set.zip',image:'assets/terrace.png',
 imageRect:[-80,-92,160,184],label:'160 × 184 mm',
 box:[-80,-92,80,92],area:[-80,-92,80,92],top:175,parts:1,examples:[[20,45],[-18,-27]],
 outside:'Keep the centre on the model.',
 surface:(x,y)=>height(y),lowest:(p,r)=>height(p[1]-r),below:()=>0};
terrain=terrace;
function makeSurfaceOps(map){
 const {x0,y0,cell,nx,ny,top,bot}=map;
 const at=(x,y)=>{const i=Math.round((x-x0)/cell),j=Math.round((y-y0)/cell);return i<0||j<0||i>=nx||j>=ny?-1:j*nx+i};
 // Visit grid cells under a disk that fall inside the grid.
 const disk=(p,r,f)=>{const R=r+cell*0.71;for(let j=Math.max(0,Math.floor((p[1]-R-y0)/cell));j<=Math.min(ny-1,Math.ceil((p[1]+R-y0)/cell));j++)for(let i=Math.max(0,Math.floor((p[0]-R-x0)/cell));i<=Math.min(nx-1,Math.ceil((p[0]+R-x0)/cell));i++){if(Math.hypot(x0+i*cell-p[0],y0+j*cell-p[1])<=R)f(j*nx+i)}};
 return {
  surface:(x,y)=>{const k=at(x,y);return k<0||top[k]===-Infinity?NaN:top[k]},
  lowest:(p,r)=>{let z=Infinity;disk(p,r,k=>{if(top[k]!==-Infinity&&top[k]<z)z=top[k]});return z===Infinity?NaN:z},
  below:()=>0
 };
}
function meshToTris(mesh){
 const {vertProperties:V,triVerts:F,numProp:s}=mesh,out=new Float32Array(F.length*3);
 for(let i=0,o=0;i<F.length;i++){const k=F[i]*s;out[o++]=V[k];out[o++]=V[k+1];out[o++]=V[k+2]}
 return out;
}
async function setup(){
 M=await Module(); M.setup();
 const mesh=new M.Mesh({numProp:3,vertProperties:new Float32Array(decode(DATA.v).buffer),triVerts:new Uint32Array(decode(DATA.f).buffer)});
 base=new M.Manifold(mesh);
 if(base.status()!=='NoError') throw Error('Source geometry: '+base.status());
 terrace.manifold=base;
 const map=heightmap(meshToTris(mesh)),ops=makeSurfaceOps(map);
 terrace.map=map;terrace.area=[map.minX,map.minY,map.maxX,map.maxY];terrace.top=map.maxZ+10;
 terrace.surface=ops.surface;terrace.lowest=ops.lowest;terrace.below=ops.below;
}
function useTerrain(t){if(!terrain.builtin&&terrain!==t&&terrain.manifold)terrain.manifold.delete();terrain=t;base=t.manifold}
// Normalize entry to [x, y, bottomØ, topØ, depth, clearance]. Supports legacy [x, y] + global defaults.
const normBase=(p,db=32,dt=32,b=5,g=0.25)=>p.length>=6?[p[0],p[1],p[2],p[3],p[4],p[5]]:[p[0],p[1],db,dt,b,g];
const normList=(ps,db,dt,b,g)=>ps.map(p=>normBase(p,db,dt,b,g));
// Seat floor: lowest surface point inside the widest opening minus depth, clamped at Z=0 (allows through-holes).
function floorZ(p,db,dt,depth,gap,target=terrain){const lo=target.lowest(p,Math.max(db,dt)/2+gap);return Number.isFinite(lo)?Math.max(0,lo-depth):NaN}
function problem(ps,db=32,dt=32,b=5,g=0.25,target=terrain){
 const entries=normList(ps,db,dt,b,g),[x0,y0,x1,y1]=target.area;
 if(!entries.length&&!(db>0&&dt>0&&b>0&&g>=0&&Number.isFinite(db+dt+b+g)))return 'Use diameters > 0, depth > 0 and clearance >= 0 mm.';
 for(let i=0;i<entries.length;i++){
  const [x,y,d0,d1,dep,gap]=entries[i];
  if(!(d0>0&&d1>0&&dep>0&&gap>=0&&Number.isFinite(d0+d1+dep+gap)))return 'Use diameters > 0, depth > 0 and clearance >= 0 mm.';
  if(!Number.isFinite(x+y)||x<x0||x>x1||y<y0||y>y1)return target.outside;
  if(!Number.isFinite(floorZ([x,y],d0,d1,dep,gap,target)))return target.outside;
  const ri=Math.max(d0,d1)/2+gap;
  for(let j=0;j<i;j++){
   const [a,c,ad0,ad1,,ag]=entries[j],rj=Math.max(ad0,ad1)/2+ag;
   if(Math.hypot(x-a,y-c)<ri+rj-1e-6)return 'Openings cannot overlap.';
  }
 }
 return '';
}
const usesBuiltinTemplate=(entries,target=terrain)=>{
 if(!target.builtin||!entries.length)return false;
 const [,,d0,d1,dep,gap]=entries[0];
 if(!entries.every(e=>e[2]===d0&&e[3]===d1&&e[4]===dep&&e[5]===gap))return false;
 const r=Math.max(d0,d1)/2+gap;
 return entries.every(([x,y])=>Math.abs(x)+r<=38.7&&y-r>=-87&&y+r<=64.5);
};
function source(ps,db=32,dt=32,b=5,g=0.25,target=terrain){
 const entries=normList(ps,db,dt,b,g);
 if(usesBuiltinTemplate(entries,target)){
  const [,,d0,d1,dep,gap]=entries[0],xy=entries.map(([x,y])=>[x,y]);
  return DATA.scad.replace('bottom_diameter = 32;','bottom_diameter = '+d0+';').replace('top_diameter = 32;','top_diameter = '+d1+';').replace('seat_depth = 5;', 'seat_depth = '+dep+';').replace('side_clearance = 0.25;', 'side_clearance = '+gap+';').replace(/socket_xy = .*;/,'socket_xy = '+JSON.stringify(xy)+';');
 }
 const modelFile=target.builtin?target.name+'-uncut.stl':target.uncut;
 const specs=entries.map(([x,y,d0,d1,dep,gap])=>[x,y,+target.lowest([x,y],Math.max(d0,d1)/2+gap).toFixed(3),d0,d1,dep,gap]);
 return `// ${target.name} - miniature base sockets, millimetres.
// Generated by the Terrace base editor. Keep ${modelFile} beside this file.
// Press F6 to render, then File > Export > Export as STL.

/* [Output] */
output_part = "Terrain"; // [Terrain,Insert,Plate,Set,Assembled,Uncut]
insert_number = 1; // [1:1:50]

/* [Hidden] */
model_file = "${modelFile}";
// [X, Y, Z, bottom_diameter, top_diameter, seat_depth, side_clearance]
// Z = lowest surface point inside each opening, measured by the editor.
socket_specs = ${JSON.stringify(specs)};
model_top = ${target.top.toFixed(2)};
E = 0.055;
N = len(socket_specs);
function bottom(s) = max(0, s[2]-s[5]);
function ib(s) = s[3]/2;
function it(s) = s[4]/2;
module model() import(model_file, convexity=10);
module punch_open(s,thru=false) {
    z = bottom(s);
    extra = (thru && z <= 0) ? 0.2 : 0;
    translate([s[0],s[1],z-extra]) cylinder(r=max(ib(s),it(s))+s[6],h=model_top-z+extra,$fn=160);
}
module punch_insert(s) {
    z = bottom(s);
    translate([s[0],s[1],z]) {
        cylinder(r1=ib(s),r2=it(s),h=s[5],$fn=160);
        translate([0,0,s[5]-E]) cylinder(r=it(s),h=model_top-z-s[5]+E,$fn=160);
    }
}
module socket_terrain() difference() { model(); for(s=socket_specs) punch_open(s,true); }
module fitted_insert(s) intersection() { model(); punch_insert(s); }
module fitted_plate(s) {
    r_in = min(ib(s),it(s)); r_out = max(ib(s),it(s));
    intersection() {
        difference() {
            model();
            intersection() {
                translate([0,0,-1]) model();
                translate([1,0,-1]) model();
                translate([-1,0,-1]) model();
                translate([0,1,-1]) model();
                translate([0,-1,-1]) model();
            }
        }
        translate([s[0],s[1],bottom(s)]) difference() {
            cylinder(r=r_out,h=model_top-bottom(s),$fn=160);
            if(r_in>0 && r_in<r_out) translate([0,0,-0.1]) cylinder(r=r_in,h=model_top-bottom(s)+0.2,$fn=160);
        }
    }
}
module print_insert(s) translate([-s[0],-s[1],-bottom(s)]) fitted_insert(s);
if(output_part=="Uncut") model();
if(output_part=="Terrain") socket_terrain();
if(output_part=="Insert") {
    assert(insert_number>=1 && insert_number<=N,"Select a valid insert_number.");
    print_insert(socket_specs[insert_number-1]);
}
if(output_part=="Plate") {
    assert(insert_number>=1 && insert_number<=N,"Select a valid insert_number.");
    s = socket_specs[insert_number-1];
    translate([-s[0],-s[1],-bottom(s)]) fitted_plate(s);
}
if(output_part=="Set") {
    step = N ? max([for(s=socket_specs) max(s[3],s[4])]) + 5 : 40;
    for(i=[0:1:N-1]) translate([i*step,0,0]) print_insert(socket_specs[i]);
}
if(output_part=="Assembled") {
    color("Ivory") socket_terrain();
    for(s=socket_specs) { color("Goldenrod") fitted_insert(s); color("SteelBlue") fitted_plate(s); }
}
`;
}
function stl(obj){
 if(obj.status()!=='NoError') throw Error('Geometry error: '+obj.status());
 if(obj.isEmpty()) throw Error('Cut produced an empty part. Move the centre onto solid geometry.');
 const {triVerts:F,vertProperties:V,numProp:stride}=obj.getMesh(), count=F.length/3;
 const buf=new Uint8Array(84+count*50),view=new DataView(buf.buffer);view.setUint32(80,count,true);
 let k=84;
 for(let i=0;i<F.length;i+=3){
  const a=F[i]*stride,l=F[i+1]*stride,c=F[i+2]*stride;
  const ax=V[a],ay=V[a+1],az=V[a+2],lx=V[l],ly=V[l+1],lz=V[l+2],cx=V[c],cy=V[c+1],cz=V[c+2];
  const ex=lx-ax,ey=ly-ay,ez=lz-az,ux=cx-ax,uy=cy-ay,uz=cz-az;
  const nx=ey*uz-ez*uy,ny=ez*ux-ex*uz,nz=ex*uy-ey*ux;
  const inv=1/(Math.hypot(nx,ny,nz)||1);
  view.setFloat32(k,nx*inv,true);view.setFloat32(k+4,ny*inv,true);view.setFloat32(k+8,nz*inv,true);
  view.setFloat32(k+12,ax,true);view.setFloat32(k+16,ay,true);view.setFloat32(k+20,az,true);
  view.setFloat32(k+24,lx,true);view.setFloat32(k+28,ly,true);view.setFloat32(k+32,lz,true);
  view.setFloat32(k+36,cx,true);view.setFloat32(k+40,cy,true);view.setFloat32(k+44,cz,true);
  k+=50;
 }return buf;
}
// Unpacked flat position + normal arrays for the WebGL/2D viewer (avoids STL encode->decode).
function meshBuffers(obj){
 const {triVerts:F,vertProperties:V,numProp:s}=obj.getMesh(),count=F.length/3;
 const positions=new Float32Array(count*9),normals=new Float32Array(count*3);
 for(let i=0,p=0,n=0;i<F.length;i+=3){
  const a=F[i]*s,l=F[i+1]*s,c=F[i+2]*s;
  const ax=V[a],ay=V[a+1],az=V[a+2],lx=V[l],ly=V[l+1],lz=V[l+2],cx=V[c],cy=V[c+1],cz=V[c+2];
  positions[p++]=ax;positions[p++]=ay;positions[p++]=az;
  positions[p++]=lx;positions[p++]=ly;positions[p++]=lz;
  positions[p++]=cx;positions[p++]=cy;positions[p++]=cz;
  const ex=lx-ax,ey=ly-ay,ez=lz-az,ux=cx-ax,uy=cy-ay,uz=cz-az;
  const nx=ey*uz-ez*uy,ny=ez*ux-ex*uz,nz=ex*uy-ey*ux,inv=1/(Math.hypot(nx,ny,nz)||1);
  normals[n++]=nx*inv;normals[n++]=ny*inv;normals[n++]=nz*inv;
 }
 return {positions,normals};
}
function generateParts(ps,db=32,dt=32,b=5,g=0.25,withSTL=true){
 const entries=normList(ps,db,dt,b,g),err=problem(entries,db,dt,b,g);if(err)throw Error(err);if(!base)throw Error('Geometry engine unavailable. Save the SCAD instead.');
 const files=[],meshes=[],offsets=[],owned=[],use=x=>{owned.push(x);return x};let cutTerrain=base;
 const ringAt=(x,y,z,H,a,b)=>use(use(use(new M.CrossSection(a>0?[[[a,0],[b,0],[b,H],[a,H]]]:[[[0,0],[b,0],[b,H],[0,H]]])).revolve(160)).translate([x,y,z]));
 try{
 entries.forEach(([x,y,d0,d1,dep,gap],i)=>{
  const z=floorZ([x,y],d0,d1,dep,gap),H=terrain.top-z,rMax=Math.max(d0,d1)/2,rMin=Math.min(d0,d1)/2,rOpen=rMax+gap,z0=z<=0?-0.2:0;
  const openProf=use(new M.CrossSection([[[0,z0],[rOpen,z0],[rOpen,H],[0,H]]]));
  cutTerrain=use(cutTerrain.subtract(use(use(openProf.revolve(160)).translate([x,y,z]))));
  const plugProf=use(new M.CrossSection([[[0,0],[d0/2,0],[d1/2,dep],[d1/2,H],[0,H]]]));
  const plug=use(use(use(base.intersect(use(use(plugProf.revolve(160)).translate([x,y,z])))).translate([-x,-y,-z])).simplify(0.001));
  if(plug.status()!=='NoError')throw Error('Geometry error: '+plug.status());
  if(plug.isEmpty())throw Error('Insert #'+(i+1)+' is empty. Move the centre onto solid geometry.');
  meshes.push(meshBuffers(plug));offsets.push([x,y,z,i,0]);
  if(withSTL)files.push(['insert-'+String(i+1).padStart(2,'0')+'.stl',stl(plug)]);
  // Connected 1 mm shell plate across treads and vertical risers.
  const rIn=d0!==d1?rMin:0,ch=use(base.intersect(ringAt(x,y,z,H,Math.max(0,rIn-2),rMax+2)));
  let inner=use(ch.translate([0,0,-1]));
  for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]])inner=use(inner.intersect(use(ch.translate([dx,dy,-1]))));
  const rawPlate=use(use(ch.subtract(inner)).intersect(ringAt(x,y,z,H,rIn,rMax)).simplify(0.001));
  if(rawPlate.status()==='NoError'&&!rawPlate.isEmpty()){
   const pz=rawPlate.boundingBox().min[2],plate=use(rawPlate.translate([-x,-y,-pz]));
   meshes.push(meshBuffers(plate));offsets.push([x,y,pz,i,1]);
   if(withSTL)files.push(['plate-'+String(i+1).padStart(2,'0')+'.stl',stl(plate)]);
  }
 });
 const finalTerrain=use(cutTerrain.simplify(0.001));
 if(finalTerrain.status()!=='NoError')throw Error('Geometry error: '+finalTerrain.status());
 if(finalTerrain.isEmpty())throw Error('Cut removed the entire model.');
 meshes.unshift(meshBuffers(finalTerrain));offsets.unshift([0,0,0,-1,0]);
 if(withSTL){
  files.unshift([terrain.name+'.stl',stl(finalTerrain)]);
  files.push([terrain.name+'.scad',enc(source(entries,db,dt,b,g))]);
  if(!usesBuiltinTemplate(entries))files.push([terrain.builtin?terrain.name+'-uncut.stl':terrain.uncut,stl(base)]);
 }
 return {files,meshes,offsets};
 }finally{owned.reverse().forEach(x=>x.delete())}
}
function generate(ps,db,dt,b,g){return generateParts(ps,db,dt,b,g,true).files}

// Weld identical Float32 vertices (normalizing -0 to +0) and drop repeated-index triangles only.
// Rehashes dynamically so high-vertex triangle soups never loop forever.
function weldTris(tris){
 const nTri=tris.length/9;
 const f32=tris instanceof Float32Array?tris:new Float32Array(tris);
 const u32=new Uint32Array(f32.buffer,f32.byteOffset,f32.length);
 let cap=1;while(cap<Math.max(16,nTri*2))cap*=2;
 let mask=cap-1,table=new Int32Array(cap).fill(-1);
 let vData=new Float32Array(Math.max(12,Math.min(nTri*3,nTri*9))),vCount=0;
 let vu=new Uint32Array(vData.buffer,vData.byteOffset,vData.length);
 const rehash=()=>{
  cap*=2;mask=cap-1;table=new Int32Array(cap).fill(-1);
  for(let i=0;i<vCount;i++){
   const vo=i*3;let h=(Math.imul(vu[vo],73856093)^Math.imul(vu[vo+1],19349663)^Math.imul(vu[vo+2],83492791))&mask;
   while(table[h]!==-1)h=(h+1)&mask;table[h]=i;
  }
 };
 const tv=new Uint32Array(nTri*3);let tCount=0;
 const norm=u=>u===0x80000000?0:u;
 for(let t=0;t<nTri;t++){
  const b=t*9;let a,c,d;
  for(let k=0;k<3;k++){
   const o=b+k*3,x=norm(u32[o]),y=norm(u32[o+1]),z=norm(u32[o+2]);
   let h=(Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(z,83492791))&mask,idx;
   while(true){
    idx=table[h];
    if(idx===-1){
     if((vCount+1)*10>=cap*7){
      rehash();
      h=(Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(z,83492791))&mask;
      while(table[h]!==-1)h=(h+1)&mask;
     }
     idx=vCount++;
     if(vCount*3>vData.length){const g=new Float32Array(vData.length*2);g.set(vData);vData=g;vu=new Uint32Array(vData.buffer)}
     const vo=idx*3;vu[vo]=x;vu[vo+1]=y;vu[vo+2]=z;table[h]=idx;break;
    }
    const vo=idx*3;if(vu[vo]===x&&vu[vo+1]===y&&vu[vo+2]===z)break;
    h=(h+1)&mask;
   }
   if(k===0)a=idx;else if(k===1)c=idx;else d=idx;
  }
  if(a===c||c===d||a===d)continue;
  tv[tCount++]=a;tv[tCount++]=c;tv[tCount++]=d;
 }
 return {vertProperties:vData.slice(0,vCount*3),triVerts:tv.slice(0,tCount)};
}
function edgeDiagnostics(triVerts){
 const counts=new Map();
 for(let i=0;i<triVerts.length;i+=3){
  const a=triVerts[i],b=triVerts[i+1],c=triVerts[i+2];
  for(let e=0;e<3;e++){
   const u=e===0?a:e===1?b:c,v=e===0?b:e===1?c:a;
   const key=u<v?u*67108864+v:v*67108864+u;
   counts.set(key,(counts.get(key)||0)+1);
  }
 }
 let openEdges=0,nonManifoldEdges=0;
 for(const cnt of counts.values()){if(cnt===1)openEdges++;else if(cnt>2)nonManifoldEdges++}
 return {openEdges,nonManifoldEdges};
}
// Loaded model: tris = flat x,y,z list, 9 numbers per triangle, in mm, Z up, centred, resting on Z=0.
function customTerrain(tris,name){
 if(!M)throw Error('Geometry engine still loading. Try again in a moment.');
 const w=weldTris(tris);
 const mesh=new M.Mesh({numProp:3,vertProperties:w.vertProperties,triVerts:w.triVerts});
 const fail=s=>{
  const d=edgeDiagnostics(w.triVerts);
  const parts=[d.openEdges?d.openEdges.toLocaleString()+' open edges':'',d.nonManifoldEdges?d.nonManifoldEdges.toLocaleString()+' non-manifold edges':''].filter(Boolean);
  return Error('Model is not watertight ('+s+'). '+(parts.length?parts.join(', ')+'. ':'')+'Repair or remesh it, then load again.');
 };
 let man;try{man=new M.Manifold(mesh)}catch(e){throw fail(e.message)}
 if(man.status()!=='NoError'){const s=man.status();man.delete();throw fail(s)}
 if(man.isEmpty()){man.delete();throw Error('Model has no solid volume.')}
 const pieces=man.decompose(),parts=pieces.length;pieces.forEach(x=>x.delete());
 const map=heightmap(tris),ops=makeSurfaceOps(map);
 const t={builtin:false,name:name+'-sockets',uncut:name+'-uncut.stl',zip:name+'-print-set.zip',manifold:man,parts,map,
  box:[map.x0-4,map.y0-4,map.x0+(map.nx-1)*map.cell+4,map.y0+(map.ny-1)*map.cell+4],
  area:[map.minX,map.minY,map.maxX,map.maxY],top:map.maxZ+10,
  outside:'Keep the centre on the model.',
  surface:ops.surface,lowest:ops.lowest,below:ops.below};
 t.examples=(map.maxX-map.minX>=60&&map.maxY-map.minY>=60&&!problem([[0,0]],32,32,5,.25,t))?[[0,0]]:[];
 return t;
}
// Top and bottom surface heights on a regular XY grid (cell centres at x0+i*cell, y0+j*cell).
function heightmap(tris){
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity,maxZ=-Infinity;
 for(let i=0;i<tris.length;i+=3){const x=tris[i],y=tris[i+1],z=tris[i+2];if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y;if(z>maxZ)maxZ=z}
 const cell=Math.max(0.2,Math.max(maxX-minX,maxY-minY)/900),x0=minX,y0=minY;
 const nx=Math.ceil((maxX-minX)/cell)+1,ny=Math.ceil((maxY-minY)/cell)+1;
 const top=new Float32Array(nx*ny).fill(-Infinity),bot=new Float32Array(nx*ny).fill(Infinity);
 for(let t=0;t<tris.length;t+=9){
  const ax=tris[t],ay=tris[t+1],az=tris[t+2],bx=tris[t+3],by=tris[t+4],bz=tris[t+5],cx=tris[t+6],cy=tris[t+7],cz=tris[t+8];
  const area=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax);if(Math.abs(area)<1e-12)continue;
  const i0=Math.max(0,Math.ceil((Math.min(ax,bx,cx)-x0)/cell-1e-6)),i1=Math.min(nx-1,Math.floor((Math.max(ax,bx,cx)-x0)/cell+1e-6));
  const j0=Math.max(0,Math.ceil((Math.min(ay,by,cy)-y0)/cell-1e-6)),j1=Math.min(ny-1,Math.floor((Math.max(ay,by,cy)-y0)/cell+1e-6));
  for(let j=j0;j<=j1;j++)for(let i=i0;i<=i1;i++){
   const px=x0+i*cell,py=y0+j*cell;
   const u=((bx-px)*(cy-py)-(by-py)*(cx-px))/area,v=((cx-px)*(ay-py)-(cy-py)*(ax-px))/area,w=1-u-v;
   if(u<-1e-6||v<-1e-6||w<-1e-6)continue;
   const z=u*az+v*bz+w*cz,k=j*nx+i;if(z>top[k])top[k]=z;if(z<bot[k])bot[k]=z;
  }
 }
 return {x0,y0,cell,nx,ny,top,bot,minX,minY,maxX,maxY,maxZ};
}
const CRC_TABLE=(()=>{const t=new Uint32Array(256);for(let i=0;i<256;i++){let j=i;for(let a=0;a<8;a++)j=(j>>>1)^((j&1)?0xedb88320:0);t[i]=j>>>0}return t})();
function zip(files){
 const chunks=[],directory=[];let offset=0;
 const u16=(...ns)=>ns.flatMap(n=>[n&255,n>>>8&255]),u32=(...ns)=>ns.flatMap(n=>u16(n,n>>>16));
 for(const [path,bytes] of files){
  const key=enc(path);let crc=-1;for(let i=0;i<bytes.length;i++)crc=CRC_TABLE[(crc^bytes[i])&255]^(crc>>>8);
  const meta=[...u16(20,0,0,0,33),...u32(~crc,bytes.length,bytes.length),...u16(key.length,0)];
  const h=new Uint8Array([...u32(0x04034b50),...meta,...key]);chunks.push(h,bytes);
  directory.push(new Uint8Array([...u32(0x02014b50),...u16(20),...meta,...u16(0,0,0),...u32(0,offset),...key]));offset+=h.length+bytes.length;
 }
 const end=new Uint8Array([...u32(0x06054b50),...u16(0,0,files.length,files.length),...u32(directory.reduce((s,d)=>s+d.length,0),offset),0,0]);
 return new Blob([...chunks,...directory,end],{type:'application/zip'});
}
