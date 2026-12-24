// Self-check: node src/selftest.cjs  (uses Meshy's Node or Node 20+)
// Covers full-model placement, tapered sockets, weldTris cleanup/rehash, diagnostics, and STL/OBJ/GLB loading.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert');
const dir=path.resolve(__dirname,'..');
for(const f of ['vendor/manifold-static.js','assets/terrain.js','src/geometry.js','src/models.js'])vm.runInThisContext(fs.readFileSync(path.join(dir,f),'utf8'),{filename:f});
const near=(a,b,tol,msg)=>assert(Math.abs(a-b)<=tol,msg+': '+a+' vs '+b);
const verts=bytes=>{const v=new DataView(bytes.buffer,bytes.byteOffset),n=v.getUint32(80,true),out=[];for(let j=0;j<n;j++)for(let k=0;k<3;k++)out.push([0,1,2].map(a=>v.getFloat32(96+50*j+12*k+4*a,true)));return out};
const radiusAt=(bytes,z)=>Math.max(...verts(bytes).filter(p=>Math.abs(p[2]-z)<0.05).map(p=>Math.hypot(p[0],p[1])));
const terraceBox=bytes=>{const v=verts(bytes),x=v.map(p=>p[0]),y=v.map(p=>p[1]);return [Math.min(...x),Math.max(...x),Math.min(...y),Math.max(...y)]};
const cubeOBJ=s=>'v 0 0 0\nv S 0 0\nv S S 0\nv 0 S 0\nv 0 0 S\nv S 0 S\nv S S S\nv 0 S S\nf 1 4 3 2\nf 5 6 7 8\nf 1 2 6 5\nf 2 3 7 6\nf 3 4 8 7\nf 4 1 5 8\n'.replaceAll('S',s);
function cubeGLB(s,unindexed=false){
 const tris=readOBJ(cubeOBJ(s)),pos=new Float32Array(tris.length);
 for(let i=0;i<tris.length;i+=3){pos[i]=tris[i];pos[i+1]=tris[i+2];pos[i+2]=-tris[i+1]}
 const prim=unindexed?{attributes:{POSITION:0}}:{attributes:{POSITION:0},indices:1};
 const idx=new Uint16Array(pos.length/3);for(let i=0;i<idx.length;i++)idx[i]=i;
 const posBuf=Buffer.from(pos.buffer),idxBuf=Buffer.from(idx.buffer);
 const acc=[{bufferView:0,componentType:5126,count:pos.length/3,type:'VEC3'}];
 const bvs=[{buffer:0,byteLength:posBuf.byteLength}];
 let bin=posBuf;
 if(!unindexed){acc.push({bufferView:1,componentType:5123,count:idx.length,type:'SCALAR'});bvs.push({buffer:0,byteOffset:posBuf.byteLength,byteLength:idxBuf.byteLength});bin=Buffer.concat([posBuf,idxBuf])}
 const json=JSON.stringify({asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,translation:[100,5,-7]}],meshes:[{primitives:[prim]}],accessors:acc,bufferViews:bvs,buffers:[{byteLength:bin.byteLength}]});
 const j=Buffer.from(json.padEnd(Math.ceil(json.length/4)*4,' ')),h=Buffer.alloc(12),jh=Buffer.alloc(8),bh=Buffer.alloc(8);
 h.writeUInt32LE(0x46546C67,0);h.writeUInt32LE(2,4);h.writeUInt32LE(12+8+j.length+8+bin.length,8);
 jh.writeUInt32LE(j.length,0);jh.writeUInt32LE(0x4E4F534A,4);bh.writeUInt32LE(bin.length,0);bh.writeUInt32LE(0x004E4942,4);
 const all=Buffer.concat([h,jh,j,bh,bin]);return all.buffer.slice(all.byteOffset,all.byteOffset+all.length);
}
(async()=>{
 await setup();
 // 1. Full-model placement on built-in terrace (no stair corridor lock).
 assert.equal(problem([[20,45],[-18,-27]],32,32,5,.25),'');
 assert.equal(problem([[0,0]],32,32,5,.25),'');
 assert.match(problem([[90,0]],32,32,5,.25),/on the model/);
 assert.match(problem([[0,0],[20,0]],32,32,5,.25),/overlap/);
 assert.equal(problem([[0,0],[32.5,0]],32,32,5,.25),'','touching 0 mm gap allowed');
 assert.equal(problem([[0,0]],60,60,15,0),'','wide diameter/depth and 0 clearance allowed');
 // 2. Tapered socket: bottom at z=0, top at z=depth, constant above.
 let files=generate([[20,45]],30,34,5,.25);
 assert.deepEqual(files.map(f=>f[0]),['terrace-ruins-v2.stl','insert-01.stl','plate-01.stl','terrace-ruins-v2.scad']);
 near(radiusAt(files[1][1],0),15,0.08,'bottom radius at floor');
 near(radiusAt(files[1][1],5),17,0.08,'top radius at floor + depth');
 const scad=new TextDecoder().decode(files.find(([n])=>n==='terrace-ruins-v2.scad')[1]);
 assert(scad.includes('bottom_diameter = 30;')&&scad.includes('top_diameter = 34;'),'SCAD parameters');
 // 2b. Built-in terrace placement outside original corridor must include terrace-ruins-v2-uncut.stl.
 const outFiles=generate([[45,45]],18,18,4,.25);
 assert.deepEqual(outFiles.map(f=>f[0]),['terrace-ruins-v2.stl','insert-01.stl','plate-01.stl','terrace-ruins-v2.scad','terrace-ruins-v2-uncut.stl']);
 assert(new TextDecoder().decode(outFiles.find(([n])=>n==='terrace-ruins-v2.scad')[1]).includes('model_file = "terrace-ruins-v2-uncut.stl"'),'out-of-corridor SCAD imports uncut STL');
 // 2c. Stair cover plate must be 1 single connected piece (no disconnected riser strips).
 const stairFiles=generate([[-18,-27]],32,24,5,.25);
 const sp=stairFiles.find(([n])=>n==='plate-01.stl');assert(sp,'stair plate-01.stl exported');
 const st=customTerrain(orient(readModel('plate.stl',sp[1].buffer.slice(sp[1].byteOffset,sp[1].byteOffset+sp[1].byteLength)),'z').tris,'plate');
 assert.equal(st.parts,1,'stair 1 mm cover plate is one connected piece');
 useTerrain(terrace);
 // 3. weldTris welds -0/+0, drops repeated-index triangles, and preserves collinear stitching faces.
 const cleanTest=new Float32Array([
  -0,0,0, 1,0,0, 0,1,0,
  0,0,0,  0,0,0, 0,1,0, // repeated vertex index -> dropped
  0,0,0,  2,0,0, 4,0,0, // collinear stitching triangle -> preserved
  0,0,0,  0,1,0, 0,0,1
 ]);
 const w=weldTris(cleanTest);
 assert.equal(w.triVerts.length/3,3,'repeated-index dropped, collinear preserved');
 assert.equal(w.vertProperties.length/3,6,'-0.0 welded with +0.0 (no extra vertex)');
 // 4. weldTris rehash + shared-vertex lookup check (forces rehash, then re-uses earlier vertices).
 const soup=new Float32Array(9*80);
 for(let i=0;i<64;i++){const o=i*9,b=i*10;soup[o]=b;soup[o+1]=0;soup[o+2]=0;soup[o+3]=b+1;soup[o+4]=0;soup[o+5]=0;soup[o+6]=b;soup[o+7]=1;soup[o+8]=0}
 // Triangles 64..79 share vertices from before the rehash (must weld to existing indices, not create duplicates).
 for(let i=0;i<16;i++){const o=(64+i)*9,b=i*10;soup[o]=b;soup[o+1]=0;soup[o+2]=0;soup[o+3]=b+1;soup[o+4]=0;soup[o+5]=0;soup[o+6]=b+10;soup[o+7]=1;soup[o+8]=0}
 const ws=weldTris(soup);
 assert.equal(ws.vertProperties.length/3,192,'rehash preserved hash table integrity for shared lookups');
 // 5. STL round trip of uncut terrace as a loaded model.
 const terraceSTL=stl(base),buf=terraceSTL.buffer.slice(terraceSTL.byteOffset,terraceSTL.byteOffset+terraceSTL.byteLength);
 let o=orient(readModel('terrace.stl',buf),'z'),t=customTerrain(o.tris,'terrace');
 near(o.size[0],160,0.5,'terrace width');
 const zb=floorZ([20,45],32,32,5,.25),box=terraceBox(terraceSTL);
 useTerrain(t);
 const q=[20-(box[0]+box[1])/2,45-(box[2]+box[3])/2];
 assert.equal(problem([q],32,32,5,.25),'');
 near(floorZ(q,32,32,5,.25),zb,0.35,'measured vs nominal floor');
 files=generate([q],32,32,5,.25);
 assert.deepEqual(files.map(f=>f[0]),['terrace-sockets.stl','insert-01.stl','plate-01.stl','terrace-sockets.scad','terrace-uncut.stl']);
 // 6. OBJ cube, 40 mm: floor = top - depth, edge placement allowed when centre is on model.
 useTerrain(customTerrain(orient(readModel('c.obj',new TextEncoder().encode(cubeOBJ(40)).buffer),'z').tris,'cube'));
 near(floorZ([0,0],32,32,5,.25),35,1e-6,'cube floor');
 assert.equal(problem([[15,0]],32,32,5,.25),'');
 assert.match(problem([[30,0]],32,32,5,.25),/on the model/);
 files=generate([[0,0]],34,30,5,.25);
 const plateFile=files.find(([n])=>n==='plate-01.stl');
 assert(plateFile,'plate-01.stl exported');
 near(radiusAt(files[1][1],0),17,0.08,'cube insert bottom radius');
 near(radiusAt(files[1][1],5),15,0.08,'cube insert top radius');
 near(Math.max(...verts(plateFile[1]).map(p=>p[2])),1,0.05,'cube ring plate 1 mm thick');
 const equalFiles=generate([[0,0]],32,32,5,.25);
 assert(equalFiles.some(([n])=>n==='plate-01.stl'),'equal-diameter 1 mm cap plate exported');
 // Non-manifold diagnostics: single open triangle sheet.
 const openSheet=new Float32Array([0,0,0,10,0,0,0,10,0, 10,0,0,10,10,0,0,10,0, 0,0,0,0,10,0,0,0,10, 0,0,0,0,0,10,10,0,0]);
 assert.throws(()=>customTerrain(openSheet,'open'),/open edges/);
 // 7. Thin model allows through-hole at Z=0 and cuts cleanly even when splitting a part.
 const thin=orient(readModel('thin.obj',new TextEncoder().encode(cubeOBJ(25)).buffer),'z');
 for(let i=2;i<thin.tris.length;i+=3)thin.tris[i]*=0.2; // 25 x 25 x 5 mm slab
 useTerrain(customTerrain(thin.tris,'thin'));
 assert.equal(problem([[0,0]],15,15,4,.25),'');
 near(floorZ([0,0],15,15,4,.25),1,1e-6,'thin slab floor');
 near(floorZ([0,0],15,15,10,.25),0,1e-6,'through-hole clamped at Z=0');
 assert.equal(generate([[0,0]],26,26,10,0).length,5,'splitting cut exports without throwing');
 // 8. GLB cubes (indexed + unindexed), Y up, node transform + scaling to 60 mm.
 for(const unindexed of [false,true]){
  o=orient(readModel('c.glb',cubeGLB(40,unindexed)),'y',60);
  assert.deepEqual(o.size.map(Math.round),[60,60,60]);
  useTerrain(customTerrain(o.tris,'glb'));
  near(floorZ([0,0],32,32,5,.25),55,1e-4,'glb floor');
 }
 // 9. Built-in terrace matches assets/terrace.stl and cuts cleanly as custom terrain.
 const terracePath=path.join(dir,'assets','terrace.stl');
 assert(fs.existsSync(terracePath),'assets/terrace.stl must exist');
 const tb=fs.readFileSync(terracePath);
 const to=orient(readModel('terrace.stl',tb.buffer.slice(tb.byteOffset,tb.byteOffset+tb.byteLength)),'z');
 const tt=customTerrain(to.tris,'terrace');
 assert.equal(tt.manifold.numTri(),terrace.manifold.numTri(),'terrace.stl matches baked built-in mesh');
 useTerrain(tt);
 assert.equal(problem([[0,0]],30,34,5,.25),'');
 assert.equal(generate([[0,0]],30,34,5,.25).length,5,'terrace.stl export files');
 // 10. Mixed-size bases edited independently (24 mm landing + 40->32 mm stairs).
 useTerrain(terrace);
 const mixed=[[20,45,24,24,4,0.2],[-18,-27,40,32,6,0.25]];
 assert.equal(problem(mixed),'','mixed sizes valid');
 assert.match(problem([[0,0,20,20,4,0],[29,0,40,40,4,0]]),/overlap/,'mixed radii overlap check');
 assert.equal(problem([[0,0,20,20,4,0],[30,0,40,40,4,0]]),'','mixed radii touching allowed');
 const mf=generate(mixed);
 assert.deepEqual(mf.map(f=>f[0]),['terrace-ruins-v2.stl','insert-01.stl','plate-01.stl','insert-02.stl','plate-02.stl','terrace-ruins-v2.scad','terrace-ruins-v2-uncut.stl']);
 near(radiusAt(mf[1][1],0),12,0.08,'mixed insert #1 radius 12 mm');
 near(radiusAt(mf[3][1],0),20,0.08,'mixed insert #2 bottom radius 20 mm');
 near(radiusAt(mf[3][1],6),16,0.08,'mixed insert #2 top radius 16 mm');
 assert(new TextDecoder().decode(mf[5][1]).includes('socket_specs = '),'mixed SCAD writes socket_specs');
 useTerrain(terrace);
 console.log('selftest ok');
})().catch(e=>{console.error(e);process.exit(1)});
