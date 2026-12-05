export const rate=8000, frames=80, gain=2048;
export const metaChunkId='rrng';

// Plain legacy export: exactly 44 header bytes + PCM, no custom chunk.
export function wav(state){
  return packWav(state,null);
}

// New-shift export may carry one custom-named RIFF chunk holding the shift id
// and the actual work-order tick range; the PCM bytes stay byte-identical.
export function wavWithMeta(state,meta){
  if(meta&&(!Number.isInteger(meta.shiftId)||meta.shiftId<0||meta.shiftId>0xffffffff))throw new RangeError('Use a four-byte shift identifier.');
  return packWav(state,meta??null);
}

function packWav(state,meta){
  const count=state.samples.length*frames;
  const chunk=meta?8+16:0,header=44+chunk,buffer=new ArrayBuffer(header+count*2);
  const view=new DataView(buffer);
  const word=(offset,value)=>[...value].forEach((character,i)=>view.setUint8(offset+i,character.charCodeAt(0)));
  word(0,'RIFF');view.setUint32(4,buffer.byteLength-8,true);word(8,'WAVE');word(12,'fmt ');
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,rate,true);
  view.setUint32(28,rate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);
  let dataOffset=36;
  if(meta){
    word(36,metaChunkId);view.setUint32(40,16,true);
    view.setUint32(44,meta.shiftId>>>0,true);
    view.setUint32(48,(meta.firstTick??1)>>>0,true);
    view.setUint32(52,(meta.lastTick??state.samples.length)>>>0,true);
    view.setUint32(56,0,true);
    dataOffset=60;
  }
  word(dataOffset,'data');view.setUint32(dataOffset+4,count*2,true);
  const pcm=dataOffset+8;
  for(let i=0;i<count;i++)view.setInt16(pcm+i*2,state.samples[Math.floor(i/frames)].register*gain,true);
  return buffer;
}

// Receiver-side parse: walk real RIFF chunks instead of assuming offsets.
export function readWave(received){
  const bytes=received instanceof ArrayBuffer?new Uint8Array(received):new Uint8Array(received);
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const ascii=(offset,size)=>String.fromCharCode(...bytes.subarray(offset,offset+size));
  if(bytes.length<44||ascii(0,4)!=='RIFF'||ascii(8,4)!=='WAVE')throw new RangeError('Not a WAVE container.');
  let offset=12,meta=null,data=null;
  while(offset+8<=bytes.length){
    const id=ascii(offset,4),size=view.getUint32(offset+4,true),body=offset+8;
    if(body+size>bytes.length)throw new RangeError('RIFF chunk runs past the end of the file.');
    if(id==='fmt '){
      if(size<16||view.getUint16(body,true)!==1||view.getUint16(body+2,true)!==1||
        view.getUint32(body+4,true)!==rate||view.getUint16(body+14,true)!==16)throw new RangeError('Only mono 8 kHz PCM16 originals are accepted.');
    }else if(id===metaChunkId&&size>=12){
      meta={shiftId:view.getUint32(body,true),firstTick:view.getUint32(body+4,true),lastTick:view.getUint32(body+8,true)};
    }else if(id==='data'){
      data={offset:body,size};
    }
    const next=body+size+(size&1);
    if(next>bytes.length)break;
    offset=next;
  }
  if(!data)throw new RangeError('WAV has no PCM data chunk.');
  if(data.size%(2*frames)!==0)throw new RangeError('Each real clock tick must hold exactly 80 PCM frames.');
  const ticks=data.size/(2*frames),samples=[];
  for(let tick=0;tick<ticks;tick++){
    const value=view.getInt16(data.offset+tick*frames*2,true);
    if(value%gain!==0)throw new RangeError('PCM level is not an integer register times 2048.');
    samples.push(value/gain);
  }
  return {samples,meta,ticks};
}

// What kind of ticket the real PCM itself supports, with no bench context.
export function classifyAudio(parsed){
  const seq=parsed.samples;
  if(seq.length===0)return {kind:'pending',reason:'No PCM samples recorded.'};
  for(let i=2;i<seq.length;i++){
    if(seq[i]!==0&&seq[i]===seq[i-2]&&seq[i-1]!==0)return {kind:'fault',period:2,response:seq};
  }
  const tail=seq.slice(-4);
  if(tail.length===4&&tail.every(v=>v===0))return {kind:'quiet',response:seq};
  return {kind:'pending',reason:'Neither a signed return nor four real zeros is present in the PCM.'};
}

export function inspectWave(state,received,shiftId=null){
  let parsed;
  try{parsed=readWave(received);}catch(error){return {status:'rejected',reason:error.message};}
  const wanted=state.samples.map(row=>row.register);
  if(parsed.ticks!==wanted.length)return {status:'rejected',reason:`PCM holds ${parsed.ticks} ticks but the register file holds ${wanted.length}.`};
  const flipped=parsed.samples.every((v,i)=>v===-wanted[i]);
  if(!parsed.samples.every((v,i)=>v===wanted[i])){
    return {status:'rejected',reason:flipped?'PCM levels are sign-flipped against the registered output.':'PCM order or levels disagree with the signed registers.'};
  }
  if(shiftId!==null){
    if(!parsed.meta)return {status:'rejected',reason:'Shift WAV must carry the custom RIFF shift chunk.'};
    if(parsed.meta.shiftId!==shiftId)return {status:'rejected',reason:'RIFF shift id belongs to another shift.'};
  }
  return {status:'verified',meta:parsed.meta,kind:classifyAudio(parsed).kind};
}

export function inspectAudio(state,received){
  const wanted=new Uint8Array(wav(state));
  const actual=received instanceof ArrayBuffer?new Uint8Array(received):new Uint8Array(received);
  return wanted.length===actual.length&&wanted.every((byte,i)=>byte===actual[i]);
}
