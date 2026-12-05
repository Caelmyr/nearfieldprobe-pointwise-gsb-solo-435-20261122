// Receiving-bench line merge checks. Isomorphic (browser + Node): it really
// parses RIFF/WAVE bytes and compares PCM frames, never just file names.
export const TICK_FRAMES=80;
export const LINE_SPEC=Object.freeze({rate:8000,channels:1,bits:16,framesPerTick:TICK_FRAMES,gain:2048});
const ascii=(view,offset,len)=>String.fromCharCode(...Array.from({length:len},(_,i)=>view.getUint8(offset+i)));

export function parseWav(input){
  const bytes=input instanceof Uint8Array?input:new Uint8Array(input);
  if(bytes.length<44)throw new RangeError('WAV is too short to be a Register Ring audio file.');
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(ascii(view,0,4)!=='RIFF'||ascii(view,8,4)!=='WAVE')throw new RangeError('Not a RIFF/WAVE audio file.');
  let offset=12,fmt=null,dataOffset=-1,dataLength=0;
  while(offset+8<=bytes.length){
    const id=ascii(view,offset,4);
    const size=view.getUint32(offset+4,true);
    const body=offset+8;
    if(body+size>bytes.length)throw new RangeError(`WAV chunk ${id} is truncated.`);
    if(id==='fmt '){
      fmt={format:view.getUint16(body,true),channels:view.getUint16(body+2,true),
        rate:view.getUint32(body+4,true),bits:view.getUint16(body+14,true)};
    }else if(id==='data'){dataOffset=body;dataLength=size;}
    offset=body+size+(size&1);
  }
  if(!fmt)throw new RangeError('WAV has no fmt chunk.');
  if(fmt.format!==1||fmt.channels!==LINE_SPEC.channels||fmt.rate!==LINE_SPEC.rate||fmt.bits!==LINE_SPEC.bits){
    throw new RangeError(`Need mono PCM16 at ${LINE_SPEC.rate} Hz; got format ${fmt.format}, ${fmt.channels} ch, ${fmt.rate} Hz, ${fmt.bits} bit.`);
  }
  const frameBytes=fmt.channels*(fmt.bits/8); // one PCM frame per channel sample
  const frames=Math.floor(Math.min(dataLength,bytes.length-dataOffset)/frameBytes);
  const samples=new Int16Array(frames);
  for(let i=0;i<frames;i++)samples[i]=view.getInt16(dataOffset+i*2,true);
  return {...fmt,samples,frames,dataOffset};
}
// The 80 identical PCM frames belonging to one real clock (1-based step).
export function clockBlock(wav,step){
  const start=(step-1)*TICK_FRAMES;
  if(!Number.isInteger(step)||step<1||start+TICK_FRAMES>wav.samples.length)return null;
  return wav.samples.subarray(start,start+TICK_FRAMES);
}
// Mandatory merge gate: every frame of the sender's two actual witness clocks
// plus the corresponding two local original-PCM clocks must be exactly zero.
export function verifyWitnessSum(senderWav,receiverWav,{senderSteps,localStart}){
  if(!Array.isArray(senderSteps)||senderSteps.length!==2)throw new RangeError('Provide the two sender witness clock steps.');
  const blocks=[];const mismatches=[];let framesChecked=0,zeroFrames=0,ready=true;
  for(let i=0;i<2;i++){
    const senderStep=senderSteps[i],localStep=localStart+i;
    const sb=clockBlock(senderWav,senderStep),lb=clockBlock(receiverWav,localStep);
    if(!sb||!lb){ready=false;blocks.push({index:i,senderStep,localStep,ready:false,zeroFrames:0,total:TICK_FRAMES,mismatches:0,maxAbsSum:null});continue;}
    let blockMismatches=0,maxAbsSum=0;
    for(let f=0;f<TICK_FRAMES;f++){
      const sum=sb[f]+lb[f];
      framesChecked++;
      if(sum===0)zeroFrames++;
      else{blockMismatches++;if(mismatches.length<50)mismatches.push({block:i,frame:f,senderStep,localStep,senderPcm:sb[f],localPcm:lb[f],sum});maxAbsSum=Math.max(maxAbsSum,Math.abs(sum));}
    }
    blocks.push({index:i,senderStep,localStep,ready:true,zeroFrames:TICK_FRAMES-blockMismatches,total:TICK_FRAMES,mismatches:blockMismatches,maxAbsSum});
  }
  const ok=ready&&blocks.every(b=>b.ready&&b.mismatches===0);
  return {ready,ok,framesChecked,zeroFrames,mismatchFrames:framesChecked-zeroFrames,mismatches,blocks};
}
// Scan every in-range local start for the two-block cancellation; used to
// show the alignment neighbourhood (the record/clock diagram fixes the
// authoritative ordinal start, this is the physical frame confirmation).
export function findZeroStarts(senderWav,receiverWav,senderSteps){
  const maxStart=Math.floor(receiverWav.samples.length/TICK_FRAMES)-1;
  const hits=[];
  for(let s=1;s<=maxStart;s++){
    const result=verifyWitnessSum(senderWav,receiverWav,{senderSteps,localStart:s});
    if(result.ready&&result.ok)hits.push(s);
  }
  return hits;
}
