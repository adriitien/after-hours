// Hand-drawn 16px lantern. Use integer nearest-neighbour samples for the
// native icon, taskbar, tray and web favicon. ICO stores bottom-up BGRA DIBs.
const fs=require("node:fs");
const path=require("node:path");
const art=[
  "...##########...",
  ".##aaaaaaaaaa##.",
  ".#aaaattttaaaa#.",
  "#aaaataaaataaaa#",
  "#aaattttttttaaa#",
  "#aaatbbbbbbtaaa#",
  "#aattttttttttaa#",
  "#aaabtggggtbaaa#",
  "#aaabtgyygtbaaa#",
  "#aaabtywwytbaaa#",
  "#aaabtywwytbaaa#",
  "#aaabtgyygtbaaa#",
  "#aaattttttttaaa#",
  ".#atbbbbbbbbta#.",
  ".##aaaaaaaaaa##.",
  "...##########..."
];
const palette={"#":"0c1119",a:"1c2937",t:"bd7444",b:"673d30",g:"ef912f",y:"ffcc57",w:"fff4bf"};
const sizes=[16,20,24,32,40,48,64,128,256];
const header=Buffer.alloc(6+16*sizes.length);
header.writeUInt16LE(1,2);
header.writeUInt16LE(sizes.length,4);
let offset=header.length;
const frames=sizes.map((size,index)=>{
  const stride=Math.ceil(size/32)*4;
  const mask=40+size*size*4;
  const dib=Buffer.alloc(mask+stride*size);
  dib.writeUInt32LE(40,0);
  dib.writeUInt32LE(size,4);
  dib.writeUInt32LE(size*2,8);
  dib.writeUInt16LE(1,12);
  dib.writeUInt16LE(32,14);
  dib.writeUInt32LE(size*size*4,20);
  const sample=n=>Math.floor((n+.5)*16/size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const color=palette[art[sample(size-y-1)][sample(x)]];
    if(color)dib.writeUInt32LE(parseInt("ff"+color,16),40+4*(y*size+x));
    else dib[mask+stride*y+(x>>3)]|=128>>(x%8);
  }
  const i=6+16*index;
  header[i]=header[i+1]=size%256;
  header.writeUInt16LE(1,i+4);
  header.writeUInt16LE(32,i+6);
  header.writeUInt32LE(dib.length,i+8);
  header.writeUInt32LE(offset,i+12);
  offset+=dib.length;
  return dib;
});
fs.writeFileSync(path.join(__dirname,"../public/favicon.ico"),Buffer.concat([header,...frames]));
