import {save as saveTrace, replay} from './archive.mjs';
import {clear as benchClear, mount, tick as benchTick} from './clock.mjs';
import {evaluateTicket} from './cycle.mjs';

const SCHEMA='register-ring-order@1';

// FNV-1a 32-bit fingerprint over the exact saved bench bytes, so a reopened
// order can prove its signed register file has not been altered.
export function fingerprint(text){
  let hash=0x811c9dc5;
  for(let i=0;i<text.length;i++){hash^=text.charCodeAt(i);hash=Math.imul(hash,0x01000193)>>>0;}
  return hash>>>0;
}

// The successor only receives the old shift's first sample. The board still has
// to be actually fitted and every later tick actually sampled here.
export function openOrder(policy,shiftId,{impulse=1}={}){
  if(!Number.isInteger(shiftId)||shiftId<0||shiftId>0xffffffff)throw new RangeError('Set a four-byte shift identifier from 0 to 4294967295.');
  return {schema:SCHEMA,shiftId,bench:mount(policy,impulse),ticket:null};
}

export function advance(order){
  return {...order,bench:benchTick(order.bench),ticket:null};
}
export function wipe(order){
  return {...order,bench:benchClear(order.bench),ticket:null};
}

// Sign only when the real clock has actually produced certifiable evidence.
// The declared ticket use never replaces sampling: an unsupported claim is
// rejected with the real evidence rather than relabelled.
export function signTicket(order,claim=null){
  const verdict=evaluateTicket(order.bench,{claim});
  if(verdict.kind!=='fault'&&verdict.kind!=='quiet'){
    return {...order,ticket:{...verdict,signed:false,shiftId:order.shiftId}};
  }
  const trace=JSON.parse(saveTrace(order.bench));
  const signed={...verdict,signed:true,shiftId:order.shiftId,
    span:[1,order.bench.samples.length],
    fingerprint:fingerprint(saveTrace(order.bench)),
    trace};
  return {...order,ticket:signed};
}

// Quick diagnosis; a fault ticket preserves the genuine ringing samples.
export function diagnose(order){
  const verdict=order.ticket??evaluateTicket(order.bench);
  if(verdict.kind==='fault')return {kind:'fault',period:verdict.period,response:verdict.response,shiftId:order.shiftId};
  if(verdict.kind==='quiet')return {kind:'quiet',cause:verdict.cause,clearTick:verdict.clearTick??null,shiftId:order.shiftId};
  return {kind:verdict.kind,reason:verdict.reason,shiftId:order.shiftId};
}

// Run both real assemblies against the same actual clock; the divergence at
// input zero appears only through real register updates.
export function compareBoards(ticks,{impulse=1}={}){
  let away=mount('away',impulse),toward=mount('toward',impulse);
  const rows=[];
  for(let step=1;step<=ticks;step++){
    away=benchTick(away);toward=benchTick(toward);
    rows.push({step,input:away.samples[step-1].input,
      quarter:away.samples[step-1].quarter,
      nearest:away.register,truncate:toward.register,
      agree:away.register===toward.register});
  }
  return rows;
}

export function saveOrder(order){
  const record={schema:SCHEMA,shiftId:order.shiftId,state:JSON.parse(saveTrace(order.bench)).state,ticket:order.ticket};
  if(record.ticket?.signed){
    const bench=replay(record.state);
    const want=fingerprint(saveTrace(bench));
    if(want!==record.ticket.fingerprint)throw new RangeError('Signed trace fingerprint does not match the register file.');
  }
  return JSON.stringify(record,null,2)+'\n';
}

// Reopen to the original signed register (e.g. clock 3); already emitted sound
// is never recreated — continuation appends further real ticks only.
export function loadOrder(text){
  const record=JSON.parse(text);
  if(record?.schema!==SCHEMA)throw new RangeError('Open a Register Ring shift order.');
  const bench=replay(record.state);
  let ticket=record.ticket??null;
  if(ticket?.signed){
    if(fingerprint(saveTrace(bench))!==ticket.fingerprint)throw new RangeError('Signed register evidence has been altered.');
    if(ticket.shiftId!==record.shiftId)throw new RangeError('Ticket shift identifier does not belong to this order.');
  }
  return {schema:SCHEMA,shiftId:record.shiftId,bench,ticket};
}
