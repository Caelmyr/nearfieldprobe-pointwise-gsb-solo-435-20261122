import assert from 'node:assert/strict';
import test from 'node:test';
import {clear,mount,tick} from '../src/clock.mjs';
import {evaluateTicket} from '../src/cycle.mjs';
import {compareBoards,diagnose,loadOrder,openOrder,saveOrder,signTicket,advance,wipe} from '../src/workorder.mjs';
import {classifyAudio,gain,inspectAudio,inspectWave,metaChunkId,rate,readWave,wav,wavWithMeta} from '../src/waveform.mjs';
import {clockPlate,readShiftId,verifyClock,width,height} from '../src/receipt.mjs';

const times=(n,s)=>Array.from({length:n},(_,i)=>i).reduce(x=>x.schema==='register-ring-order@1'?advance(x):tick(x),s);
const order=(policy='away',id=435)=>openOrder(policy,id);
const run=(n,policy='away',id=435)=>times(n,openOrder(policy,id));
const flipWav=(state)=>{const bytes=new Uint8Array(wav(state));const view=new DataView(bytes.buffer);for(let i=44;i<bytes.length;i+=2)view.setInt16(i,-view.getInt16(i,true),true);return bytes.buffer;};
const pixel=(data,x,y)=>data.slice((y*width+x)*4,(y*width+x)*4+4);

test('physics | both real assemblies agree on the inherited first sample',()=>{
  const rows=compareBoards(3);
  assert.deepEqual(rows[0],{step:1,input:1,quarter:4,nearest:1,truncate:1,agree:true});
});
test('physics | exact 4x-3s quarter stays unrounded until the integer register updates',()=>{
  const s=times(2,mount('away'));
  assert.equal(s.samples[1].quarter,-3);assert.equal(s.register,-1);
  assert.throws(()=>times(1,mount('nope')),RangeError);
});
test('physics | ties away from zero is signed, truncation drops the fraction',()=>{
  const halfAway=times(1,mount('away',2));
  assert.equal(halfAway.samples[0].quarter,8);
  const next=times(1,halfAway);
  assert.equal(next.samples[1].quarter,-6);assert.equal(next.register,-2);
  const halfToward=times(1,times(1,mount('toward',2)));
  assert.equal(halfToward.register,-1);
});
test('physics | zero input drives the two real fittings apart on the second clock',()=>{
  const rows=compareBoards(3);
  assert.deepEqual(rows.slice(1).map(r=>[r.nearest,r.truncate,r.agree]),[[-1,0,false],[1,0,false]]);
});
test('physics | nearest real response is +1 -1 +1 and period 2 needs the third real clock',()=>{
  assert.equal(evaluateTicket(run(2).bench).kind,'pending');
  const three=run(3);assert.deepEqual(three.bench.samples.map(s=>s.register),[1,-1,1]);
  const ticket=signTicket(three).ticket;
  assert.equal(ticket.kind,'fault');assert.equal(ticket.period,2);assert.equal(ticket.signed,true);
});
test('physics | truncation real response is +1 0 0 and never self-rings afterward',()=>{
  const five=run(5,'toward');
  assert.deepEqual(five.bench.samples.map(s=>s.register),[1,0,0,0,0]);
  assert.equal(signTicket(run(2,'toward')).ticket.kind,'pending');
});
test('physics | divergence is sampled through real orders, not predicted from a use choice',()=>{
  assert.equal(evaluateTicket(order('away').bench).kind,'pending');
  const onlyFirst=run(1);assert.equal(signTicket(onlyFirst).ticket.signed,false);
  assert.deepEqual(onlyFirst.bench.samples.map(s=>s.register),run(1,'toward').bench.samples.map(s=>s.register));
});

test('quiet | natural four real zeros certifies the truncation board',()=>{
  const ticket=signTicket(run(5,'toward')).ticket;
  assert.equal(ticket.kind,'quiet');assert.equal(ticket.cause,'natural');assert.equal(ticket.quietTicks,4);
});
test('quiet | a real clear between tick 3 and 4 feeds four post-clear zeros',()=>{
  let o=run(3);o=wipe(o);o=times(4,o);
  const ticket=signTicket(o).ticket;
  assert.equal(ticket.kind,'quiet');assert.equal(ticket.cause,'clear');assert.equal(ticket.clearTick,3);
  assert.deepEqual(o.bench.samples.slice(3).map(s=>s.register),[0,0,0,0]);
});
test('quiet | clear actually changes feedback: the next tick uses the zeroed register',()=>{
  const before=run(3);const cleared=wipe(before);
  assert.equal(cleared.bench.register,0);assert.equal(cleared.bench.samples.length,3);
  assert.equal(tick(cleared.bench).samples[3].before,0);
});
test('quiet | only three post-clear zeros cannot deliver the quiet ticket',()=>{
  let o=run(3);o=wipe(o);o=times(3,o);
  const ticket=signTicket(o).ticket;
  assert.equal(ticket.kind,'pending');assert.match(ticket.reason,/four real zeros/);
});
test('quiet | quiet samples with no clear action are rejected rather than labelled cleared',()=>{
  const o=times(4,openOrder('away',7));
  const forged={...o,bench:{...o.bench,epoch:1}};
  assert.equal(signTicket(forged).ticket.kind,'rejected');
});
test('quiet | nearest board filed silent without a clear clock is rejected',()=>{
  assert.equal(signTicket(run(6,'away'),'quiet').ticket.kind,'rejected');
});
test('quiet | insufficient source records stay pending, never signed',()=>{
  assert.equal(signTicket(run(2,'toward')).ticket.signed,false);
  assert.equal(signTicket(run(0,'toward')).ticket.kind,'pending');
});
test('quiet | a genuinely quiet truncation board cannot be filed as a fault ticket',()=>{
  const verdict=evaluateTicket(run(5,'toward').bench,{claim:'fault'});
  assert.equal(verdict.kind,'quiet');assert.equal(verdict.cause,'natural');
  assert.equal(signTicket(run(5,'toward'),'fault').ticket.kind,'quiet');
});

test('order | signed fault order saves, reopens at clock 3 and continues on either road',()=>{
  const saved=saveOrder(signTicket(run(3)));
  const reopened=loadOrder(saved);
  assert.equal(reopened.bench.samples.length,3);assert.equal(reopened.bench.register,1);
  assert.equal(reopened.ticket.kind,'fault');
  const continued=times(2,reopened);
  assert.deepEqual(continued.bench.samples.map(s=>s.register),[1,-1,1,-1,1]);
  const cleared=times(1,wipe(reopened));
  assert.equal(cleared.bench.samples[3].register,0);
});
test('order | reopened samples are appended; already emitted sound is not recreated',()=>{
  const reopened=loadOrder(saveOrder(signTicket(run(3))));
  assert.equal(reopened.bench.samples[0].step,1);
  assert.equal(advance(reopened).bench.samples.length,4);
});
test('order | tampering with the signed register breaks the fingerprint',()=>{
  const record=JSON.parse(saveOrder(signTicket(run(3))));
  record.state.register=0;
  assert.throws(()=>loadOrder(JSON.stringify(record)),/differs|altered/);
});
test('order | a replay-consistent but mislabelled fingerprint is still refused',()=>{
  const record=JSON.parse(saveOrder(signTicket(run(3))));
  record.ticket.fingerprint=(record.ticket.fingerprint+1)>>>0;
  assert.throws(()=>loadOrder(JSON.stringify(record)),/altered/);
});
test('order | a ticket from another shift id is rejected on reopen',()=>{
  const record=JSON.parse(saveOrder(signTicket(run(3,'away',11))));
  record.shiftId=12;
  assert.throws(()=>loadOrder(JSON.stringify(record)),/identifier/);
});
test('order | quick diagnosis keeps the genuine fault sound and explains each quiet cause',()=>{
  const d1=diagnose(signTicket(run(3)));
  assert.deepEqual(d1,{kind:'fault',period:2,response:[1,-1,1],shiftId:435});
  let quiet=run(5,'toward');assert.equal(diagnose(signTicket(quiet)).kind,'quiet');
  let cleared=times(4,wipe(run(3)));
  assert.deepEqual(diagnose(signTicket(cleared)),{kind:'quiet',cause:'clear',clearTick:3,shiftId:435});
});

test('wav | legacy export stays at 44 bytes with no custom RIFF chunk',()=>{
  const buffer=wav(run(3).bench);
  assert.equal(buffer.byteLength,44+3*80*2);
  assert.equal(new TextDecoder().decode(new Uint8Array(buffer,36,4)),'data');
  const parsed=readWave(buffer);assert.equal(parsed.meta,null);assert.equal(parsed.ticks,3);
});
test('wav | shift export adds the custom chunk while PCM samples stay identical',()=>{
  const state=run(3).bench;
  const legacy=wav(state),shift=wavWithMeta(state,{shiftId:435,firstTick:1,lastTick:3});
  assert.equal(shift.byteLength,legacy.byteLength+24);
  assert.equal(new TextDecoder().decode(new Uint8Array(shift,36,4)),metaChunkId);
  const parsed=readWave(shift);
  assert.deepEqual(parsed.meta,{shiftId:435,firstTick:1,lastTick:3});
  assert.deepEqual(parsed.samples,[1,-1,1]);
});
test('wav | header declares mono 8 kHz PCM16 with 80 frames per real tick',()=>{
  const parsed=readWave(wav(run(2).bench));
  assert.equal(rate,8000);assert.deepEqual(parsed.samples,[1,-1]);
  const raw=new DataView(wav(run(1).bench));
  assert.equal(raw.getUint16(22,true),1);assert.equal(raw.getUint32(24,true),8000);
});
test('wav | receiver reads signed PCM in time order and classifies the ticket',()=>{
  assert.equal(classifyAudio(readWave(wav(run(3).bench))).kind,'fault');
  assert.equal(classifyAudio(readWave(wav(run(5,'toward').bench))).kind,'quiet');
  assert.equal(classifyAudio(readWave(wav(run(2).bench))).kind,'pending');
});
test('wav | time-reversed signs are an actual rejected counterexample',()=>{
  const state=run(3).bench;
  const result=inspectWave(state,flipWav(state),435);
  assert.equal(result.status,'rejected');assert.match(result.reason,/sign-flipped/);
});
test('wav | the other real assembly at the same length is rejected',()=>{
  assert.equal(inspectWave(run(7).bench,wav(run(7,'toward').bench)).status,'rejected');
  assert.equal(inspectWave(run(7).bench,wav(run(7).bench)).status,'verified');
});
test('wav | legacy and shift WAV both verify; missing shift chunk is rejected',()=>{
  const state=run(4).bench;
  assert.equal(inspectWave(state,wav(state)).status,'verified');
  assert.equal(inspectWave(state,wavWithMeta(state,{shiftId:9,firstTick:1,lastTick:4}),9).status,'verified');
  assert.equal(inspectWave(state,wav(state),9).status,'rejected');
});
test('wav | another shift id inside the RIFF chunk is rejected',()=>{
  const state=run(3).bench;
  const result=inspectWave(state,wavWithMeta(state,{shiftId:8,firstTick:1,lastTick:3}),435);
  assert.equal(result.status,'rejected');assert.match(result.reason,/another shift/);
});
test('wav | truncated PCM record and non-2048 levels are refused',()=>{
  const good=new Uint8Array(wav(run(3).bench));
  assert.equal(inspectWave(run(3).bench,good.slice(0,good.length-100).buffer).status,'rejected');
  const tampered=new Uint8Array(good);new DataView(tampered.buffer).setInt16(44,gain+1,true);
  assert.throws(()=>readWave(tampered.buffer),/2048/);
});
test('wav | exact legacy bytes remain byte comparable',()=>{
  const state=run(3).bench;
  assert.equal(inspectAudio(state,wav(state)),true);
  assert.equal(inspectAudio(state,wavWithMeta(state,{shiftId:1,firstTick:1,lastTick:3})),false);
});

test('clock | row 0 input, row 1 signed output and row 2 clear column stay native',()=>{
  let o=run(3);o=wipe(o);o=times(2,o);
  const plate=clockPlate(o.bench,435);
  assert.deepEqual(pixel(plate,0,0),[127,207,178,255]);
  assert.deepEqual(pixel(plate,1,1),[243,161,114,255]);
  assert.deepEqual(pixel(plate,3,2),[234,205,112,255]);
});
test('clock | last row last four columns encode the same four-byte shift id',()=>{
  const plate=clockPlate(run(2).bench,0x01020304);
  assert.deepEqual([...pixel(plate,22,3).slice(0,3)],[1,1,1]);
  assert.deepEqual([2,3,4].map((v,i)=>plate[((3*width+23+i)*4)]),[2,3,4]);
  assert.equal(readShiftId(plate),0x01020304);
});
test('clock | transparent id pixels are pending, never read as zero',()=>{
  const state=run(2).bench;
  const plate=clockPlate(state,0);
  plate[(3*width+22)*4+3]=0;
  assert.equal(readShiftId(plate),null);
  assert.equal(verifyClock(state,plate,0).status,'pending');
});
test('clock | a mismatched shift id is an actual rejected counterexample',()=>{
  const state=run(2).bench;
  assert.equal(verifyClock(state,clockPlate(state,5),6).status,'rejected');
});
test('clock | silent plate missing the real clear is rejected',()=>{
  let cleared=times(4,wipe(run(3)));
  const natural=run(8,'toward').bench;
  assert.equal(verifyClock(cleared.bench,clockPlate(natural)).status,'rejected');
});
test('clock | genuine quiet plate from the truncation board verifies with its cause',()=>{
  const state=run(5,'toward').bench;
  const result=verifyClock(state,clockPlate(state));
  assert.deepEqual(result,{status:'verified',clearTick:null});
  assert.equal(verifyClock(state,clockPlate(state,435),435).status,'verified');
});
test('clock | unobserved evidence pixels keep the frame pending',()=>{
  const state=run(3).bench;const plate=clockPlate(state);
  plate[(1*width+1)*4+3]=0;
  assert.match(verifyClock(state,plate).reason,/Awaiting/);
});
test('clock | non-native frame size is refused',()=>{
  assert.throws(()=>verifyClock(run(1).bench,new Uint8Array(10)),RangeError);
});

test('end-to-end | both real fittings share first WAV, first PNG and first sample sheet',()=>{
  const a=run(1).bench,t=run(1,'toward').bench;
  assert.deepEqual(wav(a),wav(t));
  assert.deepEqual(clockPlate(a),clockPlate(t));
  assert.deepEqual(a.samples,t.samples);
});
test('end-to-end | same config, other shift, never cross-verifies',()=>{
  const a=run(4,'away',1),b=run(4,'away',2);
  assert.equal(inspectWave(a.bench,wavWithMeta(b.bench,{shiftId:2,firstTick:1,lastTick:4}),1).status,'rejected');
  assert.equal(verifyClock(a.bench,clockPlate(b.bench,2),1).status,'rejected');
});
test('end-to-end | the same order can be reopened and checked again identically',()=>{
  const text=saveOrder(signTicket(run(3)));
  const first=loadOrder(text),second=loadOrder(text);
  assert.deepEqual(first.bench.samples,second.bench.samples);
  assert.equal(first.ticket.fingerprint,second.ticket.fingerprint);
});
