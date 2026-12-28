// Surface nets for the resolved velocity fluctuation amplitude. Extraction
// uses a 0.5 mm lattice. The probes and the cut planes always use the source grid.
import * as T from 'three/webgpu';
import {palette,bounds} from './field.js';
export function isoField(field,threshold){
 const X=288,Y=56,Z=96,L=X*Y;
 const values=new Float32Array(X*Y*Z),cell=new Int32Array(X*Y*Z);
 let o=0;
 if(field.r===2){
   for(let i=0;i<values.length;i++)values[i]=field.buf[i*9+3]/8192-threshold;
 }else{
   const d=field.buf,dx=9,dy=field.X*9,dz=field.L*9;
   for(let z=0;z<Z;z++)for(let y=0;y<Y;y++)for(let x=0;x<X;x++){
      const j=2*(z*dz+y*dy+x*dx)+3;
      values[o++]=(d[j]+d[j+dx]+d[j+dy]+d[j+dx+dy]+d[j+dz]+d[j+dx+dz]+d[j+dy+dz]+d[j+dx+dy+dz])/65536-threshold;
   }
 }
 const offsets=[0,1,X,X+1,L,L+1,L+X,L+X+1];
 const verts=[],idx=[];
 const edge=[];
 for(let j=0;j<8;j++)for(let d=1;d<=4;d*=2)if(!(j&d))edge.push(j,j|d);
 function quad(i,d1,d2,pos){
    let a=cell[i]-1,b=cell[i-d1]-1,c=cell[i-d1-d2]-1,d=cell[i-d2]-1;
    if(Math.min(a,b,c,d)<0)return;
    if(pos)idx.push(a,b,c,c,d,a);else idx.push(a,d,c,c,b,a);
 }
 for(let z=0;z<Z-1;z++)for(let y=0;y<Y-1;y++)for(let x=0;x<X-1;x++){
   let i=z*L+y*X+x,m=0;
   for(let n=0;n<8;n++)if(values[i+offsets[n]]>=0)m|=1<<n;
   if(m===0||m===255)continue;
   let xx=0,yy=0,zz=0,count=0;
   for(let j=0;j<edge.length;j+=2){
     const a=edge[j],b=edge[j+1];
     if(((m>>a)^(m>>b))&1){
       let va=values[i+offsets[a]],vb=values[i+offsets[b]],t=va/(va-vb);
       xx+=a&1?1:(b&1?t:0);
       yy+=a&2?1:(b&2?t:0);
       zz+=a&4?1:(b&4?t:0);
       count++;
     }
   }
   cell[i]=verts.length/3+1;
   verts.push((x+.5+xx/count)/2-64,(y+.5+yy/count)/2,(z+.5+zz/count)/2-24);
   const inside=m&1;
   if(y&&z&&((m^(m>>1))&1))quad(i,X,L,inside);
   if(z&&x&&((m^(m>>2))&1))quad(i,L,1,inside);
   if(x&&y&&((m^(m>>4))&1))quad(i,1,X,inside);
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(verts,3));g.setIndex(idx);g.computeVertexNormals();
 const colors=palette('ti'),k=Math.min(255,Math.round(threshold/bounds(field.info,'ti')[1]*255))*3;
 const color=new T.Color().setRGB(colors[k]/255,colors[k+1]/255,colors[k+2]/255,T.SRGBColorSpace);
 const material=new T.MeshStandardMaterial({color,roughness:.37,metalness:.12,emissive:color,emissiveIntensity:.21,side:T.DoubleSide,transparent:true,opacity:.52,depthWrite:false});
 const mesh=new T.Mesh(g,material);mesh.renderOrder=3;return mesh;
}
