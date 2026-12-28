// Stable, dimensioned inputs. Keep predictions separate from simulation data.
export const schema=Object.freeze({
  version:'finlab/v1',
  features:['plate','offset','pin','pitch_mm','inlet_m_s','grid_mm'],
  targets:['resistance_K_W','pressure_Pa'],
});
export function features(c){
  const types=['plate','offset','pin'];
  if(!types.includes(c.mode)||![c.pitch,c.speed,c.res].every(n=>Number.isFinite(n)&&n>0))
    throw Error('Invalid simulation features');
  return Float32Array.of(...types.map(mode=>Number(mode===c.mode)),c.pitch,c.speed,1/c.res);
}
export function examples(cases){
  return {...schema,rows:cases.map(c=>({
    id:c.id,source:c.backend?'wasm-'+c.backend:'metal',
    features:Array.from(features(c)),targets:[c.rise/100,c.dp],
    checks:{massErr:c.massErr,energyErr:c.energyErr,drift:c.drift}
  }))};
}

// Inject an ONNX Runtime Web session and Tensor constructor to run an external graph.
export async function predict(session,Tensor,c){
  const x=features(c);
  const feeds={features:new Tensor('float32',x,[1,x.length])};
  const {targets}=await session.run(feeds);
  if(targets?.type!=='float32'||targets.dims?.join(',')!=='1,2'||
      targets.data?.length!==2||!targets.data.every(v=>Number.isFinite(v)&&v>0))
    throw Error('Expected positive float32 targets [1,2]');
  return {source:'prediction',resistance:targets.data[0],dp:targets.data[1]};
}
