export const policies = Object.freeze({away:'Nearest · ties away', toward:'Toward zero'});

export function quantize(numerator,policy){
  if (!Number.isInteger(numerator) || !Object.hasOwn(policies,policy)) throw new RangeError('Expected exact quarters and a supported quantizer.');
  if (policy==='toward')return Math.trunc(numerator/4)||0;
  return Math.sign(numerator)*Math.floor((Math.abs(numerator)+2)/4)||0;
}
export const idealQuarter = (input,register) => 4*input-3*register;
