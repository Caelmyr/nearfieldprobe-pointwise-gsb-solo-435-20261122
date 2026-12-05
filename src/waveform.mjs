export const rate=8000, frames=80, gain=2048;
export function wav(state){
  const header=44,count=state.samples.length*frames,buffer=new ArrayBuffer(header+count*2);
  const view=new DataView(buffer);
  const word=(offset,value)=>[...value].forEach((character,i)=>view.setUint8(offset+i,character.charCodeAt(0)));
  word(0,'RIFF');view.setUint32(4,buffer.byteLength-8,true);word(8,'WAVE');word(12,'fmt ');
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,rate,true);
  view.setUint32(28,rate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);word(36,'data');view.setUint32(40,count*2,true);
  for(let i=0;i<count;i++)view.setInt16(header+i*2,state.samples[Math.floor(i/frames)].register*gain,true);
  return buffer;
}

export function inspectAudio(state,received){
  const wanted=new Uint8Array(wav(state)),actual=new Uint8Array(received);
  return wanted.length===actual.length&&wanted.every((byte,i)=>byte===actual[i]);
}
