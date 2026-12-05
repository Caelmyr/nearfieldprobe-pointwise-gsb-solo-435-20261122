import {idealQuarter,policies,quantize} from './quantizer.mjs';
export const maxTicks=24;
export function mount(policy,impulse=1){
  if(!Object.hasOwn(policies,policy)||!Number.isInteger(impulse)||impulse<-8||impulse>8)throw new RangeError('Fit a quantizer and set an impulse from −8 to 8.');
  return {policy,impulse,register:0,epoch:0,log:[],samples:[]};
}
export function tick(state){
  if(state.samples.length===maxTicks)throw new RangeError('The tape has reached its 24th actual sample.');
  const step=state.samples.length+1,input=step===1?state.impulse:0;
  const before=state.register,quarter=idealQuarter(input,before),register=quantize(quarter,state.policy);
  return {...state,register,log:[...state.log,{type:'tick'}],samples:[...state.samples,{step,input,before,quarter,register,epoch:state.epoch}]};
}
export function clear(state){
  if(state.samples.length===0||state.samples.length===maxTicks||state.log.at(-1)?.type==='clear')throw new RangeError('Clear once between two actual sampling ticks.');
  return {...state,register:0,epoch:state.epoch+1,log:[...state.log,{type:'clear'}]};
}
