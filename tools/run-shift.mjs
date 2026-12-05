// End-to-end demonstration of a real successor shift on the Register Ring.
// Run: node tools/run-shift.mjs   (pure Node, no browser needed)
import {mkdirSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';
import {clear,mount,tick} from '../src/clock.mjs';
import {evaluateTicket} from '../src/cycle.mjs';
import {compareBoards,loadOrder,openOrder,saveOrder,signTicket,advance,wipe,diagnose} from '../src/workorder.mjs';
import {classifyAudio,inspectWave,readWave,wav,wavWithMeta} from '../src/waveform.mjs';
import {clockPlate,readShiftId,verifyClock} from '../src/receipt.mjs';

const out=join(dirname(fileURLToPath(import.meta.url)),'..','out');
mkdirSync(out,{recursive:true});
const SHIFT=435,line=[];
const log=text=>{line.push(text);console.log(text);};
const times=(n,o)=>Array.from({length:n}).reduce(x=>x.schema==='register-ring-order@1'?advance(x):tick(x),o);
const regs=o=>o.bench.samples.map(s=>s.register);

log('== old shift hands over only the first sample (+1); successor refits both real boards ==');
const divergence=compareBoards(4);
for(const r of divergence)log(`tick ${r.step}: input ${r.input}, raw 4x-3s = ${r.quarter}/4, nearest -> ${r.nearest}, toward-zero -> ${r.truncate}${r.agree?' (same)':' DIVERGE'}`);

log('\n== fault-sound ticket on the nearest (ties away) board ==');
let fault=times(3,openOrder('away',SHIFT));
const faultTicket=signTicket(fault).ticket;
log(`verdict: ${faultTicket.kind}, period ${faultTicket.period}, real response [${faultTicket.response.join(', ')}], fingerprint ${faultTicket.fingerprint}`);
writeFileSync(join(out,'fault-order.json'),saveOrder(signTicket(fault)));
const faultWav=wavWithMeta(fault.bench,{shiftId:SHIFT,firstTick:1,lastTick:3});
writeFileSync(join(out,'fault-shift.wav'),Buffer.from(faultWav));
writeFileSync(join(out,'fault-legacy.wav'),Buffer.from(wav(fault.bench)));
writeFileSync(join(out,'fault-clock.rgba'),Buffer.from(clockPlate(fault.bench,SHIFT)));

log('\n== quiet ticket, road A: natural four real zeros on the truncation board ==');
let natural=times(5,openOrder('toward',SHIFT));
const natTicket=signTicket(natural,'quiet').ticket;
log(`verdict: ${natTicket.kind}, cause ${natTicket.cause}, quiet ticks ${natTicket.quietTicks}, response [${natTicket.response.join(', ')}]`);

log('\n== quiet ticket, road B: real clear between actual tick 3 and tick 4 ==');
let cleared=wipe(times(3,openOrder('toward',SHIFT)));
cleared=times(4,cleared);
const clrTicket=signTicket(cleared,'quiet').ticket;
log(`verdict: ${clrTicket.kind}, cause ${clrTicket.cause}, clear recorded after tick ${clrTicket.clearTick}, post-clear zeros [${cleared.bench.samples.slice(3).map(s=>s.register).join(', ')}]`);
writeFileSync(join(out,'quiet-cleared-order.json'),saveOrder(signTicket(cleared,'quiet')));
writeFileSync(join(out,'quiet-cleared-clock.rgba'),Buffer.from(clockPlate(cleared.bench,SHIFT)));

log('\n== invalid tickets are refused ==');
const threeZeros=times(3,wipe(times(3,openOrder('toward',SHIFT))));
log(`only three post-clear zeros: ${signTicket(threeZeros,'quiet').ticket.kind}`);
const fakeEpoch={...threeZeros,bench:{...threeZeros.bench,epoch:1,log:threeZeros.bench.log.filter(a=>a.type!=='clear')}};
log(`quiet era with no clear in log: ${signTicket(fakeEpoch,'quiet').ticket.kind}`);
log(`nearest board claiming silence: ${signTicket(times(6,openOrder('away',SHIFT)),'quiet').ticket.kind}`);

log('\n== signed order reopens at clock 3; emitted sound is frozen, continuation is real ==');
const reopened=loadOrder(saveOrder(signTicket(fault)));
const continued=times(2,reopened);
log(`reopened ticks ${reopened.bench.samples.length}, continued response [${regs(continued).join(', ')}]`);

log('\n== receiver-side independent checks ==');
const parsed=readWave(faultWav);
log(`WAV parse: ${parsed.ticks} ticks, PCM [${parsed.samples.join(', ')}], RIFF meta ${JSON.stringify(parsed.meta)}, audio-only class ${classifyAudio(parsed).kind}`);
log(`legacy 44-byte WAV inspectWave: ${inspectWave(fault.bench,wav(fault.bench)).status}`);
log(`shift WAV inspectWave with shift id: ${inspectWave(fault.bench,faultWav,SHIFT).status}`);
const flipped=Buffer.from(wav(fault.bench));{const v=new DataView(flipped.buffer,flipped.byteOffset,flipped.byteLength);for(let i=44;i<flipped.length;i+=2)v.setInt16(i,-v.getInt16(i,true),true);}
const flipResult=inspectWave(fault.bench,flipped.buffer,SHIFT);
log(`sign-flipped WAV: ${flipResult.status} (${flipResult.reason})`);
const otherBoard=times(7,openOrder('toward',SHIFT));
log(`other real assembly same length: ${inspectWave(fault.bench,wav(otherBoard.bench)).status}`);
const otherShift=wavWithMeta(fault.bench,{shiftId:SHIFT+1,firstTick:1,lastTick:3});
const shiftResult=inspectWave(fault.bench,otherShift,SHIFT);
log(`WAV carrying another shift id: ${shiftResult.status} (${shiftResult.reason})`);
const clockOk=verifyClock(cleared.bench,clockPlate(cleared.bench,SHIFT),SHIFT);
log(`cleared quiet clock with shift id: ${clockOk.status}, clearTick ${clockOk.clearTick}`);
const noClearPlate=clockPlate(times(8,openOrder('toward',SHIFT)).bench);
log(`silent plate without the real clear: ${verifyClock(cleared.bench,noClearPlate).status}`);
const transparent=clockPlate(fault.bench,0);transparent[(3*26+22)*4+3]=0;
log(`transparent shift-id pixel read as: ${readShiftId(transparent)} (must be null), verify: ${verifyClock(fault.bench,transparent,0).status}`);
log(`clock with another shift id: ${verifyClock(fault.bench,clockPlate(fault.bench,SHIFT+1),SHIFT).status}`);
log(`quick diagnosis on fault order: ${JSON.stringify(diagnose(signTicket(fault)))}`);
log(`same order reopened twice is identical: ${JSON.stringify(loadOrder(saveOrder(signTicket(fault))).ticket)===JSON.stringify(loadOrder(saveOrder(signTicket(fault))).ticket)?'yes':'no'}`);
writeFileSync(join(out,'shift-report.txt'),line.join('\n')+'\n');
log(`\nartifacts written to ${out}`);
