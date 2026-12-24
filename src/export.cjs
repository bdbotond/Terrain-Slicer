// Optional Windows export for webviews where downloads or file pickers are disabled.
// Reads a plain JSON layout. No HTTP server, shell input or network access.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const readline = require('node:readline');
const baseDir = path.resolve(__dirname,'..');
const line = readline.createInterface({input:process.stdin,output:process.stdout});
line.question('Layout > ',async answer=>{
  line.close();
  try {
    if(answer.length>4096)throw Error('Layout too long.');
    const layout=JSON.parse(answer.trim()||'[[[20,45],[-18,-27]],32,32,5,0.25]');
    if(!Array.isArray(layout)||layout.length!==5||!Array.isArray(layout[0])||!layout[0].length||layout[0].length>50||!layout.slice(1).every(Number.isFinite)||!layout[0].every(p=>Array.isArray(p)&&(p.length===2||p.length===6)&&p.every(Number.isFinite)))throw Error('Paste the complete layout line from Local export.');
    const ctx=vm.createContext({console,performance,atob,TextDecoder,TextEncoder,Blob,layout,setTimeout,clearTimeout,WebAssembly:undefined},{codeGeneration:{strings:false,wasm:false}});
    for(const file of ['vendor/manifold-static.js','assets/terrain.js','src/geometry.js']){
      vm.runInContext(fs.readFileSync(path.join(baseDir,file),'utf8'),ctx,{filename:file});
    }
    const {files,archive}=await vm.runInContext('(async()=>{await setup();const files=generate(...layout);return {files,archive:await zip(files).arrayBuffer()}})()',ctx);
    const root=path.join(baseDir,'exports');
    fs.mkdirSync(root,{recursive:true});
    const folder=fs.mkdtempSync(path.join(root,'Terrace-'+new Date().toISOString().slice(0,19).replaceAll(':','-')+'-'));
    for(const [name,data] of [...files,['Terrace-print-set.zip',new Uint8Array(archive)]]){
      const dest=path.join(folder,name);fs.writeFileSync(dest,data,{flag:'wx'});
      if(!fs.readFileSync(dest).equals(Buffer.from(data)))throw Error('Check failed: '+name);
      console.log(name,'—',data.length,'bytes');
    }
    console.log('Saved to:\n'+folder);
  }catch(e){console.error('Could not export:',e.message);process.exitCode=1}
});
