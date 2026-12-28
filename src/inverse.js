import {rank} from './surrogate.js';

// At fixed flow prefer least pressure among layouts meeting both constraints.
// If only pressure can be met, report the coolest fallback explicitly.
export function inverse(conditions){
  const {target}=conditions;
  if(!Number.isFinite(target))throw Error('需要目标温度');
  const {rows}=rank({...conditions,adjust:false});
  const qualifies=r=>r.feasible&&r.peak<=target;
  rows.sort((a,b)=>Number(qualifies(b))-Number(qualifies(a))||(qualifies(a)?a.dp-b.dp:0));
  const best=rows[0];
  return {rows,best,status:qualifies(best)?'met':best.feasible?'hot':'over'};
}
export const thermal=(meta,c)=>({peak:c.ambient+c.power*meta.rise/100,dp:meta.dp});
