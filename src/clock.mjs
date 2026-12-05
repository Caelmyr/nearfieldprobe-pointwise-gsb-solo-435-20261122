import {idealQuarter,policies,quantize} from './quantizer.mjs';
export const maxTicks=24;
export const defaultWorkOrder=Object.freeze({maxClocks:4,maxPeak:2,registerLimit:2,witnessClocks:2});
export function mount(policy,impulse=1,extra={}){
  if(!Object.hasOwn(policies,policy)||!Number.isInteger(impulse)||impulse<-8||impulse>8)throw new RangeError('Fit a quantizer and set an impulse from −8 through 8.');
  return {policy,impulse,register:0,epoch:0,log:[],samples:[],
    workOrder:extra.workOrder??null,plan:extra.plan??null};
}
// One real sample clock. With no entry (the original manual entry) the first
// clock carries the fitted impulse and every later clock is zero input.
// A correction clock passes {type:'tick',comp:c}: c is the integer compensation
// injected on the original sampling clock. It still traverses the exact
// 4·input − 3·before quarters, the configured rounding and the register writeback.
export function tick(state,entry={type:'tick'}){
  if(state.samples.length===maxTicks)throw new RangeError('The tape has reached its 24th actual sample.');
  if(!entry||entry.type!=='tick')throw new RangeError('Invalid clock operation.');
  const step=state.samples.length+1;
  const marked=Object.hasOwn(entry,'comp');
  const compensation=marked?entry.comp:0;
  if(marked&&(!Number.isInteger(compensation)||Math.abs(compensation)>Number(state.workOrder?.maxPeak??defaultWorkOrder.maxPeak))){
    throw new RangeError('Compensation exceeds the daily work-order peak limit.');
  }
  const input=step===1?state.impulse:compensation;
  const before=state.register,quarter=idealQuarter(input,before),register=quantize(quarter,state.policy);
  const sample={step,input,before,quarter,register,epoch:state.epoch};
  if(marked)sample.compensation=compensation;
  const logEntry=marked?{type:'tick',comp:compensation}:{type:'tick'};
  return {...state,register,log:[...state.log,logEntry],samples:[...state.samples,sample]};
}
export function clear(state){
  if(state.samples.length===0||state.samples.length===maxTicks||state.log.at(-1)?.type==='clear')throw new RangeError('Clear once between two actual sampling ticks.');
  return {...state,register:0,epoch:state.epoch+1,log:[...state.log,{type:'clear'}]};
}
