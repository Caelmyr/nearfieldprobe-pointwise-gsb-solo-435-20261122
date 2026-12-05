export function characterize(state){
  const past=state.samples.filter(sample=>sample.epoch===state.epoch);
  const quiet=past.slice(-4);
  const silent=quiet.length===4&&quiet.every(sample=>sample.input===0&&sample.register===0);
  const distinct=new Map();
  let period=null;
  for(const sample of past){
    if(sample.register!==0 && distinct.has(sample.register)) {period=sample.step-distinct.get(sample.register);break;}
    distinct.set(sample.register,sample.step);
  }
  return {silent,period,cause:silent?(state.epoch?'Cleared register':'Natural zero tail'):null};
}
