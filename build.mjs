import {copyFileSync,readFileSync,readdirSync,mkdirSync,writeFileSync} from 'node:fs';
import {examples} from './src/model.js';
import {build} from 'esbuild';
await build({entryPoints:['src/main.js'], bundle:true,format:'esm',target:'es2022',minify:true,legalComments:'linked',outfile:'public/app.js',alias:{three:'three'},plugins:[{name:'gpu',setup(b){b.onResolve({filter:/^three$/},()=>({path:import.meta.dirname+'/node_modules/three/build/three.webgpu.js'}))}}]});

await build({entryPoints:['sim/rust/worker.js'],bundle:true,format:'esm',target:'es2022',minify:true,loader:{'.wgsl':'text'},outfile:'public/solver-worker.js'});

const cases=readdirSync('public/data').filter(f=>f.endsWith('.json')).map(f=>JSON.parse(readFileSync('public/data/'+f)));
const save=(name,data)=>writeFileSync(name,JSON.stringify(data,null,2)+'\n');
save('public/cases.json',{cases});
save('public/features.json',examples(cases));
copyFileSync('src/model.js','public/model.js');
for(const f of ['fins.json','fins.onnx'])copyFileSync('models/'+f,'public/'+f);
if(process.argv.includes('--web')){
  mkdirSync('web/data',{recursive:true});
  const included=['plate4-2'];
  for(const file of ['index.html','style.css','model.js','fins.json','fins.onnx','app.js','app.js.LEGAL.txt','tunnel.glb','finlab.wasm','finlab-fine.wasm','solver-worker.js'])
    copyFileSync('public/'+file,'web/'+file);
  for(const id of included)for(const ext of ['json','bin']){
    const f='data/'+id+'.'+ext;
    copyFileSync('public/'+f,'web/'+f);
  }
  const standard=cases.filter(c=>c.res===2);
  save('web/cases.json',{cases:standard,included});
  save('web/features.json',examples(standard));
}
