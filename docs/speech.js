'use strict';
// Mandarin recognition runs locally. Only finalized text goes to the translation step.
let mandarinModel;
async function loadMandarin(){
 if(!mandarinModel)mandarinModel=(async()=>{
  if(!window.Vosk)await new Promise((ok,fail)=>{
   const s=document.createElement('script');s.src='vendor/vosk.js';s.onload=ok;s.onerror=fail;document.head.append(s)
  });
  const model=new Vosk.Model(new URL('vendor/mandarin.tar.gz',location.href).href,-1);
  return new Promise((ok,fail)=>{
   const timer=setTimeout(()=>{model.terminate();fail(Error('model'))},150000);
   model.on('load',e=>{clearTimeout(timer);if(e.result)ok(model);else fail(Error('model'))});
   model.on('error',()=>{clearTimeout(timer);fail(Error('model'))})
  })
 })().catch(()=>{mandarinModel=null;throw Error('model')});
 return mandarinModel
}
function speechRows(words,base){
 const rows=[];
 for(const w of words||[]){
  const h=w.word.replace(/\s/g,'');if(!hasHan(h))continue;
  const prev=rows[rows.length-1],a=base+w.start,b=base+w.end;
  if(!prev||a-prev.b>.55||prev.h.length+h.length>18||b-prev.a>6)rows.push({a,b,h,v:''});
  else{prev.b=b;prev.h+=h}
 }
 return rows
}
function listenWindow(model,audio,base,signal,onRows){
 return new Promise((ok,fail)=>{
  const r=new model.KaldiRecognizer(16000);r.setWords(true);
  let offset=0,done=false;
  function close(e){if(done)return;done=true;clearTimeout(timeout);signal.removeEventListener('abort',abort);r.remove();if(e)fail(e);else ok()}
  const abort=()=>close(Error('stop')),timeout=setTimeout(()=>close(Error('slow')),120000);
  signal.addEventListener('abort',abort,{once:true});
  function next(){
   if(done)return;
   if(offset>=audio.length){offset=Infinity;r.retrieveFinalResult();return}
   r.acceptWaveformFloat(audio.subarray(offset,offset+24000),16000);offset+=24000
  }
  r.on('partialresult',next);
  r.on('result',e=>{
   if(done)return;
   onRows(speechRows(e.result.result,base));
   if(offset===Infinity)close();else next()
  });
  r.on('error',()=>close(Error('model')));next()
 })
}
async function speechPCM(key,at,signal){
 const response=await fetch('speech-pcm?key='+encodeURIComponent(key)+'&at='+at,{signal,headers:{'X-HanNgu':'1','X-HanNgu-Text':'1'},cache:'no-store'});
 if(!response.ok)throw Error('stream');
 if(response.headers.get('content-type')?.includes('application/json')){
  const data=await response.json();
  return {length:data.samples,words:data.words}
 }
 const data=await response.arrayBuffer();
 if(data.byteLength>640000||data.byteLength%2)throw Error('stream');
 return Float32Array.from(new Int16Array(data),x=>x/32768)
}
async function liveSpeech(kind,signal,clock,emit,report,stop){
 const ac=new AudioContext();
 let stream,node,source,rec;
 const cleanup=()=>{stream?.getTracks().forEach(t=>t.stop());node?.disconnect();source?.disconnect();rec?.remove();if(ac.state!=='closed')ac.close()};
 signal.addEventListener('abort',cleanup,{once:true});
 try{
  const ready=ac.resume();
  stream=await (kind==='tab'?navigator.mediaDevices.getDisplayMedia({video:true,audio:true,preferCurrentTab:true,selfBrowserSurface:'include',systemAudio:'exclude'}):navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false}}));
  if(signal.aborted){cleanup();return}
  if(!stream.getAudioTracks().length)throw Error('noaudio');
  stream.getTracks().forEach(t=>t.onended=stop);
  report('Đang nạp bộ nhận dạng tiếng Trung…');
  const model=await loadMandarin();await ready;if(signal.aborted)return;
  source=ac.createMediaStreamSource(stream);
  node=ac.createScriptProcessor(4096,1,1);
  let samples=0,base=clock(),last=base,changed=performance.now(),pending=0,version=0;
  function reset(){
   rec?.remove();rec=new model.KaldiRecognizer(16000);rec.setWords(true);samples=0;base=clock();pending=0;
   const id=++version;
   rec.on('result',e=>{if(!signal.aborted&&version===id){pending--;emit(speechRows(e.result.result,base))}});
   rec.on('partialresult',e=>{if(!signal.aborted&&version===id){pending--;const h=e.result.partial.replace(/\s/g,'');if(h)report('Đang nghe · '+h)}});
  }
  reset();report('Đang nghe · Hãy phát video. Câu sẽ hiện sau một khoảng ngắt.');
  node.onaudioprocess=e=>{
   const now=clock();
   if(signal.aborted)return;
   if(now!==last)changed=performance.now();
   else if(performance.now()-changed>360)return;
   if(Math.abs(now-last)>1||Math.abs(now-base-samples/16000)>1.8||pending>100)reset();
   last=now;
   const input=e.inputBuffer.getChannelData(0),ratio=ac.sampleRate/16000;
   const out=new Float32Array(Math.round(input.length/ratio));
   for(let j=0;j<out.length;j++)out[j]=input[Math.floor(j*ratio)]||0;
   samples+=out.length;pending++;rec.acceptWaveformFloat(out,16000)
  };
  source.connect(node);node.connect(ac.destination)
 }catch(e){cleanup();throw e}
}
