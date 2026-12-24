// 3D inspector: prefers WebGL (smooth on multi-million-triangle models) and falls back to a 2D software renderer.
function createInspector(canvas,onPresetChange){
 const palette=[[228,219,197],[92,214,185],[255,179,83],[138,176,204]];
 const cameras={iso:[34,28],front:[0,0],right:[90,0],back:[180,0],above:[0,90]};
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const gl=canvas.getContext('webgl2',{antialias:true})||canvas.getContext('webgl',{antialias:true});
 if(gl)return createWebGLInspector(canvas,gl,palette,cameras,clamp,onPresetChange);
 return createCanvas2DInspector(canvas,palette,cameras,clamp,onPresetChange);
}
function parseSTL(bytes){
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),count=view.getUint32(80,true);
 const positions=new Float32Array(count*9),normals=new Float32Array(count*3);
 for(let j=0;j<count;j++){
  const start=84+50*j;
  normals[3*j]=view.getFloat32(start,true);normals[3*j+1]=view.getFloat32(start+4,true);normals[3*j+2]=view.getFloat32(start+8,true);
  for(let a=0;a<9;a++)positions[9*j+a]=view.getFloat32(start+12+4*a,true);
 }
 return {positions,normals};
}
function createWebGLInspector(canvas,gl,palette,cameras,clamp,onPresetChange){
 let az=34,el=28,zoom=1,frame=0,drag=null,items=[],part='holes',chosen=0,contextLost=false;
 const vsSrc=`
  attribute vec3 aPos;
  attribute vec3 aNorm;
  uniform mat4 uMVP;
  uniform vec3 uOffset;
  uniform float uSA, uCA, uSE, uCE;
  varying float vShade;
  void main(){
   gl_Position=uMVP*vec4(aPos+uOffset,1.0);
   float facing=(aNorm.x*uSA-aNorm.y*uCA)*uCE+aNorm.z*uSE;
   vShade=clamp(0.57+0.27*aNorm.z-0.20*(aNorm.x*uCA+aNorm.y*uSA)+0.20*facing,0.32,1.12);
  }`;
 const fsSrc=`
  precision mediump float;
  uniform vec3 uColor;
  varying float vShade;
  void main(){gl_FragColor=vec4(uColor*vShade,1.0);}`;
 const compile=(type,src)=>{const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s};
 const prog=gl.createProgram();
 gl.attachShader(prog,compile(gl.VERTEX_SHADER,vsSrc));gl.attachShader(prog,compile(gl.FRAGMENT_SHADER,fsSrc));
 gl.linkProgram(prog);gl.useProgram(prog);
 const loc={
  pos:gl.getAttribLocation(prog,'aPos'),norm:gl.getAttribLocation(prog,'aNorm'),
  mvp:gl.getUniformLocation(prog,'uMVP'),off:gl.getUniformLocation(prog,'uOffset'),
  col:gl.getUniformLocation(prog,'uColor'),
  sa:gl.getUniformLocation(prog,'uSA'),ca:gl.getUniformLocation(prog,'uCA'),se:gl.getUniformLocation(prog,'uSE'),ce:gl.getUniformLocation(prog,'uCE')
 };
 gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);gl.cullFace(gl.BACK);
 const disposeItem=it=>{if(it.posBuf)gl.deleteBuffer(it.posBuf);if(it.normBuf)gl.deleteBuffer(it.normBuf)};
 const clearItems=()=>{items.forEach(disposeItem);items=[]};
 function upload({positions,normals},meta){
  const off=meta.slice(0,3),hole=meta[3],plate=meta[4];
  const vCount=positions.length/3,vNorm=new Float32Array(positions.length);
  for(let i=0,j=0;i<normals.length;i+=3){
   const nx=normals[i],ny=normals[i+1],nz=normals[i+2];
   vNorm[j++]=nx;vNorm[j++]=ny;vNorm[j++]=nz;
   vNorm[j++]=nx;vNorm[j++]=ny;vNorm[j++]=nz;
   vNorm[j++]=nx;vNorm[j++]=ny;vNorm[j++]=nz;
  }
  let xmin=Infinity,ymin=Infinity,zmin=Infinity,xmax=-Infinity,ymax=-Infinity,zmax=-Infinity;
  for(let i=0;i<positions.length;i+=3){
   const x=positions[i],y=positions[i+1],z=positions[i+2];
   if(x<xmin)xmin=x;if(x>xmax)xmax=x;if(y<ymin)ymin=y;if(y>ymax)ymax=y;if(z<zmin)zmin=z;if(z>zmax)zmax=z;
  }
  const posBuf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,posBuf);gl.bufferData(gl.ARRAY_BUFFER,positions,gl.STATIC_DRAW);
  const normBuf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,normBuf);gl.bufferData(gl.ARRAY_BUFFER,vNorm,gl.STATIC_DRAW);
  return {posBuf,normBuf,vCount,off,hole,plate,box:[xmin,ymin,zmin,xmax,ymax,zmax]};
 }
 const request=()=>{if(!frame)frame=requestAnimationFrame(paint)};
 function paint(){
  frame=0;if(contextLost)return;
  const size=canvas.getBoundingClientRect();if(!size.width||!size.height)return;
  const k=Math.min(devicePixelRatio||1,2);
  const W=Math.max(1,Math.round(size.width*k)),H=Math.max(1,Math.round(size.height*k));
  if(canvas.width!==W)canvas.width=W;if(canvas.height!==H)canvas.height=H;
  gl.viewport(0,0,W,H);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  const a=az*Math.PI/180,e=el*Math.PI/180,ca=Math.cos(a),sa=Math.sin(a),ce=Math.cos(e),se=Math.sin(e);
  const tBox=items[0]?.box,lift=tBox?Math.max(12,(tBox[5]-tBox[2])*0.45):38;
  const active=[];let xmin=Infinity,ymin=Infinity,zmin=Infinity,xmax=-Infinity,ymax=-Infinity,zmax=-Infinity;
  items.forEach(it=>{
   if((part==='single'&&(it.hole!==chosen||it.plate))||(part==='holes'&&it.hole>=0))return;
   let [dx,dy,dz]=part==='single'?[0,0,0]:it.off;
   if(part==='lifted'&&it.hole>=0)dz+=it.plate?lift*1.35:lift;
   const b=it.box;
   for(let cx=0;cx<2;cx++)for(let cy=0;cy<2;cy++)for(let cz=0;cz<2;cz++){
    const x=(cx?b[3]:b[0])+dx,y=(cy?b[4]:b[1])+dy,z=(cz?b[5]:b[2])+dz;
    const l=x*sa-y*ca,u=x*ca+y*sa,t=-(l*se-z*ce),d=l*ce+z*se;
    if(u<xmin)xmin=u;if(u>xmax)xmax=u;if(t<ymin)ymin=t;if(t>ymax)ymax=t;if(d<zmin)zmin=d;if(d>zmax)zmax=d;
   }
   active.push({it,dx,dy,dz});
  });
  if(!active.length)return;
  const uw=Math.max(1e-3,xmax-xmin),uh=Math.max(1e-3,ymax-ymin),ud=Math.max(1e-3,zmax-zmin);
  const s=zoom*0.90*Math.min(W/uw,H/uh);
  const sx=2*s/W,sy=2*s/H,sz=2/(ud*2.5);
  const cx=(xmin+xmax)/2,cy=(ymin+ymax)/2,cz=(zmin+zmax)/2;
  // Column-major orthographic MVP: u=x*ca+y*sa, t=-(l*se-z*ce), d=l*ce+z*se where l=x*sa-y*ca.
  const mvp=new Float32Array([
   ca*sx,-sa*se*sy,-sa*ce*sz,0,
   sa*sx, ca*se*sy, ca*ce*sz,0,
   0,     ce*sy,   -se*sz,   0,
   -cx*sx,-cy*sy,   cz*sz,   1
  ]);
  gl.uniformMatrix4fv(loc.mvp,false,mvp);
  gl.uniform1f(loc.sa,sa);gl.uniform1f(loc.ca,ca);gl.uniform1f(loc.se,se);gl.uniform1f(loc.ce,ce);
  gl.enableVertexAttribArray(loc.pos);gl.enableVertexAttribArray(loc.norm);
  for(const {it,dx,dy,dz} of active){
   const c=palette[it.hole<0?0:it.plate?3:it.hole===chosen?2:1];
   gl.uniform3f(loc.off,dx,dy,dz);
   gl.uniform3f(loc.col,c[0]/255,c[1]/255,c[2]/255);
   gl.bindBuffer(gl.ARRAY_BUFFER,it.posBuf);gl.vertexAttribPointer(loc.pos,3,gl.FLOAT,false,0,0);
   gl.bindBuffer(gl.ARRAY_BUFFER,it.normBuf);gl.vertexAttribPointer(loc.norm,3,gl.FLOAT,false,0,0);
   gl.drawArrays(gl.TRIANGLES,0,it.vCount);
  }
 }
 canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();contextLost=true});
 canvas.addEventListener('webglcontextrestored',()=>{contextLost=false;request()});
 canvas.onpointerdown=ev=>{drag=[ev.clientX,ev.clientY,az,el];canvas.setPointerCapture(ev.pointerId)};
 canvas.onpointermove=ev=>{if(!drag)return;az=drag[2]-(ev.clientX-drag[0])*0.5;el=clamp(drag[3]+(ev.clientY-drag[1])*0.5,-89,90);onPresetChange?.('');request()};
 canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=()=>{drag=null;request()};
 canvas.onwheel=ev=>{ev.preventDefault();zoom=clamp(zoom*Math.exp(-ev.deltaY*0.001),0.5,3.5);request()};
 new ResizeObserver(request).observe(canvas);
 const metaAt=(offsets,len,i)=>{const o=offsets.length===len?offsets[i]:i?offsets[i-1]:[0,0,0];return o.length>=5?o:[o[0],o[1],o[2],offsets.length===len?(i?i-1:-1):i-1,0]};
 return {
  load(files,offsets){clearItems();const stls=files.filter(([name])=>name.endsWith('.stl'));items=stls.map(([,bytes],i)=>upload(parseSTL(bytes),metaAt(offsets,stls.length,i)));request()},
  loadRaw(meshes,offsets){clearItems();items=meshes.map((m,i)=>upload(m,metaAt(offsets,meshes.length,i)));request()},
  view(name){[az,el]=cameras[name];zoom=1;onPresetChange?.(name);request()},
  display(mode,selected){part=mode;chosen=selected;request()},
  clear(){clearItems();request()}
 };
}
function createCanvas2DInspector(canvas,palette,cameras,clamp,onPresetChange){
 const context=canvas.getContext('2d');
 let az=34,el=28,zoom=1,frame=0,drag=null,items=[],part='holes',chosen=0;
 const request=()=>{if(!frame)frame=requestAnimationFrame(paint)};
 function paint(){
  frame=0;
  const size=canvas.getBoundingClientRect();if(!size.width||!size.height)return;
  const k=Math.min(devicePixelRatio||1,drag?1:1.8,1150/Math.max(size.width,size.height));
  const W=Math.max(1,Math.round(size.width*k)),H=Math.max(1,Math.round(size.height*k));
  if(canvas.width!==W)canvas.width=W;if(canvas.height!==H)canvas.height=H;
  context.clearRect(0,0,W,H);if(!items.length)return;
  const image=context.createImageData(W,H),pix=image.data,depth=new Float32Array(W*H).fill(-1e6);
  const a=az*Math.PI/180,e=el*Math.PI/180,ca=Math.cos(a),sa=Math.sin(a),ce=Math.cos(e),se=Math.sin(e);
  let zmin=Infinity,zmax=-Infinity;
  if(items[0]){const v=items[0].positions;for(let i=2;i<v.length;i+=3){if(v[i]<zmin)zmin=v[i];if(v[i]>zmax)zmax=v[i]}}
  const lift=Number.isFinite(zmax-zmin)?Math.max(12,(zmax-zmin)*0.45):38;
  const pieces=[];let xmin=Infinity,ymin=Infinity,xmax=-Infinity,ymax=-Infinity;
  items.forEach(it=>{
   const {positions:v,normals,off,hole,plate}=it;
   if((part==='single'&&(hole!==chosen||plate))||(part==='holes'&&hole>=0))return;
   let [dx,dy,dz]=part==='single'?[0,0,0]:off;if(part==='lifted'&&hole>=0)dz+=plate?lift*1.35:lift;
   const p=new Float32Array(v.length);
   for(let i=0;i<v.length;i+=3){
    const x=v[i]+dx,y=v[i+1]+dy,z=v[i+2]+dz,l=x*sa-y*ca;
    const u=x*ca+y*sa,t=l*se-z*ce;
    p[i]=u;p[i+1]=t;p[i+2]=l*ce+z*se;
    if(u<xmin)xmin=u;if(u>xmax)xmax=u;if(t<ymin)ymin=t;if(t>ymax)ymax=t;
   }
   pieces.push({p,normals,color:palette[hole<0?0:plate?3:hole===chosen?2:1]});
  });
  if(!pieces.length)return;
  const s=zoom*0.90*Math.min(W/Math.max(1e-3,xmax-xmin),H/Math.max(1e-3,ymax-ymin)),X=W/2-(xmax+xmin)*s/2,Y=H/2-(ymax+ymin)*s/2;
  for(const {p,normals:n,color} of pieces){
   for(let i=0;i<p.length;i+=3){p[i]=p[i]*s+X;p[i+1]=p[i+1]*s+Y}
   for(let i=0,j=0;i<p.length;i+=9,j+=3){
    const x=p[i],y=p[i+1],z=p[i+2],ax=p[i+3]-x,ay=p[i+4]-y,bx=p[i+6]-x,by=p[i+7]-y;
    const area=ax*by-ay*bx;if(area>=-1e-7)continue;
    const l=Math.max(0,Math.ceil(x+Math.min(0,ax,bx))),r=Math.min(W-1,Math.floor(x+Math.max(0,ax,bx)));
    const top=Math.max(0,Math.ceil(y+Math.min(0,ay,by))),bt=Math.min(H-1,Math.floor(y+Math.max(0,ay,by)));
    const nx=n[j],ny=n[j+1],nz=n[j+2];
    const facing=(nx*sa-ny*ca)*ce+nz*se;
    const shade=clamp(0.57+0.27*nz-0.20*(nx*ca+ny*sa)+0.20*facing,0.32,1.12);
    const R=color[0]*shade,G=color[1]*shade,B=color[2]*shade;
    for(let py=top;py<=bt;py++)for(let px=l;px<=r;px++){
     const u=((px-x)*by-(py-y)*bx)/area,v=((py-y)*ax-(px-x)*ay)/area;
     if(u<-1e-6||v<-1e-6||u+v>1.000001)continue;
     const Z=z+(p[i+5]-z)*u+(p[i+8]-z)*v,t=py*W+px;
     if(Z<depth[t])continue;
     depth[t]=Z;pix[t*4]=R;pix[t*4+1]=G;pix[t*4+2]=B;pix[t*4+3]=255;
    }
   }
  }
  for(let t=W+1;t<depth.length-W-1;t++)if(depth[t]>-1e5){
   const front=Math.max(depth[t-W],depth[t-1],depth[t+W],depth[t+1])-depth[t];
   if(front*s>1.8)for(let a=0;a<3;a++)pix[t*4+a]*=0.65;
  }
  context.putImageData(image,0,0);
 }
 canvas.onpointerdown=ev=>{drag=[ev.clientX,ev.clientY,az,el];canvas.setPointerCapture(ev.pointerId)};
 canvas.onpointermove=ev=>{if(!drag)return;az=drag[2]-(ev.clientX-drag[0])*0.5;el=clamp(drag[3]+(ev.clientY-drag[1])*0.5,-89,90);onPresetChange?.('');request()};
 canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=()=>{drag=null;request()};
 canvas.onwheel=ev=>{ev.preventDefault();zoom=clamp(zoom*Math.exp(-ev.deltaY*0.001),0.5,3.5);request()};
 new ResizeObserver(request).observe(canvas);
 const metaAt=(offsets,len,i)=>{const o=offsets.length===len?offsets[i]:i?offsets[i-1]:[0,0,0];return o.length>=5?o:[o[0],o[1],o[2],offsets.length===len?(i?i-1:-1):i-1,0]};
 return {
  load(files,offsets){const stls=files.filter(([name])=>name.endsWith('.stl'));items=stls.map(([,bytes],i)=>{const m=metaAt(offsets,stls.length,i);return {...parseSTL(bytes),off:m.slice(0,3),hole:m[3],plate:m[4]}});request()},
  loadRaw(meshes,offsets){items=meshes.map((x,i)=>{const m=metaAt(offsets,meshes.length,i);return {...x,off:m.slice(0,3),hole:m[3],plate:m[4]}});request()},
  view(name){[az,el]=cameras[name];zoom=1;onPresetChange?.(name);request()},
  display(mode,selected){part=mode;chosen=selected;request()},
  clear(){items=[];request()}
 };
}
