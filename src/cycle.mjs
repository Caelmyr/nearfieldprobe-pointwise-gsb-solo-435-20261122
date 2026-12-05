export function characterize(state){
  const past=state.samples.filter(sample=>sample.epoch===state.epoch);
  const quiet=past.slice(-4);
  const silent=quiet.length===4&&quiet.every(sample=>sample.input===0&&sample.register===0);
  const distinct=new Map();
  let period=null;
  for(const sample of past){
    if(sample.register!==0 && distinct.has(sample.register)) {period=sample.step-distinct.get(sample.register);break;}
    distinct.set(sample.register,sample.step);
  }
  return {silent,period,cause:silent?(state.epoch?'Cleared register':'Natural zero tail'):null};
}

// Shift-ticket verdict. Only actual samples and real clears carried in the
// bench can certify a ticket; the declared use (claim) never replaces sampling.
// kind: 'fault' | 'quiet' | 'pending' | 'rejected'
export function evaluateTicket(bench,{claim=null}={}){
  const past=bench.samples.filter(sample=>sample.epoch===bench.epoch);
  const base={ticks:bench.samples.length,eraTicks:past.length,epoch:bench.epoch};
  const hasClear=bench.log.some(action=>action.type==='clear');
  if(bench.epoch>0&&!hasClear)return {...base,kind:'rejected',reason:'Era advanced without a real clear action in the log.'};
  if(bench.samples.length===0)return {...base,kind:'pending',reason:'No actual samples yet; fit the board and run the real clock.'};

  // A period is real only once the same signed state returns on a later clock.
  const seen=new Map();let period=null;
  for(const sample of past){
    if(sample.register!==0&&seen.has(sample.register)&&sample.step>=3)period=sample.step-seen.get(sample.register);
    seen.set(sample.register,sample.step);
  }
  const lastFour=past.slice(-4);
  const fourQuiet=lastFour.length===4&&lastFour.every(sample=>sample.input===0&&sample.register===0);
  const zeros=past.filter(sample=>sample.input===0&&sample.register===0).length;
  const response=past.map(sample=>sample.register);

  if(period===2){
    if(claim==='quiet')return {...base,kind:'rejected',reason:'A ringing period-2 register cannot be filed as a quiet ticket.'};
    return {...base,kind:'fault',period,response};
  }
  if(fourQuiet){
    if(bench.epoch===0){
      if(bench.policy==='away')return {...base,kind:'rejected',reason:'Nearest board cannot show a natural zero tail; the signed register keeps ringing.'};
      return {...base,kind:'quiet',cause:'natural',quietTicks:zeros,response};
    }
    const clearTick=clearColumnOf(bench);
    if(clearTick===null)return {...base,kind:'rejected',reason:'Quiet era without a recorded clear action.'};
    return {...base,kind:'quiet',cause:'clear',clearTick,quietTicks:zeros,response};
  }
  if(claim==='quiet'){
    if(bench.policy==='away'&&bench.epoch===0)return {...base,kind:'rejected',reason:'Nearest board filed as silence without a clear clock; the signed register keeps ringing.'};
    return {...base,kind:'pending',reason:`Quiet ticket needs four consecutive real zeros (${zeros} so far).`};
  }
  if(bench.epoch>0)return {...base,kind:'pending',reason:`Clear is recorded at tick ${clearColumnOf(bench)}; sample at least four real zeros after it (${zeros} so far).`};
  return {...base,kind:'pending',reason:bench.policy==='away'
    ?'Nearest board needs the third real clock for the signed period-2 return.'
    :`Natural quiet needs four consecutive real zeros (${zeros} so far).`};
}

// Column on the clock frame (the tick after which the register was cleared).
export function clearColumnOf(bench){
  let ticks=0,column=null;
  for(const action of bench.log){
    if(action.type==='tick'){ticks++;continue;}
    if(action.type==='clear')column=ticks;
  }
  return column;
}
