// Register Ring handover driver — executes the real work order through the same
// src bench modules (no bypass): first shift to clock 3, save/reopen, plan and
// adopt a compliant integer compensation, walk it clock by clock with a
// save/reopen milestone after the first compensation, then the two zero-input
// witness clocks. Produces the receiver package and runs the frame-wise merge
// evidence. Usage: node tools/handover.mjs [baseline|plan|finish|receiver|verify|all]
import {writeFileSync,mkdirSync,readFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {mount,tick} from '../src/clock.mjs';
import {load,save} from '../src/archive.mjs';
import {adoptPlan,correctionProgress,planCorrection,stepCorrection} from '../src/correction.mjs';
import {clockPlate,inspectClock} from '../src/receipt.mjs';
import {inspectAudio,wav} from '../src/waveform.mjs';
import {findZeroStarts,parseWav,verifyWitnessSum} from '../src/linecheck.mjs';
import {decodePng,encodePng} from '../src/png.mjs';

const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const OUT=resolve(ROOT,'handover');
mkdirSync(OUT,{recursive:true});
const P=name=>resolve(OUT,name);
const writeText=(name,text)=>writeFileSync(P(name),text);
const writeJson=(name,value)=>writeText(name,JSON.stringify(value,null,2)+'\n');
const writeBinary=(name,data)=>writeFileSync(P(name),Buffer.from(data));
const platePng=state=>encodePng(26,4,clockPlate(state));
const wavBytes=state=>Buffer.from(wav(state));
const logRows=state=>state.samples.map(r=>({step:r.step,input:r.input,compensation:r.compensation??null,before:r.before,quarter:r.quarter,register:r.register,epoch:r.epoch}));

function firstShift(){const s=mount('away',2);return [1,2,3].reduce(st=>tick(st),s);}
function originalEight(){let s=mount('away',2);for(let i=0;i<8;i++)s=tick(s);return s;}

function stageBaseline(){
  const s=firstShift();
  writeText('milestone-clock3-trace.json',save(s));
  writeBinary('milestone-clock3.wav',wavBytes(s));
  writeBinary('milestone-clock3.png',platePng(s));
  console.log('[baseline] +2 away shift actually sampled to clock 3:');
  console.table(logRows(s));
  return s;
}
function stagePlan(){
  const s=load(readFileSync(P('milestone-clock3-trace.json'),'utf8')); // genuine reopen
  if(s.samples.length!==3||s.register!==2)throw new Error('baseline reopen did not restore clock-3 stop');
  const report=planCorrection(s,{maxClocks:4,maxPeak:2});
  if(!report.feasible)throw new Error('default work order has no compliant plan');
  writeJson('plan-report.json',report);
  const tightAlt=planCorrection(s,{maxClocks:4,maxPeak:1});
  writeJson('alternative-peak1-plan.json',tightAlt);
  let state=adoptPlan(s,report,report.recommendation);
  state=stepCorrection(state); // the FIRST real compensation (clock 4, c=+1)
  writeText('milestone-after-first-comp.json',save(state));
  writeBinary('milestone-after-first-comp.png',platePng(state));
  console.log(`[plan] reopened clock ${s.samples.length} stop; adopted ${JSON.stringify(report.adopted.comps)}`);
  console.log(`[plan] first compensation walked at clock 4 -> register ${state.register}; saved milestone with ${state.samples.length} real ticks`);
  console.log('[plan] tradeoff alternative:',report.selection.alternatives.map(a=>a.costNote).join(' | '));
  return state;
}
function stageFinish(){
  const state=load(readFileSync(P('milestone-after-first-comp.json'),'utf8')); // fresh-process reopen
  const progress=correctionProgress(state);
  if(progress.done!==1||progress.next!==-2)throw new Error('after-first-comp reopen lost plan position');
  let cur=state;
  while(!correctionProgress(cur).complete)cur=stepCorrection(cur); // clocks 5 and 6
  cur=tick(cur); // witness clock 7, real zero input via the original clock entry
  cur=tick(cur); // witness clock 8
  if(cur.samples.length!==8)throw new Error('expected 8 walked clocks');
  writeText('register-ring-handover.json',save(cur));
  writeBinary('register-ring-sender.wav',wavBytes(cur));
  writeBinary('register-ring-clock.png',platePng(cur));
  console.log('[finish] reopened after first compensation and walked to clock 8:');
  console.table(logRows(cur));
  return cur;
}
function stageReceiver(){
  const r=originalEight(); // second page: same quantizer, +2, no intervention, to clock 8
  writeBinary('receiver-original-clock8.wav',wavBytes(r));
  writeBinary('receiver-clock8.png',platePng(r));
  writeText('receiver-original-clock8-trace.json',save(r));
  console.log('[receiver] independent +2 no-intervention capture to clock 8:',r.samples.map(x=>x.register).join(','));
  return r;
}
function stageVerify(){
  const record=JSON.parse(readFileSync(P('register-ring-handover.json'),'utf8'));
  const senderState=load(readFileSync(P('register-ring-handover.json'),'utf8'));
  const senderBuf=readFileSync(P('register-ring-sender.wav'));
  const refBuf=readFileSync(P('receiver-original-clock8.wav'));
  const senderPng=decodePng(readFileSync(P('register-ring-clock.png')));
  const senderWav=parseWav(senderBuf);
  const refWav=parseWav(refBuf);
  const senderSteps=senderState.plan.adopted.witnessSteps; // [7,8]
  const audioMatch=inspectAudio(senderState,senderBuf);
  const clockVerdict=inspectClock(senderState,senderPng.rgba);
  const receiverCanonical=inspectAudio(originalEight(),refBuf);
  const matrix=[];
  for(const start of [...new Set([6,7,senderSteps[0]])]){
    const result=verifyWitnessSum(senderWav,refWav,{senderSteps,localStart:start});
    matrix.push({localStart:start,recordMapping:start===senderSteps[0],ready:result.ready,ok:result.ok,
      framesChecked:result.framesChecked,zeroFrames:result.zeroFrames,mismatchFrames:result.mismatchFrames,
      blocks:result.blocks.map(b=>({senderStep:b.senderStep,localStep:b.localStep,ready:b.ready,zeroFrames:b.zeroFrames,maxAbsSum:b.maxAbsSum}))});
  }
  const zeroStarts=findZeroStarts(senderWav,refWav,senderSteps);
  // The documented Pareto alternative, simulated ONLY for evidence; never written to the walked record.
  const altReport=planCorrection(firstShift(),{maxClocks:4,maxPeak:1});
  let alt=adoptPlan(firstShift(),altReport,altReport.recommendation);
  for(let i=0;i<4;i++)alt=stepCorrection(alt);
  alt=tick(alt);alt=tick(alt); // its witnesses are clocks 9? no: 8 and 9
  const altWav=parseWav(wav(alt));
  const altAt6=verifyWitnessSum(altWav,refWav,{senderSteps:[8,9],localStart:6});
  const altAt7=verifyWitnessSum(altWav,refWav,{senderSteps:[8,9],localStart:7});
  const milestone3Reopen=load(readFileSync(P('milestone-clock3-trace.json'),'utf8'));
  const afterFirst=load(readFileSync(P('milestone-after-first-comp.json'),'utf8'));
  const evidence={
    generatedAt:new Date().toISOString(),
    workOrder:senderState.plan.workOrder,
    shift:{policy:senderState.policy,impulse:senderState.impulse,stopAfterClock:3,
      initialRegisters:senderState.samples.slice(0,3).map(r=>r.register)},
    adopted:{comps:senderState.plan.adopted.comps,clocks:senderState.plan.adopted.clocks,peak:senderState.plan.adopted.peak,
      correctionSteps:[4,5,6],lastCorrectionStep:6,targetRegister:2,
      witnessSteps:senderSteps,witnessRegisters:senderState.plan.adopted.witnessRegisters},
    finalWalk:logRows(senderState),
    reopenProof:{
      clock3FileTicks:milestone3Reopen.samples.length,clock3RestoredRegister:milestone3Reopen.register,
      clock3ContinueTick4Register:tick(milestone3Reopen).register,
      afterFirstCompFileTicks:afterFirst.samples.length,afterFirstCompRegister:afterFirst.register,
      afterFirstCompPlanDone:correctionProgress(afterFirst).done,nextComp:correctionProgress(afterFirst).next,
      plannedClocksAbsentFromWalkedLog:afterFirst.log.length===4,
    },
    upstream:{senderWavByteMatchesRecord:audioMatch,senderClockPng:clockVerdict,
      receiverWavMatchesCanonicalPlus2Clock8:receiverCanonical,
      recordSchema:record.schema,recordStateKeys:Object.keys(record.state)},
    mergeMatrixAdopted:matrix,
    pcmZeroStartsForAdoptedWitnesses:zeroStarts,
    designatedStart:senderSteps[0],
    tradeoffAlternative:{
      comps:altReport.adopted.comps,clocks:4,peak:1,witnessSteps:[8,9],
      simulatedFinalRegisters:alt.samples.map(r=>r.register),
      checkAtLocalStart6:{ok:altAt6.ok,zeroFrames:altAt6.zeroFrames,blocks:altAt6.blocks.map(b=>({senderStep:b.senderStep,localStep:b.localStep,zeroFrames:b.zeroFrames,maxAbsSum:b.maxAbsSum}))},
      checkAtLocalStart7:{ok:altAt7.ok,mismatchFrames:altAt7.mismatchFrames},
      note:'Not adopted and not present in the delivered walked record; shown only to document the +1-clock / peak-1 tradeoff.',
    },
    gates:{
      upstreamAudioAndClock: audioMatch&&/verified/.test(clockVerdict)&&receiverCanonical,
      designatedMergeZero: matrix.find(m=>m.localStart===senderSteps[0]).ok,
      prescribedStart6OffByOneFails: !matrix.find(m=>m.localStart===6).ok,
      alternativeStart6Zero: altAt6.ok,
    },
  };
  writeJson('verification.json',evidence);
  console.log('[verify] upstream:',evidence.upstream);
  console.log('[verify] adopted merge matrix:');console.table(matrix);
  console.log('[verify] zero-sum PCM starts (block periodicity aliases):',zeroStarts);
  console.log('[verify] alternative peak-1 at start 6:',evidence.tradeoffAlternative.checkAtLocalStart6);
  console.log('[verify] gates:',evidence.gates);
  const mandatory=evidence.gates.upstreamAudioAndClock&&evidence.gates.designatedMergeZero&&evidence.gates.prescribedStart6OffByOneFails;
  if(!mandatory){console.error('[verify] MANDATORY GATES FAILED');process.exitCode=1;}
  else console.log('[verify] ALL MANDATORY HANDOVER GATES PASS');
  return evidence;
}
const stage=process.argv[2]??'all';
if(stage==='baseline')stageBaseline();
else if(stage==='plan')stagePlan();
else if(stage==='finish')stageFinish();
else if(stage==='receiver')stageReceiver();
else if(stage==='verify')stageVerify();
else if(stage==='all'){stageBaseline();stagePlan();stageFinish();stageReceiver();stageVerify();}
else{console.error(`Unknown stage ${stage}`);process.exit(2);}
