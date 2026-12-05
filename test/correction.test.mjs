import assert from 'node:assert/strict';
import test from 'node:test';
import {load,save} from '../src/archive.mjs';
import {clear,mount,tick} from '../src/clock.mjs';
import {planCorrection,adoptPlan,correctionProgress,stepCorrection} from '../src/correction.mjs';
import {parseWav,verifyWitnessSum,findZeroStarts} from '../src/linecheck.mjs';
import {clockPlate,inspectClock} from '../src/receipt.mjs';
import {wav} from '../src/waveform.mjs';
import {decodePng,encodePng} from '../src/png.mjs';

// The exact first shift from the work order: away rounding, +2 pulse, three real clocks.
const firstShift=()=>{const s=mount('away',2);return [1,2,3].reduce(state=>tick(state),s);};
const runPlain=(n,state=mount('away',2))=>{let s=state;for(let i=0;i<n;i++)s=tick(s);return s;};

test('scenario | the +2 away first shift is exactly [+2,-2,+2] at clock 3',()=>{
  const s=firstShift();
  assert.equal(s.samples.length,3);
  assert.deepEqual(s.samples.map(r=>[r.step,r.input,r.quarter,r.register]),[
    [1,2,8,2],[2,0,-6,-2],[3,0,6,2],
  ]);
  assert.equal(s.register,2);
});

test('planner | default work order enumerates five compliant plans and picks the 3-clock [1,-2,1]',()=>{
  const report=planCorrection(firstShift());
  assert.equal(report.feasible,true);
  assert.equal(report.candidates.length,5);
  assert.deepEqual(report.candidates.map(c=>c.comps),[
    [1,-2,1],          // L3 recommended
    [0,-1,2,-1],       // L4 dominated by L3
    [1,-2,1,0],        // L4 dominated by L3
    [1,-1,1,-1],       // L4 peak-1 Pareto alternative
    [1,0,1,-2],        // L4 dominated by L3
  ]);
  assert.deepEqual(report.adopted.comps,[1,-2,1]);
  assert.equal(report.adopted.clocks,3);
  assert.equal(report.adopted.peak,2);
  assert.equal(report.adopted.sum,0);
  assert.deepEqual(report.adopted.path.map(r=>[r.step,r.compensation,r.quarter,r.register]),[
    [4,1,-2,-1],[5,-2,-5,-1],[6,1,7,2],
  ]);
  assert.equal(report.adopted.targetRegister,2);           // -orig(6); orig(6)=-2
  assert.deepEqual(report.adopted.witnessSteps,[7,8]);
  assert.deepEqual(report.adopted.witnessRegisters,[-2,2]); // inverted vs orig [+2,-2]
  assert.ok(report.candidates.every(c=>c.comps.reduce((a,b)=>a+b,0)===0));
  assert.ok(report.candidates.every(c=>[...c.path,...c.witnessPath].every(r=>Math.abs(r.register)<=2)));
  assert.deepEqual(report.frontier.sort((a,b)=>a-b),[0,3]);
  const alt=report.selection.alternatives[0];
  assert.deepEqual(alt.comps,[1,-1,1,-1]);
  assert.equal(alt.extraClocks,1);
  assert.equal(alt.peakDelta,-1);
  assert.equal(report.selection.excluded.length,3);
});

test('planner | the three 4-clock peak-2 plans are dominated by the 3-clock choice',()=>{
  const report=planCorrection(firstShift());
  const byComps=Object.fromEntries(report.candidates.map(c=>[JSON.stringify(c.comps),c]));
  for(const comps of [[0,-1,2,-1],[1,-2,1,0],[1,0,1,-2]]){
    const c=byComps[JSON.stringify(comps)];
    assert.ok(c.dominatedBy.includes(0),`${JSON.stringify(comps)} must be dominated by [1,-2,1]`);
  }
  const pareto=byComps[JSON.stringify([1,-1,1,-1])];
  assert.deepEqual(pareto.dominatedBy,[]);
});

test('planner | daily-tightened limits re-plan to the feasible tradeoff or report infeasible',()=>{
  const tightClocks=planCorrection(firstShift(),{maxClocks:3,maxPeak:2});
  assert.deepEqual(tightClocks.candidates.map(c=>c.comps),[[1,-2,1]]);
  const tightPeak=planCorrection(firstShift(),{maxClocks:4,maxPeak:1});
  assert.deepEqual(tightPeak.candidates.map(c=>c.comps),[[1,-1,1,-1]]);
  assert.equal(tightPeak.adopted.peak,1);
  const impossible=planCorrection(firstShift(),{maxClocks:3,maxPeak:1});
  assert.equal(impossible.feasible,false);
  assert.throws(()=>adoptPlan(firstShift(),impossible),/No compliant plan/);
  assert.throws(()=>planCorrection(firstShift(),{maxClocks:0}),/Clock limit/);
  assert.throws(()=>planCorrection(firstShift(),{maxPeak:3.5}),/peak limit/i);
});

test('execution | adopted [1,-2,1] walks through the real pipeline and keeps inversion at witnesses',()=>{
  let state=adoptPlan(firstShift(),planCorrection(firstShift()));
  assert.deepEqual(correctionProgress(state),{planned:true,done:0,total:3,next:1,complete:false});
  state=stepCorrection(state); // clock 4, first compensation
  assert.equal(state.samples.length,4);
  assert.equal(state.samples[3].compensation,1);
  assert.deepEqual([state.samples[3].input,state.samples[3].quarter,state.samples[3].register],[1,-2,-1]);
  state=stepCorrection(state); // clock 5
  state=stepCorrection(state); // clock 6 last correction
  assert.deepEqual(state.samples.slice(3).map(r=>[r.step,r.input,r.register]),[[4,1,-1],[5,-2,-1],[6,1,2]]);
  assert.equal(correctionProgress(state).complete,true);
  assert.throws(()=>stepCorrection(state),/two zero-input witness/);
  state=tick(state); // witness clock 7, original manual entry, zero input
  state=tick(state); // witness clock 8
  assert.deepEqual(state.samples.map(r=>r.register),[2,-2,2,-1,-1,2,-2,2]);
  assert.deepEqual(state.samples.slice(6).map(r=>[r.step,r.input,r.register,Object.hasOwn(r,'compensation')]),
    [[7,0,-2,false],[8,0,2,false]]);
  assert.ok(state.samples.every(r=>Math.abs(r.register)<=2));
});

test('planner | progress counts only marked clocks inside the adopted segment',()=>{
  let state=adoptPlan(firstShift(),planCorrection(firstShift()));
  state=stepCorrection(state); // clock 4 belongs to the adopted segment start 4
  assert.equal(correctionProgress(state).done,1);
  // Re-plan from the new stop (clock 4 register -1): the fresh segment starts at 5.
  const report2=planCorrection(state,{maxClocks:4,maxPeak:2});
  assert.ok(report2.feasible);
  const replanned=adoptPlan(state,report2,report2.recommendation);
  assert.equal(replanned.plan.adopted.startStep,5);
  const progress=correctionProgress(replanned);
  assert.equal(progress.done,0); // old clock-4 marker is outside the new segment
  assert.equal(progress.next,replanned.plan.adopted.comps[0]);
});

test('archive | save after the first compensation reopens with plan and resumes at the real clock',()=>{
  let state=adoptPlan(firstShift(),planCorrection(firstShift()));
  state=stepCorrection(state); // only clock 4 has actually walked
  const text=save(state);
  const reopened=load(text);
  assert.equal(reopened.samples.length,4);
  assert.equal(reopened.register,-1);
  assert.equal(reopened.plan.adopted.comps.join(','),'1,-2,1');
  const progress=correctionProgress(reopened);
  assert.equal(progress.done,1);assert.equal(progress.next,-2);
  // No pre-scheduled clock may exist in the walked record.
  assert.equal(reopened.log.length,4);
  assert.deepEqual(reopened.log.map(e=>e.type),['tick','tick','tick','tick']);
  assert.deepEqual(reopened.samples.slice(3).map(r=>r.step),[4]);
  // Continue in the reopened original bench exactly to the end.
  let next=stepCorrection(reopened);
  next=stepCorrection(next);
  next=tick(next);next=tick(next);
  assert.deepEqual(next.samples.map(r=>r.register),[2,-2,2,-1,-1,2,-2,2]);
  assert.deepEqual(load(save(next)).samples.map(r=>r.register),[2,-2,2,-1,-1,2,-2,2]);
});

test('archive | compensated log entries replay through the same rounding and reject forgery',()=>{
  let state=adoptPlan(firstShift(),planCorrection(firstShift()));
  state=stepCorrection(state);
  const clone=structuredClone(state);
  clone.samples[3].register=1; // forge the clock-4 writeback
  assert.throws(()=>load(save(clone)),/differs/);
  const forgedLog=structuredClone(state);forgedLog.log[3].comp=9;
  assert.throws(()=>load(save(forgedLog)),/differs|peak limit/);
});

test('linecheck | delivered sender witnesses cancel the independent +2 original at local start 7 only among 6/7',()=>{
  let sender=adoptPlan(firstShift(),planCorrection(firstShift()));
  sender=stepCorrection(sender);sender=stepCorrection(sender);sender=stepCorrection(sender);
  sender=tick(sender);sender=tick(sender); // clocks 7,8 witnesses
  const senderWav=parseWav(wav(sender));
  const receiver=runPlain(8); // second page: same board, +2, no intervention, to clock 8
  const receiverWav=parseWav(wav(receiver));
  assert.deepEqual(receiver.samples.map(r=>r.register),[2,-2,2,-2,2,-2,2,-2]);
  const at7=verifyWitnessSum(senderWav,receiverWav,{senderSteps:[7,8],localStart:7});
  assert.equal(at7.ready,true);assert.equal(at7.ok,true);
  assert.equal(at7.framesChecked,160);assert.equal(at7.zeroFrames,160);
  assert.deepEqual(at7.blocks.map(b=>[b.senderStep,b.localStep,b.zeroFrames,b.maxAbsSum]),
    [[7,7,80,0],[8,8,80,0]]);
  const at6=verifyWitnessSum(senderWav,receiverWav,{senderSteps:[7,8],localStart:6});
  assert.equal(at6.ok,false);assert.equal(at6.mismatchFrames,160);
  assert.deepEqual(at6.blocks.map(b=>b.maxAbsSum),[8192,8192]); // ±2 + same-sign ±2 × gain 2048
  assert.deepEqual(findZeroStarts(senderWav,receiverWav,[7,8]),[1,3,5,7]); // alternating block periodicity; record fixes ordinal 7
});

test('linecheck | the traded peak-1 path cancels at prescribed local start 6 using clocks 6–7',()=>{
  const report=planCorrection(firstShift(),{maxClocks:4,maxPeak:1});
  let alt=adoptPlan(firstShift(),report,report.recommendation);
  // recommendation under peak-1 order is the only plan [1,-1,1,-1]
  assert.deepEqual(alt.plan.adopted.comps,[1,-1,1,-1]);
  for(let i=0;i<4;i++)alt=stepCorrection(alt);
  alt=tick(alt);alt=tick(alt); // witnesses clocks 8,9
  assert.deepEqual(alt.samples.slice(3).map(r=>r.register),[-1,0,1,-2,2,-2]);
  const altWav=parseWav(wav(alt));
  const receiverWav=parseWav(wav(runPlain(8)));
  const at6=verifyWitnessSum(altWav,receiverWav,{senderSteps:[8,9],localStart:6});
  assert.equal(at6.ok,true);assert.equal(at6.zeroFrames,160);
  const at7=verifyWitnessSum(altWav,receiverWav,{senderSteps:[8,9],localStart:7});
  assert.equal(at7.ok,false);
});

test('linecheck | incomplete two real clocks wait instead of merging',()=>{
  const sender=parseWav(wav(runPlain(8)));
  const short=parseWav(wav(runPlain(7))); // receiver page only through clock 7
  const result=verifyWitnessSum(sender,short,{senderSteps:[7,8],localStart:7});
  assert.equal(result.ready,false);assert.equal(result.ok,false);
  assert.equal(result.blocks[0].ready,true);   // local clock 7 exists
  assert.equal(result.blocks[1].ready,false);  // local clock 8 not yet captured
});

test('png | native 26x4 clock plate encodes and decodes and still passes pixel inspection',()=>{
  let state=adoptPlan(firstShift(),planCorrection(firstShift()));
  for(let i=0;i<3;i++)state=stepCorrection(state);
  state=tick(state);state=tick(state);
  const plate=clockPlate(state);
  const png=encodePng(26,4,plate);
  const decoded=decodePng(png);
  assert.equal(decoded.width,26);assert.equal(decoded.height,4);
  assert.deepEqual([...decoded.rgba],[...plate]);
  assert.match(inspectClock(state,decoded.rgba),/verified/);
});
