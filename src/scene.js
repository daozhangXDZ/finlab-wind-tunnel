import * as T from 'three/webgpu';
import {previewPaths} from './design.js';
import {isoField} from './isofield.js';
import {attribute, uniform, vec4, vec3, float, cameraProjectionMatrix, modelViewMatrix, positionGeometry, viewport, smoothstep, abs, fract, mix, max, dot} from 'three/tsl';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {streamlines,palette,bounds,value,clamp} from './field.js';
const V=(...a)=>new T.Vector3(...a);
function remove(o){o.removeFromParent();o.traverse(m=>{if(m.isInstancedMesh)m.dispose();m.geometry?.dispose();m.material?.map?.dispose();m.material?.dispose()})}
const lin=Array.from({length:256},(_,i)=>T.ColorManagement.colorSpaceToWorking(new T.Color().setRGB(i/255,0,0),T.SRGBColorSpace).r);
const lutIndex=(v,min,max)=>clamp(Math.round(255*(v-min)/(max-min)),0,255)*3;
function flowMesh(paths,clock,arrow,weight){
 let size=paths.reduce((n,p)=>n+p.length,0),pos=new Float32Array(size*6),tan=new Float32Array(size*6),style=new Float32Array(size*6),col=new Float32Array(size*6),index=[];
 let k=0;
 paths.forEach((path,id)=>{
   const seed=(id*.61803398)%1;
   path.forEach((p,i)=>{
     const prev=path[Math.max(i-1,0)],next=path[Math.min(i+1,path.length-1)];
     const fade=clamp(Math.min(i,path.length-1-i)/8,0,1)*(.65+.35*seed);
     for(let dir of [-1,1]){
       pos.set(p.slice(0,3),k*3);
       tan.set([next[0]-prev[0],next[1]-prev[1],next[2]-prev[2]],k*3);
       style.set([p[3]/18+seed,dir,fade],k*3);
       k++;
     }
     if(i)index.push(k-4,k-3,k-2,k-2,k-3,k-1);
   });
 });
 let g=new T.BufferGeometry();
 for(let [name,data] of Object.entries({position:pos,tangentDir:tan,flowStyle:style,flowColor:col}))g.setAttribute(name,new T.BufferAttribute(data,3));
 g.setIndex(index);
 const mat=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true});
 const path=attribute('flowStyle','vec3'),color=attribute('flowColor','vec3');
 const view=modelViewMatrix.mul(vec4(positionGeometry,1));
 const tangent=modelViewMatrix.mul(vec4(attribute('tangentDir','vec3'),0)).xyz;
 const across=tangent.cross(view.xyz).normalize();
 const wide=max(float(.082),abs(view.z).mul(2.16).div(viewport.w)).mul(weight);
 mat.vertexNode=cameraProjectionMatrix.mul(view.add(vec4(across.mul(wide).mul(path.y),0)));
 const t=fract(path.x.sub(clock)),s=abs(path.y);
 const pulse=smoothstep(.56,.96,t).mul(smoothstep(.995,.96,t));
 const tip=smoothstep(.945,.975,t).mul(smoothstep(1,.98,t));
 const head=smoothstep(.034,.0,abs(t.sub(float(.93).sub(s.mul(.055))))).mul(smoothstep(.98,.72,s)).mul(arrow);
 const core=smoothstep(.29,.035,s),glow=smoothstep(1,.0,s);
 const alpha=core.mul(pulse.mul(.91).add(.22)).add(glow.mul(pulse.mul(.19).add(.035))).add(head.mul(.47)).mul(path.z);
 mat.fragmentNode=vec4(mix(color,vec3(1),tip.mul(.48).add(head.mul(.06))),alpha);
 let mesh=new T.Mesh(g,mat);mesh.renderOrder=4;mesh.frustumCulled=false;
 const arrows=[];
 for(let i=0;i<paths.length;i+=5){
   let p=paths[i],j=Math.floor(p.length*(.16+.68*((i*.381966)%1)));
   if(!p[j-1]||!p[j+1]||p[j][4]<.35)continue;
   const dir=V(...p[j+1]).sub(V(...p[j-1])).normalize();
   const q=new T.Quaternion().setFromUnitVectors(V(0,1,0),dir);
   const size=p.length>410?.28:.49;
   const m=new T.Matrix4().compose(V(...p[j]),q,V(size,size*3.7,size));arrows.push({m,point:p[j]})
 }
 const cones=new T.InstancedMesh(new T.ConeGeometry(1,1,9),new T.MeshBasicMaterial({transparent:true,opacity:.95}),arrows.length);
 cones.renderOrder=5;
 arrows.forEach(({m},i)=>cones.setMatrixAt(i,m));
 cones.visible=!!arrow.value;mesh.add(cones);mesh.arrows=cones;
 mesh.recolor=(mode,info)=>{
   let lut=palette(mode),[lo,hi]=bounds(info,mode),c=0;
   const which={speed:4,heat:5,ti:6,pressure:7}[mode];
   for(const path of paths)for(const point of path){
     let b=lutIndex(point[which],lo,hi);
     for(let l=0;l<2;l++){
       col[c++]=lin[lut[b]];col[c++]=lin[lut[b+1]];col[c++]=lin[lut[b+2]];
     }
   }
   g.attributes.flowColor.needsUpdate=true;
   arrows.forEach(({point},i)=>{
     let b=lutIndex(point[which],lo,hi);
     cones.setColorAt(i,new T.Color(lin[lut[b]],lin[lut[b+1]],lin[lut[b+2]]).lerp(new T.Color(1,1,1),.3));
   });
   if(cones.instanceColor)cones.instanceColor.needsUpdate=true;
 };
 return mesh;
}
function lines(parent,coords,color,opacity=1){
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(coords,3));
 const mesh=new T.LineSegments(g,new T.LineBasicMaterial({color,transparent:true,opacity,depthWrite:false}));
 parent.add(mesh);return mesh;
}
function benchDetail(scene){
 let a=[],b=[],ticks=[];
 for(let i=-14;i<=14;i++)a.push(-150,-8.8,i*8,150,-8.8,i*8);
 for(let i=-18;i<=18;i++)a.push(i*8,-8.8,-112,i*8,-8.8,112);
 const grid=lines(scene,a,0x49729d,.18);
 for(const x of [-64,80])for(const z of [-24,24]){
    b.push(x,0,z,x,28,z,x,28,z,x,-0+28,-z);
    for(let y=0;y<28;y+=2)b.push(x,y,z,x,y,z-Math.sign(z)*(y%10?.6:2));
 }
 for(const z of [-24,24]){
    b.push(-64,28,z,80,28,z,-64,0,z,80,0,z);
    for(let i=-63;i<=79;i++)ticks.push(i,-.24,z*1.03,i,-.24,z*1.03+(i%5?.38:1.27)*Math.sign(z));
 }
 for(let i=-60;i<80;i+=4)for(let z=-20;z<=20;z+=4){
    if(i>=-32&&i<=32)continue;
    ticks.push(i-.2,.01,z,i+.2,.01,z,i,.01,z-.2,i,.01,z+.2);
 }
 lines(scene,b,0x72c6f8,.19);lines(scene,ticks,0xb6d9ff,.57);
 let gl=[];
 for(let x of [-63.9,79.9])for(let z of [-24,24])gl.push(x,25,z,x,28,z,x,28,z,x+(x<0?3:-3),28,z,x,28,z,x,28,z*.88);
 lines(scene,gl,0x8edbff,.65);
 let c=document.createElement('canvas');c.width=512;c.height=512;let ctx=c.getContext('2d');
 const grd=ctx.createRadialGradient(256,256,48,256,256,256);grd.addColorStop(0,'#000e');grd.addColorStop(.54,'#0009');grd.addColorStop(1,'#0000');
 ctx.fillStyle=grd;ctx.fillRect(0,0,512,512);
 let sh=new T.Mesh(new T.PlaneGeometry(162,104),new T.MeshBasicMaterial({map:new T.CanvasTexture(c),transparent:true,depthWrite:false}));
 sh.rotation.x=-Math.PI/2;sh.position.set(0,-8.72,0);scene.add(sh);return grid;
}
function setSolidColors(group){
 group.traverse(o=>{
   if(!o.isMesh)return;
   if(o.material.name==='Cyan'){o.material.emissive.set(0x0da1be);return}
   if(o.name.startsWith('Base')){o.material=o.material.clone();o.material.color.set(0x435563);o.material.roughness=.45;return}
   if(!o.name.startsWith('Fin')&&!o.name.startsWith('Pin'))return;
   const g=o.geometry,pos=g.attributes.position,colors=[];
   g.computeBoundingBox();
   const up=o.position.y>1?1:2;
   for(let i=0;i<pos.count;i++){
      let h=(pos.getComponent(i,up)-g.boundingBox.min.getComponent(up))/(g.boundingBox.max.getComponent(up)-g.boundingBox.min.getComponent(up));
      let k=.02+.63*h;
      let n=g.attributes.normal.getY(i);
      if(n>.96) k=.78;
      if(Math.abs(g.attributes.normal.getZ(i))>.94) k*=.51;
      colors.push(k*.86,k*.96,k);
   }
   g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
   o.material=o.material.clone();o.material.vertexColors=true;o.material.metalness=.52;o.material.roughness=.43;
   o.material.color.set(0xaec4d9);
 });
}
function customGroup(fins,selected=-1){
 const g=new T.Group();
 g.userData.custom=true;
 function box(name,x,y,z,l,h,w){
   const m=new T.Mesh(new T.BoxGeometry(l,h,w),new T.MeshStandardMaterial());
   m.position.set(x,y,z);m.name=name;g.add(m);return m;
 }
 box('Base',0,-2,0,64,4,48);
 fins.forEach(({x,z,l,w,h},i)=>{
   const m=box('Fin'+i,x+l/2-32,h/2,z+w/2-24,l,h,w);
   m.userData.fin=i;
 });
 setSolidColors(g);
 if(selected>=0){
   const m=g.children[selected+1];
   m.material.color.set(0x28fbea);m.material.emissive.set(0x086b68);
   const edges=new T.LineSegments(new T.EdgesGeometry(m.geometry),new T.LineBasicMaterial({color:0x83fff3}));
   m.add(edges);
 }
 return g;
}
function heatGroup(group,field){
 const hot=new T.Group(),lut=palette('heat');
 group.updateMatrixWorld(true);
 group.traverse(o=>{
    if(!o.isMesh)return;
    let box=new T.Box3().setFromObject(o),size=box.getSize(V()),p=box.getCenter(V());
    let geom=new T.BoxGeometry(...size.toArray(),...size.toArray().map(s=>Math.ceil(s*1.3)));
    let pos=geom.attributes.position,colors=[];
    for(let i=0;i<pos.count;i++){
       const x=clamp(pos.getX(i)+p.x,box.min.x+.04,box.max.x-.04), y=clamp(pos.getY(i)+p.y,box.min.y+.04,box.max.y-.04),z=clamp(pos.getZ(i)+p.z,box.min.z+.04,box.max.z-.04);
       const b=lutIndex(field.temp(x,y,z),0,field.info.rise);
       colors.push(lin[lut[b]],lin[lut[b+1]],lin[lut[b+2]]);
    }
    geom.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    let m=new T.Mesh(geom,new T.MeshStandardMaterial({vertexColors:true,roughness:.65,metalness:.18}));
    m.position.copy(p);hot.add(m);
 });
 return hot;
}
const axes={y:[[-64,0,24],[144,0,0],[0,0,-48]],z:[[-64,0,0],[144,0,0],[0,28,0]],x:[[0,0,24],[0,0,-48],[0,28,0]]};
function sectionMesh(field,axis,cut,mode,arrow){
 const [org,u,v]=axes[axis].map(p=>V(...p));
 org[axis]=cut;
 const center=org.clone().addScaledVector(u,.5).addScaledVector(v,.5);
 const norm=V().crossVectors(u,v).normalize();
 const w=u.length(),h=v.length();
 const c=document.createElement('canvas');c.width=w*10;c.height=h*10;
 const ctx=c.getContext('2d'),lut=palette(mode),[lo,hi]=bounds(field.info,mode);
 const grid=document.createElement('canvas');grid.width=w*field.r;grid.height=h*field.r;
 const pen=grid.getContext('2d'),pix=pen.createImageData(grid.width,grid.height);
 let q=V(),k=0;
 function point(s,t){return q.copy(org).addScaledVector(u,s).addScaledVector(v,1-t)}
 for(let j=0;j<grid.height;j++)for(let i=0;i<grid.width;i++){
   let {x,y,z}=point((i+.5)/grid.width,(j+.5)/grid.height);
   const solid=field.solid(x,y,z);
   let f=solid?field.temp(x,y,z):value(field.get(x,y,z),mode);
   let b=lutIndex(f,lo,hi);
   if(solid&&mode!=='heat'){pix.data.set([36,48,66,255],k)}
   else pix.data.set([lut[b],lut[b+1],lut[b+2],255],k);
   k+=4;
 }
 pen.putImageData(pix,0,0);ctx.drawImage(grid,0,0,c.width,c.height);
 if(arrow){
   let a=V();
   for(let j=15;j<c.height;j+=30)for(let i=14;i<c.width;i+=30){
     let {x,y,z}=point(i/c.width,j/c.height);if(field.solid(x,y,z))continue;
     const vel=field.get(x,y,z);a.set(vel[0],vel[1],vel[2]);
     let dx=a.dot(u)/w,dy=-a.dot(v)/h;
     let len=clamp(Math.hypot(dx,dy)*13/field.info.speed,0,24);
     if(len<2)continue;
     ctx.save();ctx.translate(i,j);ctx.rotate(Math.atan2(dy,dx));ctx.strokeStyle='#001525ce';ctx.lineWidth=1.65;
     ctx.beginPath();ctx.moveTo(-len*.5,0);ctx.lineTo(len*.5,0);ctx.lineTo(len*.5-4,-3);ctx.moveTo(len*.5,0);ctx.lineTo(len*.5-4,3);ctx.stroke();ctx.restore();
   }
 }
 let texture=new T.CanvasTexture(c);texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=8;
 let plane=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:texture,side:T.DoubleSide}));
 plane.position.copy(center);plane.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(u.normalize(),v.normalize(),norm));
 return plane;
}
export async function initScene(host,onProbe){
 const renderer=new T.WebGPURenderer({antialias:true,alpha:true,forceWebGL:location.search.includes('gl=1')});
 await renderer.init();host.append(renderer.domElement);
 renderer.setClearColor(0x000000,0);
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(35,1,.075,620);
 const controls=new OrbitControls(camera,renderer.domElement);
 controls.enableDamping=true;controls.dampingFactor=.135;controls.minDistance=1.2;controls.maxDistance=330;controls.zoomToCursor=true;
 const pm=new T.PMREMGenerator(renderer);const env=new RoomEnvironment();
 scene.environment=pm.fromScene(env,.04).texture;scene.environmentIntensity=.45;env.dispose();pm.dispose();
 scene.add(new T.HemisphereLight(0xc1dbff,0x323e52,.58));
 for(const [x,y,z,c,b] of [[-38,70,40,0xfff8e9,1.28],[55,36,-64,0x8cd9ff,2.2],[0,4,52,0x5275a3,.3]]){
   let l=new T.DirectionalLight(c,b);l.position.set(x,y,z);scene.add(l);
 }
 const model=(await new GLTFLoader().loadAsync('tunnel.glb')).scene;
 const clip=new T.ClippingGroup();scene.add(clip);
 const bench=model.getObjectByName('Bench');scene.add(bench);benchDetail(scene);
 bench.traverse(o=>{if(o.isMesh&&o.material.name==='Cyan')o.material.emissive.set(0x0098a0)});
 let iso=null,threshold=.23,isoOn=true;
 let group,heat,stream,field,plane,mode='speed',focus=false,slice=false,axis='y',cut=12.25,xray=false,show=true,run=true,rate=1;
 let clock=uniform(0),arrow=uniform(1),weight=uniform(1);
 let editorHome=false;
 const size=()=>{let w=host.clientWidth||1,h=host.clientHeight||1;renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();if(editorHome)view('design',true)};
 size();new ResizeObserver(size).observe(host);
 const original=new Map();
 for(const g of model.children){original.set(g.name,g);setSolidColors(g)}
 function contours(reset=false){
   if(reset&&iso){remove(iso);iso=null}
   const visible=mode==='ti'&&isoOn&&!slice;
   if(visible&&!iso){iso=isoField(field,threshold);scene.add(iso)}
   if(iso)iso.visible=visible;
 }
 function refresh(){
   if(!group)return;
   contours();
   if(plane){remove(plane);plane=null;}
   if(slice){
     plane=sectionMesh(field,axis,cut,mode,arrow.value);scene.add(plane);
     const normal=V();normal[axis]=-1;
     clip.clippingPlanes=[new T.Plane(normal,cut-.015)];
   }else clip.clippingPlanes=[];
   clip.enabled=slice;
   if(mode==='heat'&&!heat){heat=heatGroup(group,field);clip.add(heat)}
   group.visible=mode!=='heat';
   if(heat)heat.visible=!group.visible;
   let isX=xray&&!slice;
   (group.visible?group:heat).traverse(m=>{
      if(!m.isMesh)return;
      const ghost=isX&&!m.name.startsWith('Base')&&m.position.y>0;
      m.material.transparent=ghost;m.material.opacity=ghost?.135:1;m.material.depthWrite=!ghost;
      m.material.needsUpdate=true;
   });
   stream.visible=show&&!slice;
   stream.recolor(mode,field.info);
 }
 function rebuild(){
   if(stream)remove(stream);
   stream=flowMesh(streamlines(field,focus),clock,arrow,weight);
   scene.add(stream);refresh();
 }
 function load(f){
   field=f;threshold=Math.max(.02,Math.round(field.info.tiMax*55)/100);
   if(iso){remove(iso);iso=null}
   if(group){if(group.userData.custom)remove(group);else group.removeFromParent()}
   if(heat){remove(heat);heat=null}
   group=f.info.mode==='custom'?customGroup(f.info.fins):original.get(f.info.mode+f.info.pitch);clip.add(group);rebuild();
 }
 let target=null,saved=null,draft=null,onSelect=null;
 // Temporarily lend the existing renderer and orbit controls to the editor.
 function enterDesign(pick){
   saved={field,mode,slice,focus,threshold,isoOn,xray,show,run,rate,axis,cut,arrow:arrow.value,
     pos:camera.position.clone(),aim:controls.target.clone()};
   onSelect=pick;
   target=null;mode='speed';slice=focus=xray=false;isoOn=show=run=true;rate=arrow.value=1;
   view('design',true);
 }
 function clearDraft(){
   if(draft){remove(draft);draft=null}
 }
 function preview(fins,selected,data,speed){
   clearDraft();
   clip.visible=false;stream.visible=false;
   if(plane)plane.visible=false;
   if(iso)iso.visible=false;
   draft=new T.Group();scene.add(draft);
   draft.add(customGroup(fins,selected));
   const flow=flowMesh(previewPaths(data,speed),clock,arrow,weight);
   flow.recolor('speed',{vmax:Math.max(speed*2,speed/data.free)});
   draft.add(flow);
 }
 function inspect(f,display,sectionAt){
   clearDraft();clip.visible=true;
   mode=display;slice=sectionAt!=null;axis='y';cut=sectionAt??12.25;
   if(field!==f)load(f);else refresh();
 }
 function leaveDesign(){
   clearDraft();clip.visible=true;onSelect=null;target=null;editorHome=false;
   ({mode,slice,focus,isoOn,xray,show,run,rate,axis,cut}=saved);
   arrow.value=saved.arrow;
   camera.position.copy(saved.pos);controls.target.copy(saved.aim);controls.update();
   load(saved.field);
   threshold=saved.threshold;contours(true);
   saved=null;
 }

 function view(name,immediate=false){
   editorHome=name==='design';
   let d=Math.max(155,251/camera.aspect),dir=V(-.84,.75,1),aim=V(-4,5,0);
   if(name==='design'){dir.set(-.75,.85,1.1);aim.set(0,10,0);d=Math.max(125,166/camera.aspect)}
   if(name==='top'){dir.set(0,1,.003);aim.set(6,9,0);d=Math.max(120,274/camera.aspect)}
   if(name==='side'){dir.set(0,.001,1);if(slice)aim.z=cut;d=Math.max(110,272/camera.aspect)}
   if(name==='end'){dir.set(1,.001,0);aim.set(slice?cut:24,12,0);d=Math.max(90,101/camera.aspect)}
   if(name==='channel'){dir.set(-.49,1,.19);aim.set(-6,17,0);d=42}
   if(name==='inside'){dir.set(1,.045,0);aim.set(12,12,field?.info.mode==='offset'?field.info.pitch*.25:0);d=18}
   let nextFocus=['channel','inside'].includes(name);
   if(focus!==nextFocus){focus=nextFocus;if(field)rebuild()}
   target={pos:dir.normalize().multiplyScalar(d).add(aim),aim};
   if(immediate){camera.position.copy(target.pos);controls.target.copy(aim);target=null;controls.update()}
 }
 view('iso',true);
 controls.addEventListener('start',()=>{target=null;editorHome=false});
 let start;
 const canvas=renderer.domElement;
 canvas.addEventListener('pointerdown',e=>start=[e.clientX,e.clientY]);
 canvas.addEventListener('pointerup',e=>{
    if(!field||!start||Math.hypot(start[0]-e.clientX,start[1]-e.clientY)>4)return;
    let r=canvas.getBoundingClientRect(),mouse=new T.Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height);
    let ray=new T.Raycaster();ray.setFromCamera(mouse,camera);
    if(onSelect){
      if(draft){
        const selected=ray.intersectObject(draft.children[0],true).find(hit=>hit.object.isMesh)?.object.userData.fin;
        if(selected!==undefined)onSelect(selected);
      }
      return;
    }
    let hit=ray.intersectObject(plane||group,true)[0];
    if(hit){
      let p=hit.point;
      if(!plane)p.lerp(hit.object.position,.002);
      onProbe(p,!!plane);
    }else onProbe(null);
 });
 let last=0;
 renderer.setAnimationLoop(ms=>{
    if(target){
       camera.position.lerp(target.pos,.28);controls.target.lerp(target.aim,.28);
       if(camera.position.distanceTo(target.pos)<.02){camera.position.copy(target.pos);controls.target.copy(target.aim);target=null}
    }
    if(run)clock.value=(clock.value+Math.min(.075,(ms-last)*.001)*rate*1.32)%1024;
    last=ms;controls.update();
    renderer.render(scene,camera);
 });
 return {renderer,camera,load,view,refresh,enterDesign,preview,inspect,leaveDesign,
   mode(m){mode=m;refresh()},
   contour(enabled,t){isoOn=enabled;const changed=t!==threshold;threshold=t;contours(changed)},
   zoom(f){target=null;let delta=camera.position.clone().sub(controls.target);camera.position.copy(controls.target).add(delta.multiplyScalar(f));controls.update()},
   play(v){run=v},rate(v){rate=v},frame(v){field.frame=v?4:0;rebuild()},
   section(v,a,c){slice=v;axis=a;cut=c;refresh()},
   xray(v){xray=v;refresh()},streams(v){show=v;if(stream)stream.visible=v&&!slice},
   arrows(v){arrow.value=v?1:0;if(stream)stream.arrows.visible=v;if(slice)refresh()},
   async capture(){
      renderer.render(scene,camera);
      let blob=await new Promise(r=>canvas.toBlob(r,'image/png'));return blob;
   }
 };
}
