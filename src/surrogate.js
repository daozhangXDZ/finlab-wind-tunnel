import model from '../models/fins.json' with {type:'json'};

export const designs=model.layouts.map(({mode,pitch})=>({mode,pitch,res:1/model.meshMm}));

// Same model as fins.onnx. This tiny analytic path needs no separate runtime.
export function estimate({mode,pitch,speed,res}){
  const row=model.layouts.find(g=>g.mode===mode&&g.pitch===pitch);
  if(!row||res!==1/model.meshMm||!Number.isFinite(speed)||
     speed<model.speedRange[0]||speed>model.speedRange[1])
    throw RangeError('Outside the fitted heat sink domain');
  const x=Math.log(speed/2);
  return {source:'prediction',resistance:row.R2*Math.exp(row.b*x+model.curvature*x*x),
    dp:row.P2*Math.exp(row.d*x)};
}

export function rank({speed,power,ambient,limit,adjust=false}){
  if(![speed,power,ambient,limit].every(Number.isFinite)||power<=0||limit<0||
     speed<1||speed>3||!Number.isInteger(speed*10))throw RangeError('Invalid design conditions');
  const rows=designs.map(design=>{
    let best;
    // dp rises and R falls monotonically over the fitted range. If no speed
    // works, show the minimum-pressure attempt as infeasible.
    for(let i=speed*10;i>=10;i--){
      const c={...design,speed:i/10},r=estimate(c);
      best={...c,...r,peak:ambient+power*r.resistance,feasible:r.dp<=limit};
      if(!adjust||best.feasible)break;
    }
    return best;
  });
  rows.sort((a,b)=>b.feasible-a.feasible||(a.feasible?a.peak-b.peak:0)||a.dp-b.dp);
  return {rows,winner:rows.find(r=>r.feasible)};
}
