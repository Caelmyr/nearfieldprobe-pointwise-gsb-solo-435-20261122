// Minimal non-interlaced 8-bit PNG codec for the native 26x4 clock plate.
// Node-only (uses node:zlib); the browser bench encodes its plate via canvas.
import {deflateSync,inflateSync} from 'node:zlib';

const CRC_TABLE=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0;}return t;})();
function crc32(buf){let c=0xffffffff;for(let i=0;i<buf.length;i++)c=CRC_TABLE[(c^buf[i])&0xff]^(c>>>8);return (c^0xffffffff)>>>0;}
function chunk(type,data){
  const typeBytes=Buffer.from(type,'ascii');
  const out=Buffer.alloc(12+data.length);
  out.writeUInt32BE(data.length,0);typeBytes.copy(out,4);data.copy(out,8);
  out.writeUInt32BE(crc32(Buffer.concat([typeBytes,data])),8+data.length);
  return out;
}
export function encodePng(width,height,rgba){
  const stride=width*4;
  const raw=Buffer.alloc((stride+1)*height);
  const pixels=rgba instanceof Uint8Array?Buffer.from(rgba):Buffer.from(rgba);
  for(let y=0;y<height;y++){raw[y*(stride+1)]=0;pixels.copy(raw,y*(stride+1)+1,y*stride,(y+1)*stride);}
  const ihdr=Buffer.alloc(13);
  ihdr.writeUInt32BE(width,0);ihdr.writeUInt32BE(height,4);
  ihdr[8]=8;ihdr[9]=6;ihdr[10]=0;ihdr[11]=0;ihdr[12]=0;
  return Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),
    chunk('IHDR',ihdr),chunk('IDAT',deflateSync(raw,{level:9})),chunk('IEND',Buffer.alloc(0))]);
}
function paeth(a,b,c){const p=a+b-c;const pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;}
export function decodePng(input){
  const buf=Buffer.isBuffer(input)?input:Buffer.from(input);
  if(buf.toString('ascii',1,4)!=='PNG')throw new RangeError('Not a PNG file.');
  let offset=8,width=0,height=0,bitDepth=0,colorType=0;const idat=[];
  while(offset+8<=buf.length){
    const len=buf.readUInt32BE(offset);const type=buf.toString('ascii',offset+4,offset+8);
    const body=offset+8;
    if(type==='IHDR'){width=buf.readUInt32BE(body);height=buf.readUInt32BE(body+4);bitDepth=buf[body+8];colorType=buf[body+9];}
    else if(type==='IDAT')idat.push(buf.subarray(body,body+len));
    offset=body+len+4;
  }
  if(bitDepth!==8||(colorType!==6&&colorType!==2))throw new RangeError('Only 8-bit RGB/RGBA clock PNGs are supported.');
  const channels=colorType===6?4:3;
  const raw=inflateSync(Buffer.concat(idat));
  const stride=width*channels;const out=Buffer.alloc(stride*height);
  let pos=0;
  for(let y=0;y<height;y++){
    const filter=raw[pos++];const rowStart=y*stride;
    for(let x=0;x<stride;x++){
      const cur=raw[pos++];const left=x>=channels?out[rowStart+x-channels]:0;
      const up=y>0?out[rowStart-stride+x]:0;const upLeft=y>0&&x>=channels?out[rowStart-stride+x-channels]:0;
      let val;
      switch(filter){case 0:val=cur;break;case 1:val=cur+left;break;case 2:val=cur+up;break;case 3:val=cur+((left+up)>>1);break;case 4:val=cur+paeth(left,up,upLeft);break;default:throw new RangeError(`Unsupported PNG filter ${filter}`);}
      out[rowStart+x]=val&255;
    }
  }
  const rgba=Buffer.alloc(width*height*4);
  if(channels===4)out.copy(rgba);
  else for(let p=0,q=0;p<out.length;p+=3,q+=4){rgba[q]=out[p];rgba[q+1]=out[p+1];rgba[q+2]=out[p+2];rgba[q+3]=255;}
  return {width,height,rgba:new Uint8Array(rgba)};
}
