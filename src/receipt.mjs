export const width=26,height=4;
const paper=Object.freeze([30,34,48,255]);
const ink=Object.freeze({positive:[127,207,178,255],negative:[243,161,114,255],zero:[164,169,205,255],clear:[234,205,112,255]});
const sign=value=>value===0?ink.zero:value>0?ink.positive:ink.negative;
export function clockPlate(state){
  const image=Array.from({length:width*height},()=>paper);
  let i=0;
  for(const action of state.log){
    if(action.type==='clear'){image[width*2+i]=ink.clear;continue;}
    const sample=state.samples[i];image[i]=sign(sample.input);image[width+i]=sign(sample.register);i++;
  }
  return image.flat();
}
export function inspectClock(state,received){
  const expected=clockPlate(state);
  if(received.length!==expected.length)throw new RangeError('Use a native 26×4 clock frame.');
  let pending=false;
  for(let i=0;i<expected.length;i+=4){
    if(received[i+3]===0){pending=true;continue;}
    if(expected.slice(i,i+4).some((channel,offset)=>channel!==received[i+offset]))return 'Clock evidence disagrees with the recorded ticks or clears.';
  }
  return pending?'Awaiting original clock pixels.':'Original clock evidence verified.';
}
