import {clear,mount,tick} from './clock.mjs';
const actions={clear,tick};
export function replay(saved){
  if(!Array.isArray(saved?.log)||saved.log.length>48)throw new RangeError('Use an actual Register Ring clock history.');
  const state=saved.log.reduce((live,entry)=>{
    if(!Object.hasOwn(actions,entry?.type))throw new RangeError('Invalid signal bench operation.');
    return actions[entry.type](live);
  },mount(saved.policy,saved.impulse));
  if(Object.keys(state).length!==Object.keys(saved).length || Object.keys(state).some(key=>JSON.stringify(state[key])!==JSON.stringify(saved[key])))throw new RangeError('Register or sampled trace differs from replay.');
  return state;
}
export function save(state){return JSON.stringify({schema:'register-ring@1',state},null,2)+'\n';}
export function load(text){
  const record=JSON.parse(text);
  if(record?.schema!=='register-ring@1')throw new RangeError('Open a Register Ring trace.');
  return replay(record.state);
}
export function csv(state){
  return ['tick,input,prior,raw_quarters,registered,era',...state.samples.map(row=>[row.step,row.input,row.before,row.quarter,row.register,row.epoch].join(','))].join('\n')+'\n';
}
export function clip(state){return {ticks:state.samples.length, samples:state.samples.map(row=>row.register)};}
