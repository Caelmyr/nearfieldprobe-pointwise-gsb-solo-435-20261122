import {clip,csv,load,save} from './archive.mjs';
import {characterize,evaluateTicket} from './cycle.mjs';
import {clockPlate,height,inspectClock,verifyClock,width} from './receipt.mjs';
import {diagnose,loadOrder,openOrder,saveOrder,signTicket,advance,wipe} from './workorder.mjs';
import {inspectAudio,inspectWave,wav,wavWithMeta} from './waveform.mjs';
const $=id=>document.getElementById(id);
let order=openOrder('away',435), playback;
const bench=()=>order.bench;
function create(tag,value=''){const el=document.createElement(tag);el.textContent=value;return el;}
function display(id,text,error=false){$(id).textContent=text;$(id).dataset.error=error;}
function shiftId(){return $('shift').valueAsNumber;}
function verdictText(verdict){
  if(verdict.kind==='fault')return `Fault ticket · real period ${verdict.period} · signed response ${verdict.response.join(', ')}`;
  if(verdict.kind==='quiet')return `Quiet ticket · ${verdict.cause==='clear'?`real clear before tick ${verdict.clearTick+1}, `:''}${verdict.quietTicks} real zeros`;
  if(verdict.kind==='rejected')return `Rejected · ${verdict.reason}`;
  return `Pending · ${verdict.reason}`;
}
function render(){
  const current=bench(),info=characterize(current),qty=current.samples.length;
  $('now').textContent=`Tick ${qty} · State ${current.register}`;
  $('findings').textContent=info.silent?`Quiet confirmed · ${info.cause}`:info.period?`Observed period · ${info.period}`:'Awaiting actual tail samples';
  $('verdict').textContent=order.ticket?`Ticket: ${verdictText(order.ticket)}`:`Ticket: ${verdictText(evaluateTicket(current))}`;
  $('verdict').dataset.error=(order.ticket??evaluateTicket(current)).kind==='rejected';
  $('scope').getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(clockPlate(current,shiftId())),width,height),0,0);
  $('samples').replaceChildren(...current.samples.map(row=>{
    const tr=create('tr');[row.step,row.input,row.before,row.quarter,row.register].forEach(value=>tr.append(create('td',value)));return tr;
  }));
  $('tick').disabled=qty===24;$('clear').disabled=qty===0||qty===24||current.log.at(-1)?.type==='clear';
  $('wave').disabled=$('listen').disabled=qty===0;
  $('wave-meta').disabled=$('clock-id').disabled=$('save-order').disabled=$('sign').disabled=$('diagnose').disabled=qty===0;
}
function act(operation,message){try{order=operation();render();display('notice',message);}catch(error){display('notice',error.message,true);}}
function file(id,fn){$(id).onchange=async event=>{
  const source=event.target.files[0];event.target.value='';if(!source)return;
  try{await fn(source);}catch(error){display('audit',error.message,true);}
};}
function download(label,data,mime){
  const blob=new Blob([data],{type:mime}),a=create('a');a.href=URL.createObjectURL(blob);a.download=`register-ring-${label}`;
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}
$('mount').onclick=()=>act(()=>openOrder($('policy').value,shiftId(),{impulse:$('pulse').valueAsNumber}),'Quantizer fitted and successor order opened on the actual board.');
$('open-order').onclick=()=>act(()=>openOrder($('policy').value,shiftId(),{impulse:$('pulse').valueAsNumber}),'Successor order opened from the old first sample; later evidence must be sampled.');
$('tick').onclick=()=>act(()=>advance(order),'One actual register sample recorded.');
$('clear').onclick=()=>act(()=>wipe(order),'Feedback register cleared before the next tick.');
const claim=()=>$('claim').value||null;
$('sign').onclick=()=>{const next=signTicket(order,claim());order=next;render();display('notice',order.ticket.signed?'Ticket signed from real clock evidence.':'Not certifiable yet; no signed ticket issued.');};
$('diagnose').onclick=()=>{const d=diagnose(order);display('audit',`Quick diagnosis: ${d.kind.toUpperCase()}${d.period?` period ${d.period} [${d.response.join(', ')}]`:d.cause?` via ${d.cause}`:` · ${d.reason??''}`}`);};
$('clock').onclick=()=>$('scope').toBlob(blob=>download('clock.png',blob,'image/png'));
$('clock-id').onclick=()=>{
  const canvas=create('canvas');canvas.width=width;canvas.height=height;
  canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(clockPlate(bench(),shiftId())),width,height),0,0);
  canvas.toBlob(blob=>download('clock-shift.png',blob,'image/png'));
};
$('wave').onclick=()=>download('samples.wav',wav(bench()),'audio/wav');
$('wave-meta').onclick=()=>download('samples-shift.wav',wavWithMeta(bench(),{shiftId:shiftId(),firstTick:1,lastTick:bench().samples.length}),'audio/wav');
$('clip').onclick=()=>download('clip.json',JSON.stringify(clip(bench()),null,2)+'\n','application/json');
$('csv').onclick=()=>download('trace.csv',csv(bench()),'text/csv');
$('save').onclick=()=>download('shift.json',save(bench()),'application/json');
$('save-order').onclick=()=>{const signed=signTicket(order,claim());if(!signed.ticket.signed){display('notice','Not certifiable yet; the order was not saved as a signed ticket.',true);return;}order=signed;render();download('order.json',saveOrder(order),'application/json');};
$('listen').onclick=()=>{
  if(playback)URL.revokeObjectURL(playback);
  playback=URL.createObjectURL(new Blob([wav(bench())],{type:'audio/wav'}));
  const player=$('player');player.hidden=false;player.src=playback;player.play().catch(()=>display('notice','The player is ready for manual playback.'));
};
file('open',async source=>{const reopened=load(await source.text());order={...order,bench:reopened,ticket:null};$('policy').value=reopened.policy;$('pulse').value=reopened.impulse;render();display('audit','Original Register Ring trace reopened.');});
file('open-order-file',async source=>{
  order=loadOrder(await source.text());const reopened=bench();
  $('policy').value=reopened.policy;$('pulse').value=reopened.impulse;$('shift').value=order.shiftId;
  render();display('audit',`Signed order reopened at tick ${reopened.samples.length}; earlier sound stays frozen.`);
});
file('check-wave',async source=>{
  const buffer=await source.arrayBuffer();
  const result=inspectWave(bench(),buffer,shiftId());
  if(result.status!=='verified'){display('audit',`WAV ${result.status}: ${result.reason}`,true);return;}
  const exact=inspectAudio(bench(),buffer);
  display('audit',`WAV verified · ticket class from real PCM: ${result.kind}${result.meta?` · shift ${result.meta.shiftId}, ticks ${result.meta.firstTick}–${result.meta.lastTick}`:` · legacy plain export ${exact?'byte-identical':'(custom chunk present)'}`}`);
});
file('check-clock',async source=>{
  const bitmap=await createImageBitmap(source);
  try{
    if(bitmap.width!==width||bitmap.height!==height)throw new RangeError('Use a native 26×4 clock frame.');
    const canvas=create('canvas');canvas.width=width;canvas.height=height;
    const g=canvas.getContext('2d');g.drawImage(bitmap,0,0);
    const legacy=inspectClock(bench(),g.getImageData(0,0,width,height).data);
    const result=verifyClock(bench(),g.getImageData(0,0,width,height).data,shiftId());
    display('audit',`${legacy} · Structured: ${result.status}${result.reason?` · ${result.reason}`:result.clearTick!==null?` · clear before tick ${result.clearTick+1}`:''}`,result.status==='rejected');
  }finally{bitmap.close();}
});
render();
