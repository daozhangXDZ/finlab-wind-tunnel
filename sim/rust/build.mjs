import {execFileSync} from 'node:child_process';
import {copyFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
const cwd=import.meta.dirname;
const target='wasm32-unknown-unknown';
const out=join(cwd,'target');
for(const fine of [false,true]){
  execFileSync('cargo',['build',...(fine?['--features','fine']:[]),'--release','--locked','--target',target,'--target-dir',out],{cwd,stdio:'inherit'});
  copyFileSync(join(out,target,'release','finlab.wasm'),resolve(cwd,'../../public/',fine?'finlab-fine.wasm':'finlab.wasm'));
}
