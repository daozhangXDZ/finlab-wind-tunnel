// Export the fitted correlation directly as an ONNX opset 13 computation graph.
import proto from 'onnx-proto';
import assert from 'node:assert/strict';
import {schema} from '../src/model.js';
const {onnx}=proto;
const {FLOAT,INT64}=onnx.TensorProto.DataType;
const {INT,INTS}=onnx.AttributeProto.AttributeType;
const tensor=(name,width)=>({name,type:{tensorType:{elemType:FLOAT,
  shape:{dim:[{dimValue:1},{dimValue:width}]}}}});
export function exportOnnx(model){
  const initializer=[],node=[];
  function constant(name,dims,data,dataType=FLOAT){
    initializer.push({name,dims,dataType,[dataType===FLOAT?'floatData':'int64Data']:data});
    return name;
  }
  function op(opType,name,input,attrs={}){
    const attribute=Object.entries(attrs).map(([name,v])=>Array.isArray(v)?
      {name,type:INTS,ints:v}:{name,type:INT,i:v});
    node.push({opType,input,output:[name],attribute});
    return name;
  }
  const col=(name,...ids)=>op('Gather',name,['features',constant(name+'_cols',[ids.length],ids,INT64)],{axis:1});
  const layouts=model.layouts,k=layouts.length;
  // Reject unknown geometry instead of silently selecting the nearest sample.
  const geometry=constant('geometry',[k,4],layouts.flatMap(row=>[
    +('plate'===row.mode),+('offset'===row.mode),+('pin'===row.mode),row.pitch
  ]));
  const same=op('Equal','same',[col('design',0,1,2,3),geometry]);
  const mask=op('Cast','mask',[same],{to:FLOAT});
  const rows=op('ReduceMin','rows',[mask],{axes:[1],keepdims:1});
  const pick=op('Transpose','pick',[rows],{perm:[1,0]});
  const select=(name,parameters)=>op('MatMul',name,[pick,constant(name+'_weights',[k,2],layouts.flatMap(parameters))]);
  const bias=select('bias',r=>[Math.log(r.R2),Math.log(r.P2)]);
  const slope=select('slope',r=>[r.b,r.d]);
  const u=col('speed',4),dx=col('mesh',5);
  const lo=op('GreaterOrEqual','lo',[u,constant('umin',[1],[1])]);
  const hi=op('LessOrEqual','hi',[u,constant('umax',[1],[3])]);
  const meshOK=op('Equal','mesh_ok',[dx,constant('dx',[1],[model.meshMm])]);
  const valid=op('And','valid',[meshOK,op('And','range',[lo,hi])]);
  const weight=op('MatMul','known',[pick,constant('ones',[k,1],Array(k).fill(1))]);
  const enabled=op('Mul','enabled',[weight,op('Cast','in_domain',[valid],{to:FLOAT})]);
  const x=op('Log','x',[op('Div','ratio',[u,constant('ref',[1],[2])])]);
  const cx=op('Mul','cx',[x,constant('curvature',[1,2],[model.curvature,0])]);
  const delta=op('Mul','delta',[x,op('Add','power',[slope,cx])]);
  const result=op('Exp','result',[op('Add','response',[bias,delta])]);
  op('Mul','targets',[result,enabled]);
  const graph={name:'FinLab heat sink surrogate',input:[tensor('features',schema.features.length)],
    output:[tensor('targets',schema.targets.length)],initializer,node};
  const data=onnx.ModelProto.create({producerName:'FinLab',irVersion:8,
    opsetImport:[{domain:'',version:13}],graph,
    docString:'Fixed 0.5 mm mesh, 1-3 m/s, seven FinLab layouts. Invalid inputs produce non-positive or non-finite targets and must be rejected.'});
  assert.equal(onnx.ModelProto.verify(data),null);
  return onnx.ModelProto.encode(data).finish();
}
