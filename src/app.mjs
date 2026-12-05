import {clip,csv,load,save} from './archive.mjs';
import {clear,maxTicks,mount,tick} from './clock.mjs';
import {characterize} from './cycle.mjs';
import {clockPlate,height,inspectClock,width} from './receipt.mjs';
import {inspectAudio,wav} from './waveform.mjs';
const $=id=>document.getElementById(id);
let current=mount('away'), playback;
function create(tag,value=''){const el=document.createElement(tag);el.textContent=value;return el;}
function display(id,text,error=false){$(id).textContent=text;$(id).dataset.error=error;}
function render(){
  const info=characterize(current),qty=current.samples.length;
  $('now').textContent=`Tick ${qty} · State ${current.register}`;
  $('findings').textContent=info.silent?`Quiet confirmed · ${info.cause}`:info.period?`Observed period · ${info.period}`:'Awaiting actual tail samples';
  $('scope').getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(clockPlate(current)),width,height),0,0);
  $('samples').replaceChildren(...current.samples.map(row=>{
    const tr=create('tr');[row.step,row.input,row.before,row.quarter,row.register].forEach(value=>tr.append(create('td',value)));return tr;
  }));
  $('tick').disabled=qty===maxTicks;$('clear').disabled=qty===0||qty===maxTicks||current.log.at(-1)?.type==='clear';
  $('wave').disabled=$('listen').disabled=qty===0;
}
function act(operation,message){try{current=operation();render();display('notice',message);}catch(error){display('notice',error.message,true);}}
function file(id,fn){$(id).onchange=async event=>{
  const source=event.target.files[0];event.target.value='';if(!source)return;
  try{await fn(source);}catch(error){display('audit',error.message,true);}
};}
function download(label,data,mime){
  const blob=new Blob([data],{type:mime}),a=create('a');a.href=URL.createObjectURL(blob);a.download=`register-ring-${label}`;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}
$('mount').onclick=()=>act(()=>mount($('policy').value,$('pulse').valueAsNumber),'Quantizer and initial pulse fitted.');
$('tick').onclick=()=>act(()=>tick(current),'One actual register sample recorded.');
$('clear').onclick=()=>act(()=>clear(current),'Feedback register cleared before the next tick.');
$('clock').onclick=()=>$('scope').toBlob(blob=>download('clock.png',blob,'image/png'),'image/png');
$('wave').onclick=()=>download('samples.wav',wav(current),'audio/wav');
$('clip').onclick=()=>download('clip.json',JSON.stringify(clip(current),null,2)+'\n','application/json');
$('csv').onclick=()=>download('trace.csv',csv(current),'text/csv');
$('save').onclick=()=>download('shift.json',save(current),'application/json');
$('listen').onclick=()=>{
  if(playback)URL.revokeObjectURL(playback);
  playback=URL.createObjectURL(new Blob([wav(current)],{type:'audio/wav'}));
  const player=$('player');player.hidden=false;player.src=playback;player.play().catch(()=>display('notice','The player is ready for manual playback.'));
};
file('open',async source=>{current=load(await source.text());$('policy').value=current.policy;$('pulse').value=current.impulse;render();display('audit','Original Register Ring trace reopened.');});
file('check-wave',async source=>{
  const good=inspectAudio(current,await source.arrayBuffer());display('audit',good?'Original sample data verified.':'WAV does not match the recorded samples.',!good);
});
file('check-clock',async source=>{
  const bitmap=await createImageBitmap(source);
  try{
    if(bitmap.width!==width||bitmap.height!==height)throw new RangeError('Use a native 26×4 clock frame.');
    const canvas=create('canvas');canvas.width=width;canvas.height=height;
    const g=canvas.getContext('2d');g.drawImage(bitmap,0,0);
    const result=inspectClock(current,g.getImageData(0,0,width,height).data);display('audit',result,result.includes('disagrees'));
  }finally{bitmap.close();}
});
render();
