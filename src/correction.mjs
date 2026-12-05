import {tick,defaultWorkOrder} from './clock.mjs';
import {idealQuarter,quantize} from './quantizer.mjs';

// The un-intervened "original walk": exact zero-input ticks through the same
// quantizer, starting from the register at the current stop.
export function originalFuture(register,policy,count){
  const out=[];let r=register;
  for(let i=0;i<count;i++){r=quantize(idealQuarter(0,r),policy);out.push(r);}
  return out;
}
const integer=(v,min,max,name)=>{
  if(!Number.isInteger(v)||v<min||v>max)throw new RangeError(`${name} must be an integer from ${min} through ${max}.`);
  return v;
};
export function normalizeWorkOrder(wo={}){
  return {
    maxClocks:integer(wo.maxClocks??defaultWorkOrder.maxClocks,1,8,'Clock limit'),
    maxPeak:integer(wo.maxPeak??defaultWorkOrder.maxPeak,0,4,'Compensation peak limit'),
    registerLimit:integer(wo.registerLimit??defaultWorkOrder.registerLimit,0,8,'Register absolute limit'),
    witnessClocks:integer(wo.witnessClocks??defaultWorkOrder.witnessClocks,0,4,'Zero-input witness clocks'),
  };
}
const keyOf=comps=>comps.join(',');

// Enumerate every continuous correction segment starting at the next real
// clock. A segment of length L occupies L correction clocks (a slot may send
// compensation 0). Hard job conditions:
//   * every |comp| <= workOrder.maxPeak (daily tighten-able peak limit)
//   * sum of compensation == 0
//   * every register in the segment and in the following witness clocks has |r| <= registerLimit
//   * the last correction clock reaches exactly -r_orig at that same clock
//   * the following witnessClocks real zero-input clocks keep that inversion
export function planCorrection(state,woInput={}){
  if(!state||!Array.isArray(state.samples))throw new RangeError('A recorded Register Ring stop is required.');
  const wo=normalizeWorkOrder(woInput);
  const policy=state.policy;
  const stopStep=state.samples.length;                 // last actually walked clock
  const startStep=stopStep+1;                         // first correction clock
  const r0=state.register;
  const horizon=wo.maxClocks+wo.witnessClocks+1;
  const orig=originalFuture(r0,policy,horizon);       // orig[i] is the walk at startStep+i
  const origAt=step=>orig[step-startStep];

  const candidates=[];
  for(let L=1;L<=wo.maxClocks;L++){
    const comps=[];
    const path=[];
    const walk=(i,sum,rBefore)=>{
      if(i===L){
        if(sum!==0)return;
        const lastStep=startStep+L-1;
        const target=-origAt(lastStep);
        if(path.length===0||path[path.length-1].register!==target)return;
        // The last correction row already carries the target; now walk the
        // real zero-input witness clocks and prove the inversion is retained.
        let r=rBefore;
        const witnessSteps=[];const witnessRegisters=[];const witnessPath=[];
        for(let w=1;w<=wo.witnessClocks;w++){
          const step=lastStep+w;
          const quarter=idealQuarter(0,r);
          const next=quantize(quarter,policy);
          if(Math.abs(next)>wo.registerLimit)return;
          if(next!==-origAt(step))return;
          witnessSteps.push(step);witnessRegisters.push(next);
          witnessPath.push({step,input:0,before:r,quarter,register:next});
          r=next;
        }
        candidates.push({
          id:keyOf(comps),
          comps:[...comps],
          clocks:L,
          peak:Math.max(...comps.map(Math.abs)),
          sum,
          startStep,lastStep,
          targetRegister:target,
          path:path.map(row=>({...row})),
          witnessSteps:[...witnessSteps],
          witnessRegisters:[...witnessRegisters],
          witnessPath,
        });
        return;
      }
      for(let c=-wo.maxPeak;c<=wo.maxPeak;c++){
        const before=rBefore;
        const quarter=idealQuarter(c,before);
        const register=quantize(quarter,policy);
        if(Math.abs(register)>wo.registerLimit)continue;
        comps.push(c);
        path.push({step:startStep+i,compensation:c,input:c,before,quarter,register});
        walk(i+1,sum+c,register);
        path.pop();comps.pop();
      }
    };
    walk(0,0,r0);
  }

  // Dominance filter exactly per the work order:
  //   B dominates A if B uses fewer correction clocks and a no-higher peak,
  //   or B has a lower peak and uses no more clocks.
  candidates.forEach((a,i)=>{
    a.dominatedBy=candidates
      .map((b,j)=>({b,j}))
      .filter(({b,j})=>j!==i&&((b.clocks<a.clocks&&b.peak<=a.peak)||(b.peak<a.peak&&b.clocks<=a.clocks)))
      .map(({j})=>j);
  });
  const frontier=candidates.map((c,i)=>i).filter(i=>candidates[i].dominatedBy.length===0);
  const rank=i=>[candidates[i].clocks,candidates[i].peak,keyOf(candidates[i].comps)];
  frontier.sort((i,j)=>{
    const a=rank(i),b=rank(j);
    return a[0]-b[0]||a[1]-b[1]||(a[2]<b[2]?-1:a[2]>b[2]?1:0);
  });
  const recommendation=frontier[0]??null;
  const adopted=recommendation===null?null:candidates[recommendation];
  const selection=buildSelection(candidates,frontier,recommendation);
  return {
    schema:'register-ring-correction-plan@1',
    workOrder:wo,
    policy,
    stopStep,stopRegister:r0,
    startStep,
    candidates,frontier,recommendation,
    adopted,
    selection,
    feasible:candidates.length>0,
    message:candidates.length
      ? `Found ${candidates.length} compliant compensation plan(s); workbench adopts ${adopted.clocks} clock(s) ${JSON.stringify(adopted.comps)} (peak ${adopted.peak}).`
      : `No compliant compensation under clock limit ${wo.maxClocks} and peak limit ${wo.maxPeak}; tighten only to a feasible order or relax a limit.`,
  };
}
function buildSelection(candidates,frontier,recommendation){
  if(recommendation===null)return {rule:null,adoptedIndex:null,alternatives:[],excluded:candidates.map((c,i)=>({index:i,comps:c.comps,clocks:c.clocks,peak:c.peak,dominatedBy:[]}))};
  const adopted=candidates[recommendation];
  const alternatives=frontier.filter(i=>i!==recommendation).map(i=>{
    const a=candidates[i];
    return {
      index:i,comps:a.comps,clocks:a.clocks,peak:a.peak,
      extraClocks:a.clocks-adopted.clocks,
      peakDelta:a.peak-adopted.peak,
      witnessSteps:a.witnessSteps,
      costNote:`Alternative ${JSON.stringify(a.comps)} occupies ${a.clocks} correction clock(s) vs ${adopted.clocks} (+${a.clocks-adopted.clocks} clock) and peaks at ${a.peak} vs ${adopted.peak} (${a.peak<adopted.peak?`${adopted.peak-a.peak} lower peak`:'same peak'}).`,
    };
  });
  const excluded=candidates.map((c,i)=>({
    index:i,comps:c.comps,clocks:c.clocks,peak:c.peak,
    dominatedBy:c.dominatedBy.map(j=>({index:j,comps:candidates[j].comps,clocks:candidates[j].clocks,peak:candidates[j].peak})),
  })).filter(e=>e.dominatedBy.length>0);
  return {
    rule:'A plan is excluded when another compliant plan uses fewer correction clocks with no higher per-clock peak, or a lower peak with no more clocks.',
    adoptedIndex:recommendation,
    adoptedNote:`Workbench choice: fewest correction clocks first (${adopted.clocks}), then lowest peak (${adopted.peak}); the remaining Pareto plan is recorded as the tradeoff alternative.`,
    alternatives,excluded,
  };
}
// Store a chosen report/plan on the bench state. The plan is scheduling
// metadata only: no planned clock is ever appended to log/samples here.
export function adoptPlan(state,report,chosenIndex=report?.recommendation??null){
  if(!report?.feasible)throw new RangeError('No compliant plan to adopt under this work order.');
  const index=chosenIndex??report.recommendation;
  const chosen=report.candidates[index];
  if(!chosen)throw new RangeError('Unknown compensation plan selection.');
  return {...state,workOrder:{...report.workOrder},plan:{...report,adopted:chosen,chosenIndex:index}};
}
export function correctionProgress(state){
  const adopted=state?.plan?.adopted??null;
  if(!adopted)return {planned:false,done:0,total:0,next:null,complete:false};
  // Count only real marked clocks inside THIS adopted segment, so an earlier
  // walked compensation (or a re-plan from a later stop) is never miscounted.
  const done=state.samples.filter(row=>Object.hasOwn(row,'compensation')&&row.step>=adopted.startStep).length;
  const total=adopted.comps.length;
  return {planned:true,done,total,next:done<total?adopted.comps[done]:null,complete:done>=total};
}
// Walk exactly the next planned compensation through the original clock tick.
export function stepCorrection(state){
  const progress=correctionProgress(state);
  if(!progress.planned)throw new RangeError('Compute and adopt a compliant compensation plan first.');
  if(progress.complete)throw new RangeError('Correction segment complete; walk the two zero-input witness clocks with the original Advance clock entry.');
  return tick(state,{type:'tick',comp:progress.next});
}
