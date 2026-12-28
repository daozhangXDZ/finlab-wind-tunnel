import {createServer} from 'node:http';
import {createReadStream,existsSync,statSync,readdirSync,readFileSync} from 'node:fs';
import {spawn} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
process.chdir(path.dirname(fileURLToPath(import.meta.url)));
const base=path.resolve('public'),port=Number(process.env.PORT||4178);
let job=null;
function manifest(){
 return readdirSync('public/data').filter(x=>x.endsWith('.json')).map(x=>{try{return JSON.parse(readFileSync('public/data/'+x,'utf8'))}catch{return null}}).filter(Boolean);
}
const server=createServer((req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1'),route=url.pathname;
 const json=(v,status=200)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(v))};
 if(!['localhost','127.0.0.1'].includes((req.headers.host||'').split(':')[0]))return json({},403);
 if(route==='/api/cases'||route==='/cases.json')return json({cases:manifest(),job,canSolve:process.platform==='darwin'&&process.arch==='arm64'});
 if(route==='/api/refine'&&req.method==='POST'){
   if(req.headers.origin!=='http://'+req.headers.host||req.headers['x-finlab']!=='refine')return json({},403);
   const key=url.searchParams.get('id');
   if(!/^(plate[3468]|offset[46]|pin6)-[123]$/.test(key))return json({},400);
   if(job?.running||existsSync('public/data/'+key+'x.json'))return json({job},409);
   const [pair,U]=key.split('-');
   job={id:key+'x',running:true,progress:0};
   const child=spawn('sh',['-c','sh sim/build.sh && exec sim/finlab "$@"','solver',pair.slice(0,-1),pair.slice(-1),U,'4','results/'+key+'x']);
   child.stdout.on('data',d=>{let s=d.toString(), m=s.match(/flow (\d+)\/(\d+)/);if(m)job.progress=Math.round(+m[1]/+m[2]*85); if(s.includes('heat '))job.progress=90;process.stdout.write(s)});
   child.stderr.pipe(process.stderr);
   child.once('close',code=>{job.running=false;job.error=code!==0;job.progress=code===0?100:0});
   return json({job});
 }
 if(req.method!=='GET'&&req.method!=='HEAD')return json({},405);
 const file=path.resolve(base,'.'+(route==='/'?'/index.html':route));
 if(!file.startsWith(base+'/')||!existsSync(file)||!statSync(file).isFile())return json({},404);
 res.writeHead(200,{'Content-Type':({'.wasm':'application/wasm','.js':'text/javascript','.css':'text/css','.glb':'model/gltf-binary','.html':'text/html;charset=utf-8','.svg':'image/svg+xml','.json':'application/json'})[path.extname(file)]||'application/octet-stream','Content-Length':statSync(file).size,'Cache-Control':'no-cache'});
 createReadStream(file).pipe(res);
});
server.listen(port,'127.0.0.1',()=>console.log('Finlab http://127.0.0.1:'+port));
