'use strict';
// Read only the expected study assets, never execute any code from the selected APK.
let library=null;
const mediaURLs=new Set();
function releaseMedia(){for(const url of mediaURLs)URL.revokeObjectURL(url);mediaURLs.clear()}
async function readPack(file){
 const allowed=await (await fetch('files.json')).json();
 const tail=new DataView(await file.slice(-65557).arrayBuffer());
 let i=tail.byteLength-22;
 while(i>=0&&tail.getUint32(i,true)!==0x06054b50)i--;
 if(i<0)throw Error('Không tìm thấy cấu trúc APK.');
 const size=tail.getUint32(i+12,true),offset=tail.getUint32(i+16,true);
 if(size>5000000||offset+size>file.size)throw Error('Mục lục tệp không hợp lệ.');
 const dir=new DataView(await file.slice(offset,offset+size).arrayBuffer());
 const files=new Map(),decoder=new TextDecoder();
 for(let p=0;p<size;){
  if(dir.getUint32(p,true)!==0x02014b50)throw Error('Mục lục bị lỗi.');
  const len=dir.getUint16(p+28,true),name=decoder.decode(new Uint8Array(dir.buffer,p+46,len));
  if(name.startsWith('assets/')&&Object.hasOwn(allowed,name.slice(7))){
   const item={off:dir.getUint32(p+42,true),len:dir.getUint32(p+20,true),size:dir.getUint32(p+24,true),method:dir.getUint16(p+10,true)};
   if(item.size<=24000000&&item.len<=24000000&&[0,8].includes(item.method))files.set(name.slice(7),item)
  }
  p+=46+len+dir.getUint16(p+30,true)+dir.getUint16(p+32,true)
 }
 if(!files.has('books/1-1.pdf'))throw Error('Hãy chọn tệp HanNgu-v0.13.apk đã ghép đủ 5 phần.');
 async function bytes(path){
  const entry=files.get(path);if(!entry)throw Error('Tệp này không có trong bộ tài liệu.');
  const header=new DataView(await file.slice(entry.off,entry.off+30).arrayBuffer());
  if(header.getUint32(0,true)!==0x04034b50)throw Error('Phần dữ liệu bị hỏng.');
  const start=entry.off+30+header.getUint16(26,true)+header.getUint16(28,true);
  const compressed=file.slice(start,start+entry.len);
  let data;
  if(entry.method===8){
   const reader=compressed.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
   data=new Uint8Array(entry.size);
   let written=0;
   for(;;){
    const {value,done}=await reader.read();if(done)break;
    if(written+value.length>data.length){await reader.cancel();throw Error('Vượt kích thước dữ liệu.')}
    data.set(value,written);written+=value.length
   }
   if(written!==entry.size)throw Error('Tệp chưa đầy đủ.')
  }else data=new Uint8Array(await compressed.arrayBuffer());
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),v=>v.toString(16).padStart(2,'0')).join('');
  if(digest!==allowed[path])throw Error('Tài liệu không khớp bản 0.13.');
  return data
 }
 await bytes('books/1-1.pdf');
 return {bytes,text:async path=>decoder.decode(await bytes(path))}
}
async function chooseLibrary(input){
 const file=input.files[0];if(!file)return;
 const info=el('libInfo');info.textContent='Đang kiểm tra tài liệu…';
 try{library=await readPack(file);info.textContent='Đã mở bộ tài liệu. Bạn có thể chọn bài để học.';input.hidden=true}
 catch(e){info.textContent='Không mở được tài liệu. Dùng tệp HanNgu-v0.13.apk trên Safari hoặc Chrome phiên bản mới. '+e.message}
}
function mediaUrl(data,type){
 const url=URL.createObjectURL(new Blob([data],{type}));mediaURLs.add(url);return url
}
async function openLocalBook(path){return pdfjsLib.getDocument({data:await library.bytes(path),isEvalSupported:false}).promise}
