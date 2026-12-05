import {clip,csv,load,openRecord,save} from './archive.mjs';
import {clear,maxTicks,mount,tick} from './clock.mjs';
import {characterize} from './cycle.mjs';
import {clockPlate,height,inspectClock,width} from './receipt.mjs';
import {inspectAudio,wav} from './waveform.mjs';
import {adoptPlan,correctionProgress,planCorrection,stepCorrection} from './correction.mjs';
import {parseWav,verifyWitnessSum} from './linecheck.mjs';
const $=id=>document.getElementById(id);
let current=mount('away'), playback;
let planReport=null,selectedPlanIndex=null;
const recv={sender:null,ref:null,recordText:null,recordState:null,senderSteps:[7,8],clockBitmap:null};
function create(tag,value=''){const el=document.createElement(tag);el.textContent=value;return el;}
function display(id,text,error=false){$(id).textContent=text;$(id).dataset.error=error;}
function signed(n){return n>0?`+${n}`:String(n);}
function render(){
  const info=characterize(current),qty=current.samples.length;
  $('now').textContent=`Tick ${qty} · State ${signed(current.register)}`;
  $('findings').textContent=info.silent?`Quiet confirmed · ${info.cause}`:info.period?`Observed period · ${info.period}`:'Awaiting actual tail samples';
  $('scope').getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(clockPlate(current)),width,height),0,0);
  $('samples').replaceChildren(...current.samples.map(row=>{
    const tr=create('tr');
    [row.step,row.input,row.compensation===undefined?'—':signed(row.compensation),row.before,row.quarter,row.register].forEach(value=>tr.append(create('td',value)));
    return tr;
  }));
  $('tick').disabled=qty===maxTicks;$('clear').disabled=qty===0||qty===maxTicks||current.log.at(-1)?.type==='clear';
  $('wave').disabled=$('listen').disabled=qty===0;
  renderCorrection();
}
function renderCorrection(){
  const progress=correctionProgress(current);
  const stop=`Current real stop: clock ${current.samples.length} · signed register ${signed(current.register)} · policy ${current.policy}`;
  $('plan-status').dataset.error=false;
  if(!$('plan-status').textContent&&current.plan){
    const a=current.plan.adopted;
    $('plan-status').textContent=`Adopted plan ${JSON.stringify(a.comps)} on clocks ${a.startStep}–${a.lastStep} (peak ${a.peak}); witness clocks ${a.witnessSteps.join(', ')}.`;
  }
  $('correction-progress').textContent=progress.planned
    ? progress.complete
      ? `Correction segment complete (${progress.total}/${progress.total} walked). Now advance the original sample clock twice with zero input to walk witness clocks ${current.plan.adopted.witnessSteps.join(' and ')}.`
      : `Correction progress ${progress.done}/${progress.total}; next planned compensation ${signed(progress.next)} at clock ${current.samples.length+1}.`
    : stop;
  $('step-comp').disabled=!progress.planned||progress.complete||current.samples.length===maxTicks;
  $('discard-plan').disabled=!current.plan;
  $('plan').disabled=current.samples.length===maxTicks;
  renderPlanTable();
}
function renderPlanTable(){
  const report=planReport??current.plan;
  const body=$('plan-candidates');body.replaceChildren();
  if(!report?.candidates){body.append(create('tr','No plan computed yet. Set the daily limits and compute a compliant plan from the current stop.'));return;}
  const chosen=selectedPlanIndex??report.chosenIndex??report.recommendation;
  for(const c of report.candidates){
    const tr=create('tr');
    const pick=create('td');const radio=document.createElement('input');radio.type='radio';radio.name='planpick';radio.value=String(c._index??report.candidates.indexOf(c));
    radio.checked=Number(radio.value)===chosen;
    radio.disabled=!!current.plan&&!planReport;
    radio.addEventListener('change',()=>{selectedPlanIndex=Number(radio.value);renderPlanTable();});
    pick.append(radio);tr.append(pick);
    tr.append(create('td',`#${report.candidates.indexOf(c)+1}`));
    tr.append(create('td',c.comps.map((v,i)=>`k${c.startStep+i}:${signed(v)}`).join('  ')));
    tr.append(create('td',String(c.clocks)));
    tr.append(create('td',String(c.peak)));
    tr.append(create('td',`k${c.lastStep} r=${signed(c.path.at(-1).register)} → target ${signed(c.targetRegister)}`));
    tr.append(create('td',`k${c.witnessSteps[0]}–${c.witnessSteps.at(-1)}: [${c.witnessRegisters.map(signed).join(', ')}]`));
    const verdict=create('td');
    if(c.dominatedBy.length){verdict.textContent=`Dominated by ${c.dominatedBy.map(j=>JSON.stringify(report.candidates[j].comps)).join(' / ')} — excluded`;verdict.dataset.error='true';}
    else if(report.recommendation===report.candidates.indexOf(c)){verdict.textContent='Workbench choice (Pareto, fewest clocks)';}
    else{const alt=report.selection?.alternatives?.find(a=>a.index===report.candidates.indexOf(c));verdict.textContent=alt?`Tradeoff alternative: +${alt.extraClocks} clock, peak ${c.peak} vs ${report.adopted.peak}`:'Pareto alternative';}
    tr.append(verdict);body.append(tr);
  }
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
$('mount').onclick=()=>{planReport=null;selectedPlanIndex=null;act(()=>mount($('policy').value,$('pulse').valueAsNumber),'Quantizer and initial pulse fitted.');$('plan-status').textContent='';};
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
file('open',async source=>{
  const text=await source.text();
  current=load(text);
  $('policy').value=current.policy;$('pulse').value=current.impulse;
  if(current.workOrder){$('wo-clocks').value=current.workOrder.maxClocks;$('wo-peak').value=current.workOrder.maxPeak;}
  planReport=null;selectedPlanIndex=current.plan?.chosenIndex??null;
  $('plan-status').textContent=current.plan?`Reopened adopted plan ${JSON.stringify(current.plan.adopted.comps)}; walked correction rows are preserved in the record.`:'Original Register Ring trace reopened.';
  render();display('audit','Original Register Ring trace reopened.');
});
file('check-wave',async source=>{
  const good=inspectAudio(current,await source.arrayBuffer());
  display('audit',good?'Original sample data verified.':'WAV does not match the recorded samples.',!good);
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
// ---- Correction work order ----
$('plan').onclick=()=>{
  try{
    const wo={maxClocks:Number($('wo-clocks').value),maxPeak:Number($('wo-peak').value)};
    planReport=planCorrection(current,wo);selectedPlanIndex=planReport.recommendation;
    renderPlanTable();
    display('plan-status',planReport.message,!planReport.feasible);
  }catch(error){planReport=null;renderPlanTable();display('plan-status',error.message,true);}
};
$('adopt-plan').onclick=()=>{
  const report=planReport??current.plan;
  if(!report?.feasible){display('plan-status','Compute a feasible compliant plan first.',true);return;}
  const index=selectedPlanIndex??report.recommendation;
  try{
    current=adoptPlan(current,report,index);planReport=current.plan;selectedPlanIndex=index;
    render();
    const a=current.plan.adopted;
    display('plan-status',`Workbench adopted ${JSON.stringify(a.comps)} over clocks ${a.startStep}–${a.lastStep}: sum 0, peak ${a.peak}, registers bounded by 2; witnesses ${a.witnessSteps.join(',')}. ${current.plan.selection.alternatives.length?current.plan.selection.alternatives[0].costNote:''}`);
  }catch(error){display('plan-status',error.message,true);}
};
$('step-comp').onclick=()=>act(()=>stepCorrection(current),'Planned integer compensation walked through the exact 4× rounding and register writeback.');
$('discard-plan').onclick=()=>{planReport=null;selectedPlanIndex=null;current={...current,plan:null};render();display('plan-status','Pending schedule discarded; walked samples and feedback are untouched.');};
// ---- Receiving line merge ----
const recvFile=(fn)=>async event=>{const f=event.target.files[0];event.target.value='';if(!f)return;try{await fn(f);}catch(error){display('recv-verdict',error.message,true);}};
$('recv-sender-wav').onchange=recvFile(async f=>{recv.sender=await f.arrayBuffer();});
$('recv-ref-wav').onchange=recvFile(async f=>{recv.ref=await f.arrayBuffer();});
$('recv-record').onchange=recvFile(async f=>{
  const text=await f.text();recv.recordText=text;
  const opened=openRecord(text);recv.recordState=opened.state;
  const steps=opened.handover?.plan?.adopted?.witnessSteps??opened.state.plan?.adopted?.witnessSteps;
  if(Array.isArray(steps)&&steps.length===2){recv.senderSteps=steps;$('recv-start').value=steps[0];}
  display('recv-verdict',`Sender record reopened: ${opened.state.samples.length} real ticks; witness clocks ${recv.senderSteps.join('–')}. Upstream replay ready.`);
});
$('recv-clock').onchange=recvFile(async f=>{recv.clockBitmap=await createImageBitmap(f);});
function recvRow(alignment,block,result){
  const tr=create('tr');
  tr.append(create('td',alignment));
  tr.append(create('td',`k${block.senderStep}`));
  tr.append(create('td',`k${block.localStep}`));
  tr.append(create('td',`${block.ready?block.total:'—'}`));
  tr.append(create('td',block.ready?`${block.zeroFrames}/${block.total}`:'incomplete'));
  tr.append(create('td',block.maxAbsSum===null?'—':String(block.maxAbsSum)));
  const gate=create('td',block.ready?(block.mismatches===0?'ZERO SUM':'MISMATCH'):'WAIT');
  gate.dataset.error=block.ready&&block.mismatches>0;
  tr.append(gate);return tr;
}
async function upstreamChecks(){
  const lines=[];
  if(recv.recordState&&recv.sender){
    lines.push(`record replay + sender WAV byte check: ${inspectAudio(recv.recordState,recv.sender)?'verified identical to recorded samples':'WAV disagrees with record'}`);
  }
  if(recv.clockBitmap&&recv.recordState){
    try{
      const bm=recv.clockBitmap;
      if(bm.width!==width||bm.height!==height)throw new RangeError('Clock PNG must be native 26×4.');
      const canvas=create('canvas');canvas.width=width;canvas.height=height;const g=canvas.getContext('2d');g.drawImage(bm,0,0);
      lines.push(`clock PNG: ${inspectClock(recv.recordState,g.getImageData(0,0,width,height).data)}`);
    }finally{recv.clockBitmap.close?.();recv.clockBitmap=null;}
  }
  return lines;
}
async function runReceiveCheck(start,{matrix=false}={}){
  const body=$('recv-rows');
  try{
    if(!recv.sender||!recv.ref)throw new RangeError('Open both the sender WAV and the receiving bench original WAV first.');
    const senderWav=parseWav(recv.sender),refWav=parseWav(recv.ref);
    const starts=matrix?[...new Set([6,7,Number($('recv-start').value)||recv.senderSteps[0]])]:[start];
    const upstream=await upstreamChecks();
    const summaries=[];
    body.replaceChildren();
    for(const s of starts){
      const result=verifyWitnessSum(senderWav,refWav,{senderSteps:recv.senderSteps,localStart:s});
      const alignment=`start local k${s}${s===recv.senderSteps[0]?' (record mapping)':''}`;
      for(const block of result.blocks)body.append(recvRow(alignment,block,block));
      summaries.push({s,result});
    }
    const designated=summaries.find(x=>x.s===(Number($('recv-start').value)||recv.senderSteps[0]))??summaries[0];
    const allPass=summaries.every(x=>x.result.ok);
    const upstreamOk=upstream.every(l=>!/disagrees|differs|Awaiting/.test(l));
    const verdict=$('recv-verdict');
    const head=upstream.length?`Upstream: ${upstream.join(' · ')}. `:'';
    if(matrix){
      const map=summaries.map(x=>`start ${x.s}: ${x.result.ready?(x.result.ok?'ZERO-SUM PASS':`${x.result.mismatchFrames} nonzero frames`):'clocks missing'}`).join('; ');
      display('recv-verdict',`${head}Matrix — ${map}. ${allPass?'Every tried alignment passes (unexpected for off-by-one candidates); use the record mapping.':'The record-mapped start must be the zero-sum alignment; an off-by-one start is expected to fail and triggers re-alignment.'}`,false);
    }else if(designated.result.ready&&designated.result.ok&&upstreamOk){
      display('recv-verdict',`${head}LINE MERGE ALLOWED at local start ${designated.s}: both sender witness clocks (k${recv.senderSteps[0]}–k${recv.senderSteps[1]}) sum to zero over all 160 PCM frames with local clocks k${designated.s}–k${designated.s+1}.`);
    }else if(!designated.result.ready){
      display('recv-verdict',`${head}WAIT: both real local clocks for start ${designated.s} are not yet captured (need through clock ${designated.s+1}); complete the second real witness clock and re-check.`,true);
    }else{
      display('recv-verdict',`${head}MERGE BLOCKED at local start ${designated.s}: ${designated.result.mismatchFrames} of ${designated.result.framesChecked} frames nonzero (max |sum| ${Math.max(...designated.result.blocks.map(b=>b.maxAbsSum??0))}). Shift the local start by one clock and re-check.`,true);
    }
  }catch(error){display('recv-verdict',error.message,true);}
}
$('recv-check').onclick=()=>runReceiveCheck(Number($('recv-start').value));
$('recv-start6').onclick=()=>{$('recv-start').value=6;runReceiveCheck(6);};
$('recv-start7').onclick=()=>{$('recv-start').value=7;runReceiveCheck(7);};
$('recv-matrix').onclick=()=>runReceiveCheck(Number($('recv-start').value)||recv.senderSteps[0],{matrix:true});
render();
