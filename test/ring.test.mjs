import assert from 'node:assert/strict';
import test from 'node:test';
import {clip,csv,load,replay,save} from '../src/archive.mjs';
import {clear,mount,tick} from '../src/clock.mjs';
import {characterize} from '../src/cycle.mjs';
import {idealQuarter,quantize} from '../src/quantizer.mjs';
import {clockPlate,inspectClock} from '../src/receipt.mjs';
import {frames,gain,inspectAudio,rate,wav} from '../src/waveform.mjs';
const time=(n,s)=>Array.from({length:n}).reduce(tick,s);
const run=(n,policy='away',impulse=1)=>time(n,mount(policy,impulse));
const forced=()=>time(5,clear(run(3)));
const val=(data,i)=>new DataView(data).getInt16(44+2*i,true);
const pixel=(data,x,y)=>data.slice((y*26+x)*4,(y*26+x)*4+4);

test('quantizer | nearest writes back real negative and positive fractions',()=>{
  assert.equal(idealQuarter(0,1),-3);assert.equal(quantize(-3,'away'),-1);assert.equal(quantize(3,'away'),1);
});
test('quantizer | truncation toward zero never floors a negative fraction',()=>assert.equal(quantize(-3,'toward'),0));
test('quantizer | half ties away are signed and symmetric',()=>assert.deepEqual([-6,-2,2,6].map(x=>quantize(x,'away')),[-2,-1,1,2]));
test('quantizer | rejects inexact numerators and unknown policies',()=>{
  assert.throws(()=>quantize(3.5,'away'),RangeError);assert.throws(()=>quantize(3,'up'),RangeError);
});
test('quantizer | actual nearest magnitude two can be another limit cycle',()=>assert.deepEqual(run(7,'away',4).samples.map(row=>row.register),[4,-3,2,-2,2,-2,2]));

test('clock | same first pulse generates identical observed output on both boards',()=>assert.deepEqual(run(1).samples,run(1,'toward').samples));
test('clock | true clear resets feedback before the next sample',()=>{
  const first=run(3),cleared=clear(first),after=tick(cleared);
  assert.equal(first.register,1);assert.equal(cleared.register,0);assert.equal(cleared.samples.length,3);
  assert.deepEqual(after.samples[3],{step:4,input:0,before:0,quarter:0,register:0,epoch:1});
});
test('clock | the original impulse is used only once',()=>assert.deepEqual(run(4,'toward',-6).samples.map(row=>row.input),[-6,0,0,0]));
test('clock | a clear cannot be stacked or issued before ticking',()=>{
  assert.throws(()=>clear(mount('toward')),RangeError);assert.throws(()=>clear(clear(run(1))),RangeError);
});
test('clock | exact physical sample cap is enforced',()=>{
  assert.throws(()=>tick(run(24)),RangeError);assert.throws(()=>clear(run(24)),RangeError);
});

test('cycle | prediction is absent before a real repeated signed state',()=>{
  assert.equal(characterize(run(2)).period,null);assert.equal(characterize(run(3)).period,2);
});
test('cycle | genuine natural zero confirms only after four actual quiet samples',()=>{
  assert.equal(characterize(run(4,'toward')).silent,false);assert.deepEqual(characterize(run(5,'toward')),{silent:true,period:null,cause:'Natural zero tail'});
});
test('cycle | quiet after real clear uses its own era and cause',()=>{
  const cleared=clear(run(3));assert.equal(characterize(cleared).period,null);assert.equal(characterize(time(3,cleared)).silent,false);
  assert.equal(characterize(time(4,cleared)).cause,'Cleared register');
});
test('cycle | no amplitude-driven quiet proof for the alternating source',()=>assert.deepEqual(characterize(run(12)),{silent:false,period:2,cause:null}));
test('cycle | a zero pulse truly supplies a silent initial era',()=>assert.equal(characterize(run(4,'away',0)).silent,true));

test('waveform | signed samples are time ordered in native PCM',()=>{
  const packet=wav(run(3));assert.deepEqual([val(packet,0),val(packet,frames),val(packet,frames*2)],[gain,-gain,gain]);
});
test('waveform | prefix audio is exactly the same between actual policies',()=>assert.deepEqual(wav(run(1)),wav(run(1,'toward'))));
test('waveform | exact WAV original rejects the other real same-length source',()=>{
  assert.equal(inspectAudio(run(7),wav(run(7,'toward'))),false);assert.equal(inspectAudio(run(7),wav(run(7))),true);
});
test('waveform | header declares mono PCM and exact eight kilohertz',()=>{
  const buffer=wav(run(3));const header=new DataView(buffer);assert.equal(header.getUint16(22,true),1);assert.equal(header.getUint32(24,true),rate);assert.equal(header.getUint32(40,true),frames*3*2);
});
test('waveform | zero input and real clear preserve previous block',()=>{
  const data=wav(forced());assert.deepEqual([val(data,frames*2),val(data,frames*3),val(data,frames*7)],[gain,0,0]);
});

test('receipt | equal silent samples need independent evidence for an actual clear',()=>{
  const cleared=forced(), natural=run(8,'toward');assert.match(inspectClock(cleared,clockPlate(natural)),/disagrees/);
  assert.deepEqual(pixel(clockPlate(cleared),3,2),[234,205,112,255]);
});
test('receipt | unobserved original pixel stays pending',()=>{
  const modified=clockPlate(forced());modified[4*(2*26+3)+3]=0;assert.match(inspectClock(forced(),modified),/Awaiting/);
});
test('receipt | pending clear is recorded in next physical column immediately',()=>assert.deepEqual(pixel(clockPlate(clear(run(3))),3,2),[234,205,112,255]));
test('receipt | received blank, zero and active have distinct native ink',()=>{
  const plate=clockPlate(run(3));assert.deepEqual(pixel(plate,1,0),[164,169,205,255]);assert.deepEqual(pixel(plate,1,1),[243,161,114,255]);assert.deepEqual(pixel(plate,3,1),[30,34,48,255]);
});
test('receipt | exact original clock passes independent pixel comparison',()=>assert.match(inspectClock(run(4),clockPlate(run(4))),/verified/));

test('archive | reopen after real tick three preserves the positive register',()=>{
  const state=load(save(run(3)));assert.equal(state.register,1);assert.equal(tick(state).register,-1);
});
test('archive | a pending true clear can resume directly into real silence',()=>assert.equal(tick(load(save(clear(run(3))))).register,0));
test('archive | forged sign or preclock is rejected on replay',()=>{
  const state=structuredClone(run(3));state.samples[1].register=1;assert.throws(()=>replay(state),/differs/);
});
test('archive | true source quarters and clear era are in the trace CSV',()=>{
  const trace=csv(forced());assert.match(trace,/^2,0,1,-3,-1,0$/m);assert.match(trace,/^4,0,0,0,0,1$/m);
});
test('archive | old clip contains only the trace and identical first digits',()=>assert.deepEqual(clip(run(1)),clip(run(1,'toward'))));
