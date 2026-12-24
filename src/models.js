// Reads STL (binary/ASCII), OBJ and glTF/GLB into a flat Float32Array: x,y,z per vertex, 9 numbers per triangle.
function readModel(name,buffer){
 const dot=name.lastIndexOf('.'),ext=dot>=0?name.slice(dot+1).toLowerCase():'';
 const tris=ext==='stl'?readSTL(buffer):ext==='obj'?readOBJ(new TextDecoder().decode(buffer)):ext==='glb'||ext==='gltf'?readGLTF(buffer,ext):null;
 if(!tris)throw Error('Unsupported file type'+(ext?' .'+ext:'')+'. Use STL, OBJ, GLB or glTF.');
 if(tris.length<36)throw Error('No usable triangles found in '+name+'.');
 for(let i=0;i<tris.length;i++)if(!Number.isFinite(tris[i]))throw Error('Model contains invalid coordinates in '+name+'.');
 return tris;
}
function isAsciiSTL(buffer){
 const head=new TextDecoder().decode(buffer.slice(0,Math.min(256,buffer.byteLength))).trimStart();
 return /^solid\b/i.test(head)&&!/[^\x09\x0a\x0d\x20-\x7e]/.test(head.slice(0,128));
}
function readSTL(buffer){
 if(buffer.byteLength>=84){
  const view=new DataView(buffer),n=view.getUint32(80,true),expected=84+50*n;
  if(n>0&&(expected===buffer.byteLength||(expected<=buffer.byteLength&&expected+4096>=buffer.byteLength&&!isAsciiSTL(buffer)))){
   const t=new Float32Array(9*n);
   for(let j=0;j<n;j++)for(let a=0;a<9;a++)t[9*j+a]=view.getFloat32(96+50*j+4*a,true);
   return t;
  }
 }
 if(buffer.byteLength>40*1024*1024)throw Error('Large ASCII STL is not supported. Convert it to binary STL.');
 const out=[];for(const m of new TextDecoder().decode(buffer).matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g))out.push(+m[1],+m[2],+m[3]);
 return new Float32Array(out);
}
function readOBJ(text){
 const v=[],out=[];
 for(const line of text.split('\n')){
  const s=line.trim().split(/\s+/);
  if(s[0]==='v')v.push([+s[1],+s[2],+s[3]]);
  else if(s[0]==='f'){
   const ids=s.slice(1).map(w=>{const k=parseInt(w);return k<0?v.length+k:k-1});
   if(ids.some(k=>!v[k]))throw Error('OBJ face uses a missing vertex.');
   for(let i=1;i+1<ids.length;i++)for(const k of [ids[0],ids[i],ids[i+1]])out.push(v[k][0],v[k][1],v[k][2]);
  }
 }
 return new Float32Array(out);
}
function readGLTF(buffer,ext){
 let json,bin;
 if(ext==='glb'){
  const view=new DataView(buffer);if(view.getUint32(0,true)!==0x46546C67)throw Error('Not a GLB file.');
  for(let at=12;at+8<=buffer.byteLength;){const len=view.getUint32(at,true),type=view.getUint32(at+4,true),data=buffer.slice(at+8,at+8+len);
   if(type===0x4E4F534A)json=JSON.parse(new TextDecoder().decode(data));else if(type===0x004E4942)bin=data;at+=8+len}
 }else json=JSON.parse(new TextDecoder().decode(buffer));
 if(json.extensionsRequired?.length)throw Error('Compressed glTF ('+json.extensionsRequired.join(', ')+') is not supported. Export it uncompressed.');
 const buffers=(json.buffers||[]).map(b=>{
  if(b.uri===undefined)return bin;
  if(b.uri.startsWith('data:'))return Uint8Array.from(atob(b.uri.slice(b.uri.indexOf(',')+1)),c=>c.charCodeAt(0)).buffer;
  throw Error('External .bin files are not supported. Use GLB or embedded glTF.');
 });
 const comp={5120:[1,'getInt8',Int8Array],5121:[1,'getUint8',Uint8Array],5122:[2,'getInt16',Int16Array],5123:[2,'getUint16',Uint16Array],5125:[4,'getUint32',Uint32Array],5126:[4,'getFloat32',Float32Array]};
 function accessor(i,isIndex=false){
  const a=json.accessors[i],bv=json.bufferViews[a.bufferView],n={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type],[bytes,get,Arr]=comp[a.componentType];
  const view=new DataView(buffers[bv.buffer]),stride=bv.byteStride||bytes*n,start=(bv.byteOffset||0)+(a.byteOffset||0);
  const out=isIndex?new Uint32Array(a.count*n):new Float32Array(a.count*n);
  if(stride===bytes*n&&!isIndex&&Arr===Float32Array&&(start%4)===0)return new Float32Array(buffers[bv.buffer],start,a.count*n);
  for(let k=0;k<a.count;k++)for(let c=0;c<n;c++)out[k*n+c]=view[get](start+k*stride+c*bytes,true);
  return out;
 }
 // Column-major 4x4 matrices, as in glTF.
 const mul=(a,b)=>{const r=[];for(let i=0;i<4;i++)for(let j=0;j<4;j++){let s=0;for(let k=0;k<4;k++)s+=a[k*4+j]*b[i*4+k];r[i*4+j]=s}return r};
 const local=n=>{if(n.matrix)return n.matrix;const [x,y,z,w]=n.rotation||[0,0,0,1],[sx,sy,sz]=n.scale||[1,1,1],[tx,ty,tz]=n.translation||[0,0,0];
  return [(1-2*(y*y+z*z))*sx,2*(x*y+z*w)*sx,2*(x*z-y*w)*sx,0,2*(x*y-z*w)*sy,(1-2*(x*x+z*z))*sy,2*(y*z+x*w)*sy,0,2*(x*z+y*w)*sz,2*(y*z-x*w)*sz,(1-2*(x*x+y*y))*sz,0,tx,ty,tz,1]};
 const chunks=[];let total=0;
 function visit(i,parent){
  const node=json.nodes[i],m=mul(parent,local(node));
  // Mirrored transforms flip triangle winding; swap two corners to keep normals outward.
  const flip=m[0]*(m[5]*m[10]-m[9]*m[6])-m[4]*(m[1]*m[10]-m[9]*m[2])+m[8]*(m[1]*m[6]-m[5]*m[2])<0;
  if(node.mesh!==undefined)for(const p of json.meshes[node.mesh].primitives){
   if((p.mode??4)!==4)continue;
   const pos=accessor(p.attributes.POSITION,false),idx=p.indices!==undefined?accessor(p.indices,true):null;
   const count=idx?Math.floor(idx.length/3):Math.floor(pos.length/9),arr=new Float32Array(count*9);
   let o=0;
   for(let t=0;t<count;t++){
    const t3=t*3,i0=idx?idx[t3]:t3,i1=idx?idx[t3+(flip?2:1)]:t3+(flip?2:1),i2=idx?idx[t3+(flip?1:2)]:t3+(flip?1:2);
    for(const k of [i0,i1,i2]){const x=pos[3*k],y=pos[3*k+1],z=pos[3*k+2];
     arr[o++]=m[0]*x+m[4]*y+m[8]*z+m[12];arr[o++]=m[1]*x+m[5]*y+m[9]*z+m[13];arr[o++]=m[2]*x+m[6]*y+m[10]*z+m[14]}
   }
   chunks.push(arr);total+=arr.length;
  }
  for(const c of node.children||[])visit(c,m);
 }
 const children=new Set((json.nodes||[]).flatMap(n=>n.children||[]));
 const roots=json.scenes?.[json.scene??0]?.nodes??(json.nodes||[]).map((_,i)=>i).filter(i=>!children.has(i));
 roots.forEach(i=>visit(i,[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]));
 if(chunks.length===1)return chunks[0];
 const out=new Float32Array(total);let off=0;for(const c of chunks){out.set(c,off);off+=c.length}return out;
}
// Zero-allocation bounding-box extent.
function modelExtent(tris){
 let lx=Infinity,ly=Infinity,lz=Infinity,hx=-Infinity,hy=-Infinity,hz=-Infinity;
 for(let i=0;i<tris.length;i+=3){
  const x=tris[i],y=tris[i+1],z=tris[i+2];
  if(x<lx)lx=x;if(x>hx)hx=x;if(y<ly)ly=y;if(y>hy)hy=y;if(z<lz)lz=z;if(z>hz)hz=z;
 }
 return Math.max(hx-lx,hy-ly,hz-lz);
}
// Rotate to Z up, scale so the longest side is `size` mm (native units if omitted), centre X/Y, rest on Z=0.
function orient(tris,up,size,inPlace=false){
 const t=inPlace&&tris instanceof Float32Array?tris:new Float32Array(tris.length);
 let lx=Infinity,ly=Infinity,lz=Infinity,hx=-Infinity,hy=-Infinity,hz=-Infinity;
 for(let i=0;i<t.length;i+=3){
  let x=tris[i],y=tris[i+1],z=tris[i+2];
  if(up==='y'){const ny=-z;z=y;y=ny}
  t[i]=x;t[i+1]=y;t[i+2]=z;
  if(x<lx)lx=x;if(x>hx)hx=x;if(y<ly)ly=y;if(y>hy)hy=y;if(z<lz)lz=z;if(z>hz)hz=z;
 }
 const dx=hx-lx,dy=hy-ly,dz=hz-lz,native=Math.max(dx,dy,dz),s=size?size/native:1;
 const sx=(lx+hx)/2,sy=(ly+hy)/2,sz=lz;
 for(let i=0;i<t.length;i+=3){t[i]=(t[i]-sx)*s;t[i+1]=(t[i+1]-sy)*s;t[i+2]=(t[i+2]-sz)*s}
 return {tris:t,native,size:[dx*s,dy*s,dz*s]};
}
// Shaded top view of a heightmap as a PNG data URL (browser only).
function reliefImage({nx,ny,cell,top,maxZ}){
 const canvas=document.createElement('canvas');canvas.width=nx;canvas.height=ny;
 const ctx=canvas.getContext('2d'),img=ctx.createImageData(nx,ny),L=[-0.5,0.5,0.7];
 let minZ=Infinity;for(let i=0;i<top.length;i++)if(top[i]>-Infinity&&top[i]<minZ)minZ=top[i];
 const h=(i,j)=>{const z=top[Math.max(0,Math.min(ny-1,j))*nx+Math.max(0,Math.min(nx-1,i))];return z>-Infinity?z:minZ};
 for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
  const z=top[j*nx+i],o=4*((ny-1-j)*nx+i);if(z===-Infinity)continue;
  const dx=(h(i+1,j)-h(i-1,j))/(2*cell),dy=(h(i,j+1)-h(i,j-1))/(2*cell),len=Math.hypot(dx,dy,1);
  const light=0.45+0.75*Math.max(0,(-dx*L[0]-dy*L[1]+L[2])/len),f=(z-minZ)/Math.max(1e-6,maxZ-minZ);
  img.data[o]=(70+170*f)*light;img.data[o+1]=(95+140*f)*light;img.data[o+2]=(85+120*f)*light;img.data[o+3]=255;
 }
 ctx.putImageData(img,0,0);return canvas.toDataURL();
}
