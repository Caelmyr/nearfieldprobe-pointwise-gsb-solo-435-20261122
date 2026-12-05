import {clearColumnOf} from './cycle.mjs';
export const width=26,height=4;
const paper=Object.freeze([30,34,48,255]);
const ink=Object.freeze({positive:[127,207,178,255],negative:[243,161,114,255],zero:[164,169,205,255],clear:[234,205,112,255]});
const sign=value=>value===0?ink.zero:value>0?ink.positive:ink.negative;
const idPixels=[[22,3],[23,3],[24,3],[25,3]];

export function clockPlate(state,shiftId=null){
  const image=Array.from({length:width*height},()=>paper);
  let i=0;
  for(const action of state.log){
    if(action.type==='clear'){image[width*2+i]=ink.clear;continue;}
    const sample=state.samples[i];image[i]=sign(sample.input);image[width+i]=sign(sample.register);i++;
  }
  if(shiftId!==null)encodeShiftId(image,shiftId);
  return image.flat();
}

// Four-byte shift id as four grayscale pixels in the last row's last columns.
function encodeShiftId(image,shiftId){
  if(!Number.isInteger(shiftId)||shiftId<0||shiftId>0xffffffff)throw new RangeError('Use a four-byte shift identifier.');
  const bytes=[(shiftId>>>24)&255,(shiftId>>>16)&255,(shiftId>>>8)&255,shiftId&255];
  idPixels.forEach(([x,y],index)=>{image[y*width+x]=[bytes[index],bytes[index],bytes[index],255];});
}

// Transparent id pixels must never be read as zero; any missing byte blocks.
export function readShiftId(received){
  const view=received instanceof Uint8Array?received:new Uint8Array(received);
  let value=0;
  for(const [x,y] of idPixels){
    const base=(y*width+x)*4;
    if(view[base+3]===0)return null;
    const [r,g,b,a]=[view[base],view[base+1],view[base+2],view[base+3]];
    if(a!==255||r!==g||g!==b)return null;
    value=(value<<8)|r;
  }
  return value>>>0;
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

// Structured receiver check: real input/output ink, real clear position, and
// the four-byte shift id, with transparency reported as pending rather than 0.
export function verifyClock(state,received,shiftId=null){
  const view=received instanceof Uint8Array?received:new Uint8Array(received);
  if(view.length!==width*height*4)throw new RangeError('Use a native 26×4 clock frame.');
  const expected=clockPlate(state);
  const idSet=new Set(idPixels.map(([x,y])=>y*width+x));
  let pending=false;
  for(let p=0;p<width*height;p++){
    const base=p*4;
    if(shiftId!==null&&idSet.has(p))continue;
    if(view[base+3]===0){pending=true;continue;}
    if(expected[base]!==view[base]||expected[base+1]!==view[base+1]||expected[base+2]!==view[base+2]||expected[base+3]!==view[base+3]){
      return {status:'rejected',reason:'Clock evidence disagrees with the recorded ticks or clears.'};
    }
  }
  if(shiftId!==null){
    const seen=readShiftId(view);
    if(seen===null)return {status:'pending',reason:'Awaiting the four shift-id pixels in the last clock row.'};
    if(seen!==shiftId)return {status:'rejected',reason:'Clock shift id belongs to another shift.'};
  }
  return pending?{status:'pending',reason:'Awaiting original clock pixels.'}:{status:'verified',clearTick:clearColumnOf(state)};
}
