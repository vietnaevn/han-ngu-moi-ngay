'use strict';
const hasHan=s=>/[一-鿿]/.test(s);
const cleanCue=s=>String(s||'').replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').trim();
function parseSubs(raw){
 const stamp=s=>s.replace(',','.').split(':').reduce((a,v)=>a*60+Number(v),0);
 let rows=[];
 if(/^\s*[\[{]/.test(raw)){
  const data=JSON.parse(raw);
  rows=data.events?data.events.map(x=>[x.tStartMs/1000,(x.tStartMs+x.dDurationMs)/1000,(x.segs||[]).map(y=>y.utf8).join('')]):
   (data.body||data).map(x=>[+x.from,+x.to,x.content,x.vi]);
 }else if(/^\s*</.test(raw)){
  const xml=new DOMParser().parseFromString(raw,'text/xml');
  rows=[...xml.querySelectorAll('text,p[t]')].map(x=>{
   const a=x.hasAttribute('t')?+x.getAttribute('t')/1000:+x.getAttribute('start');
   return [a,a+(+x.getAttribute('dur')||+x.getAttribute('d')/1000),x.textContent]
  })
 }else{
  for(const block of raw.replace(/\r/g,'').split(/\n\s*\n/)){
   const m=block.match(/([\d:.,]+)\s*-->\s*([\d:.,]+)[^\n]*\n([\s\S]+)/);
   if(!m)continue;
   const lines=m[3].split('\n').map(cleanCue);
   rows.push([stamp(m[1]),stamp(m[2]),lines.filter(hasHan).join(''),lines.filter(x=>!hasHan(x)).join(' ')])
  }
 }
 rows=rows.filter(x=>Number.isFinite(x[0])&&x[0]>=0&&hasHan(x[2])).sort((a,b)=>a[0]-b[0]);
 return rows.map(([a,b,h,v],i)=>({a,b:b>a?b:rows[i+1]?.[0]||a+4,h:cleanCue(h),v:cleanCue(v)}))
}
async function relay(url,signal){
 if(location.hostname.endsWith('.github.io'))throw Error('static');
 const r=await fetch('captions-api?url='+encodeURIComponent(url),{signal});
 if(!r.ok)throw Error('relay');
 return r.text()
}
async function sourceOf(s,signal){
 s=s.replace(/\\&/g,'&').replace(/&amp;/gi,'&');
 let u=new URL(s.match(/https?:\/\/[^\s]+/)?.[0]||'https://'+s.trim());
 if(u.hostname==='b23.tv')u=new URL(await relay('https://b23.tv/'+u.pathname.split('/')[1],signal));
 if(u.hostname==='v.douyin.com'){
  const code=u.pathname.match(/^\/([A-Za-z0-9_-]{3,64})\/?$/)?.[1];
  if(!code)throw Error('link');
  u=new URL(await relay('https://v.douyin.com/'+code+'/',signal))
 }
 if(/^(?:(?:www|m|open|live)\.)?(?:iesdouyin|douyin)\.com$/.test(u.hostname)){
  const id=u.pathname.match(/\/(?:video|note)\/(\d{15,22})(?!\d)/)?.[1]||u.searchParams.get('modal_id')||u.searchParams.get('vid');
  if(/^\d{15,22}$/.test(id))return {id,dy:true,key:'dy-'+id};
 }
 const host=u.hostname.replace(/^(www|m|music)\./,'');
 if(['youtu.be','youtube.com','youtube-nocookie.com'].includes(host)){
  const id=(u.searchParams.get('v')||u.pathname.split('/').filter(Boolean).pop()||'').replace(/[)\]，。]+$/u,'');
  if(/^[\w-]{11}$/.test(id))return {id,yt:true,key:'yt-'+id}
 }
 if(host==='bilibili.com'){
  const id=u.pathname.match(/\/(BV[0-9A-Za-z]{10}|av\d+)(?:\/|$)/)?.[1];
  const p=Math.max(1,parseInt(u.searchParams.get('p'))||1);
  if(id)return {id,p,key:id+'-'+p,param:id.startsWith('av')?'aid='+id.slice(2):'bvid='+id}
 }
 throw Error('link')
}
async function hostedTranscript(video, signal){
 const endpoint = document.querySelector('meta[name="transcript-service"]')?.content;
 if(!endpoint)return [];
 const url = new URL(endpoint);
 url.searchParams.set('v', video);
 for(let attempt=0;attempt<120;attempt++){
  signal.throwIfAborted();
  const response=await fetch(url,{signal,credentials:'omit'});
  if(!response.ok)return [];
  const data=await response.json();
  if(response.status!==202)return parseSubs(JSON.stringify(data));
  if(!data.job)return [];
  url.searchParams.set('job',data.job);
  await new Promise(resolve=>setTimeout(resolve,2500));
 }
 return []
}
async function loadSubs(src,signal){
 if(src.dy)return [];
 if(src.yt){
  try{
   const saved = await fetch('captions/'+encodeURIComponent(src.id)+'.json',{signal});
   if(saved.ok){
    const rows=parseSubs(await saved.text());
    if(rows.length)return rows;
   }
  }catch{if(signal.aborted)return []}
  const tracks=await platformRows(src,signal).catch(()=>[]);
  if(tracks.length||signal.aborted)return tracks;
  if(!location.hostname.endsWith('.github.io'))try{
   const res=await fetch('youtube-cc?v='+src.id,{signal,headers:{'X-HanNgu':'1'}});
   if(res.ok&&res.status===200){
    const rows=parseSubs(await res.text());
    if(rows.length)return rows
   }
  }catch{if(signal.aborted)return []}
  for(const lang of ['zh-Hans','zh','zh-CN','zh-Hant','zh-TW']){
   try{
    const endpoint='https://www.youtube.com/api/timedtext?v='+src.id+'&lang='+lang+'&fmt=json3';
    const r=await fetch(endpoint,{credentials:'omit',signal});
    const data=r.ok?parseSubs(await r.text()):[];
    if(data.length)return data
   }catch{if(signal.aborted)return []}
  }
  return hostedTranscript(src.id,signal)
 }
 return platformRows(src,signal)
}
async function platformRows(src,signal){
 const get=async u=>JSON.parse(await relay(u,signal));
 const chinese=t=>/^(ai-)?(zh|cmn)/i.test(t.languageCode||t.lan);
 if(src.yt){
  const html=await relay('https://www.youtube.com/watch?v='+src.id,signal);
  const m=/"captionTracks"\s*:\s*\[/.exec(html);
  if(!m)return [];
  const start=m.index+m[0].length-1;
  let depth=0,quoted=false,tracks=[];
  for(let i=start;i<html.length;i++){
   const c=html[i];
   if(quoted&&c==='\\'){i++;continue}
   if(c==='"')quoted=!quoted;
   if(quoted)continue;
   if(c==='[')depth++;
   if(c===']'&&!--depth){tracks=JSON.parse(html.slice(start,i+1)).filter(chinese);break}
  }
  for(const track of tracks.sort((a,b)=>Number(a.kind==='asr')-Number(b.kind==='asr'))){
   const url=new URL(track.baseUrl);
   for(const addr of [url.href,url.href+'&fmt=json3']){
    if(signal.aborted)return [];
    try{const data=parseSubs(await relay(addr,signal));if(data.length)return data}catch{}
   }
  }
  return []
 }
 const api='https://api.bilibili.com/x/';
 const view=(await get(api+'web-interface/view?'+src.param)).data;
 const cid=view.pages[src.p-1].cid;
 let tracks=src.p===1?view.subtitle?.list||[]:[];
 if(!tracks.some(t=>chinese(t)&&t.subtitle_url)){
  const player=await get(api+'player/v2?'+src.param+'&cid='+cid);
  tracks=player.data?.subtitle?.subtitles||[]
 }
 const url=tracks.find(t=>chinese(t)&&t.subtitle_url)?.subtitle_url;
 return url?parseSubs(await relay(new URL(url,'https://www.bilibili.com').href,signal)):[]
}
function rubyLine(h){
 const pins=pinyinPro.pinyin(h,{type:'array',nonZh:'consecutive'});
 let i=0;
 return h.match(/[一-鿿]|[^一-鿿]+/g).map(c=>{
  const pin=pins[i++]||'';
  return hasHan(c)?'<ruby>'+esc(c)+'<rt>'+esc(pin)+'</rt></ruby>':esc(c)
 }).join('')
}
let stopFilm=()=>{};
function video(){
 stopFilm();
 main.innerHTML=`<section id="cinema"><h2>Học qua video</h2>
 <form class="write-input"><input id="videoUrl" aria-label="Link video" placeholder="YouTube, Bilibili, Douyin"><button class="pill on" id="loadVideo">Mở video</button></form>
 <details id="myVideoShelf"><summary>Thư viện video của tôi</summary><div id="videoShelfList"></div><small id="shelfStatus">Video và phụ đề được lưu trên trình duyệt này.</small></details>
 <button class="pill" id="demo">Thử phụ đề mẫu · 12 giây</button><div id="screen"><div id="player"></div><div id="transport" hidden><button class="pill" id="sync">▶ Chạy phụ đề</button><span id="clock">0:00</span><button class="pill" id="repeat">Lặp câu</button></div></div>
 <a id="douyinLink" hidden target="_blank" rel="noopener noreferrer">Mở video gốc trên Douyin ↗</a><div id="filmMsg" role="status"></div>
 <div id="ccStatus" role="status"></div>
 <div id="speechBox" hidden><div id="asrStatus" role="status"></div>
 <button id="endSpeech" class="pill" hidden>Dừng nhận dạng</button>
 <details id="speechChoices"><summary>Chọn nguồn âm thanh khác</summary><button class="pill on" id="tabAudio">Chia sẻ tiếng thẻ</button><button class="pill" id="micAudio">Nghe qua mic</button><button class="pill" id="retryAudio">Thử lại từ link</button>
 <small>Chỉ dùng mic khi bạn muốn thu cả tiếng xung quanh. Tiếng mic và thẻ được nhận dạng trên máy. Chữ nhận dạng được gửi đến Google Dịch.</small></details></div>
 <details id="importer"><summary>Nhập phụ đề hoặc thêm câu</summary><p>Chọn SRT, VTT, JSON hoặc dán phụ đề có thời gian. Câu thiếu nghĩa sẽ được gửi đến Google Dịch.</p>
 <input type="file" id="subFile" accept=".srt,.vtt,.json,.xml,.txt"><textarea id="subText" rows="4" placeholder="00:00:01,000 --> 00:00:04,000&#10;你回来了。&#10;Bạn về rồi."></textarea>
 <button class="btn" id="applySubs">Dùng phụ đề</button><input id="han" placeholder="Chữ Hán"><input id="vn" placeholder="Nghĩa tiếng Việt (có thể bỏ trống)"><button class="btn alt" id="add">Thêm câu tại thời điểm hiện tại</button></details>
 <div class="filmTabs"><b>Phụ đề</b><button class="pill" id="translate">Dịch lại câu thiếu</button></div><div id="practice"><button class="pill" id="dict" disabled>Chép chính tả</button><button class="pill" id="shadow" disabled>Shadowing</button><button class="pill" id="keep" disabled>Lưu câu</button><button class="pill" id="review">Đã lưu</button></div><div id="study"></div><div id="captions"></div>
 <small>Câu chưa có nghĩa được dịch tự động qua Google Dịch. Bản dịch và pinyin có thể sai theo ngữ cảnh.</small></section>`;
 let rows=[],src,ctrl,yt,idx=-1,loop=false,t=0,anchor=0,run=false,generation=0;
 const stamp=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
 const msg=el('filmMsg'),list=el('captions'),sync=el('sync'),repeat=el('repeat');
 const study=el('study'), tools=el('practice');
 let recorder,stream,clip,attempt=0;
 function closeStudy(){
  attempt++;
  if(recorder?.state==='recording')recorder.stop();
  stream?.getTracks().forEach(track=>track.stop());
  if(clip)URL.revokeObjectURL(clip);
  study.replaceChildren();list.hidden=false;
 }
 function saved(){return JSON.parse(localStorage.getItem('hanngu.saved')||'[]')}
 function openReview(){
  closeStudy();
  const all=saved();
  study.innerHTML='<button class="pill" id="dismiss">Đóng</button>'+(all.length?all.map(x=>'<article><div lang="zh">'+rubyLine(x.h)+'</div><p>'+esc(x.v)+'</p><button class="pill">Nghe</button> <button class="pill">Xóa</button></article>').join(''):' Chưa lưu câu nào.');
  el('dismiss').onclick=closeStudy;
  study.querySelectorAll('article').forEach((a,i)=>{
   const [play,remove]=a.querySelectorAll('button');
   play.onclick=()=>speak(all[i].h);
   remove.onclick=()=>{all.splice(i,1);localStorage.setItem('hanngu.saved',JSON.stringify(all));openReview()}
  })
 }
 tools.onclick=e=>{
  const mode=e.target.id;
  if(mode==='review')return openReview();
  if(!rows.length||mode==='practice')return;
  const x=rows[idx>=0?idx:Math.max(0,rows.filter(r=>r.a<=t).length-1)];
  if(mode==='keep'){
   try{localStorage.setItem('hanngu.saved',JSON.stringify([{h:x.h,v:x.v||''},...saved().filter(y=>y.h!==x.h)]));openReview()}
   catch{msg.textContent='Không thể lưu câu. Kiểm tra dung lượng trình duyệt.'}
   return
  }
  closeStudy();yt?.pauseVideo?.();if(run)sync.click();
  const dict=mode==='dict';
  list.hidden=dict;
  study.innerHTML='<button class="pill" id="model">▶ Nghe mẫu</button> <button class="pill" id="dismiss">Đóng</button><article>'+(dict?'<input placeholder="Gõ câu tiếng Trung" id="typed"><button class="pill" id="checkText">Kiểm tra</button><p id="answer"></p>':'<div lang="zh">'+rubyLine(x.h)+'</div><p>'+esc(x.v)+'</p><button class="pill" id="imitate">Ghi âm</button><audio controls hidden></audio>')+'</article>';
  el('dismiss').onclick=closeStudy;el('model').onclick=()=>speak(x.h);
  if(dict){
   const clean=s=>s.replace(/[\s\p{P}]/gu,'');
   el('checkText').onclick=()=>el('answer').textContent=(clean(el('typed').value)===clean(x.h)?'Chính xác! ':'Câu mẫu là ')+x.h+' '+(x.v||'');
   el('typed').focus();speak(x.h);return
  }
  const button=el('imitate'),audio=study.querySelector('audio');
  button.onclick=async()=>{
   if(recorder?.state==='recording'){recorder.stop();return}
   button.disabled=true;
   const id=++attempt;
   try{
    const mic=await navigator.mediaDevices.getUserMedia({audio:true});
    if(id!==attempt){mic.getTracks().forEach(track=>track.stop());return}
    stream=mic;
    const rec=recorder=new MediaRecorder(mic),parts=[];
    rec.ondataavailable=e=>parts.push(e.data);
    rec.onstop=()=>{
     mic.getTracks().forEach(track=>track.stop());if(id!==attempt)return;
     if(clip)URL.revokeObjectURL(clip);
     audio.src=clip=URL.createObjectURL(new Blob(parts,{type:rec.mimeType}));
     audio.hidden=false;button.textContent='Ghi lại'
    };
    rec.start();button.textContent='Dừng ghi';
    setTimeout(()=>{if(rec.state==='recording')rec.stop()},60000)
   }catch{if(id===attempt){stream?.getTracks().forEach(track=>track.stop());button.textContent='Kiểm tra quyền micro và thử lại'}}
   finally{button.disabled=false}
  }
 };
 const shelfList=el('videoShelfList'), shelfStatus=el('shelfStatus');
 function storageProblem(){shelfStatus.textContent='Trình duyệt chưa lưu được dữ liệu. Hãy kiểm tra dung lượng trống.'}
 async function refreshShelf(){
  try{
   const entries=(await videoShelf.list()).sort((a,b)=>b.opened-a.opened);
   shelfList.replaceChildren();
   if(!entries.length)shelfList.textContent='Chưa có video. Dán link YouTube để thêm vào thư viện.';
   for(const entry of entries){
    const button=document.createElement('button');
    button.className='row';button.textContent=entry.title || 'YouTube · '+entry.id;
    button.onclick=()=>{
     el('myVideoShelf').open=false;
     el('videoUrl').value='https://youtu.be/'+entry.id;
     el('loadVideo').click()
    };
    shelfList.append(button)
   }
  }catch{storageProblem()}
 }
 refreshShelf();
 async function rememberVideo(id,signal){
  try{
   const entry=(await videoShelf.list()).find(v=>v.id===id)||{id};
   entry.opened=Date.now();
   await videoShelf.remember(entry);await refreshShelf();
   if(entry.title||signal.aborted)return;
   const r=await fetch('https://www.youtube.com/oembed?format=json&url='+encodeURIComponent('https://youtu.be/'+id),{signal});
   if(r.ok){
    entry.title=(await r.json()).title;
    if(!signal.aborted){await videoShelf.remember(entry);await refreshShelf()}
   }
  }catch{}
 }
 function save(){
  if(src?.yt && rows.length){
   videoShelf.save(src.id,rows).catch(storageProblem);
   return
  }
  if(src&&rows.length&&!autoMode&&!liveMode&&panel.hidden)try{localStorage.setItem('subs-'+src.key,JSON.stringify(rows))}catch{}}
 function setTime(x){t=x;anchor=performance.now()-t*1000}
 function select(i){
  if(i===idx)return;
  list.children[idx]?.classList.remove('now');idx=i;
  const node=list.children[i];if(!node)return;
  node.classList.add('now');list.scrollTop=node.offsetTop-list.offsetTop-12;
 }
 function seek(i){
  setTime(rows[i].a);select(i);
  if(yt?.seekTo){yt.seekTo(t,true);yt.playVideo()}
 }
 function tick(){
  if(yt?.getCurrentTime)t=yt.getCurrentTime()||0;
  else if(run)t=(performance.now()-anchor)/1000;
  if(!src&&run&&rows.length&&t>=rows[rows.length-1].b){sync.click();setTime(0)}
  if(loop&&idx>=0&&t>=rows[idx].b){seek(idx);return}
  el('clock').textContent=stamp(t);
  if(liveMode&&!usingCC){select(rows.length-1);return}
  if(liveMode&&usingCC&&visibleLine&&t>=visibleLine.a&&t<visibleLine.b){select(rows.indexOf(visibleLine));return}
  let i=rows.findIndex(x=>x.a>t);i=(i<0?rows.length:i)-1;
  select(i>=0&&t<rows[i].b?i:-1)
 }
 let speech,autoMode=false,liveMode=false;
 const status=el('asrStatus'),panel=el('speechBox'),choices=el('speechChoices');
 const report=s=>status.textContent=s;
 el('tabAudio').hidden=!navigator.mediaDevices?.getDisplayMedia;
 el('micAudio').hidden=!navigator.mediaDevices?.getUserMedia;
 function endSpeech(){
  window.readingFilm=false;speech?.abort();speech=null;autoMode=liveMode=false;
  el('endSpeech').hidden=true;choices.hidden=false
 }
 function updateSpeech(batch){
  if(!batch.length)return;
  const merged=rows.filter(x=>!batch.some(y=>Math.abs(y.a-x.a)<.25||y.a<=x.a&&y.b>=x.b));
  show(merged.concat(batch).sort((x,y)=>x.a-y.a));
  if(liveMode){list.scrollTop=list.scrollHeight;msg.textContent='Lời thoại nhận dạng gần nhất'}
 }
 function beginSpeech(){
  endSpeech();speech=new AbortController();panel.hidden=false;el('endSpeech').hidden=false;
  choices.hidden=true;choices.open=false;list.after(el('importer'));el('importer').open=false;
  msg.textContent=src.yt?'':'Bấm Chạy phụ đề khi video bắt đầu. Chạm câu để chỉnh thời gian.';
  return speech.signal
 }
 const nativeReader=location.hostname==='app.hanngu.local'&&Number(navigator.userAgent.match(/Android (\d+)/)?.[1]||0)>=8;
 async function readVideo(){
  const signal=beginSpeech();window.readingFilm=true;liveMode=true;
  let last=null,lastSeen=-10,missed=0;
  report('Đang đọc chữ Trung ở nửa dưới video trên máy. Hãy phát video và giữ khung hình trong tầm nhìn.');
  if(!yt?.getCurrentTime&&!run)sync.click();
  while(!signal.aborted){
   if(!document.hidden){
    try{
     const at=t;
     const response=await fetch('read-subtitles',{headers:{'X-HanNgu':'1'},signal,cache:'no-store'});
     if(!response.ok)throw Error();
     const h=(await response.text()).trim();
     if(signal.aborted)return;
     if(hasHan(h)){
      missed=0;
      if(last?.h===h&&Math.abs(at-lastSeen)<2.5)last.b=at+1.2;
      else{
       if(last&&last.b>at&&last.a<at)last.b=at;
       last={a:at,b:at+1.2,h,v:''};updateSpeech([last])
      }
      lastSeen=at;report('Đang đọc chữ trên video · Ảnh được xử lý trên máy')
     }else if(++missed===10)report('Chưa thấy chữ Trung. Hãy bật phụ đề Trung nếu có và giữ video trong tầm nhìn.')
    }catch{if(!signal.aborted){endSpeech();report('Không đọc được chữ trên hình. Hãy dùng phụ đề SRT hoặc VTT.')}return}
   }
   await new Promise(ok=>setTimeout(ok,480))
  }
 }
 async function autoSpeech(){
  if(usingCC)return;
  if(location.hostname.endsWith('.github.io')){
   panel.hidden=false;choices.hidden=false;el("importer").open=true;
   report('Chưa đọc được phụ đề công khai. Chọn SRT, VTT hoặc dán các câu có mốc thời gian để hiện pinyin và nghĩa tiếng Việt.');
   msg.textContent='';return
  }
  if(nativeReader&&src.dy)return readVideo();
  const signal=beginSpeech();autoMode=true;
  const visited=new Set();
  try{
   let at=Math.floor(t/20)*20;
   while(!signal.aborted){
    report('Đang nhận dạng từ '+stamp(at)+'…');
    const pcm=await speechPCM(src.key,at,signal);
    if(signal.aborted)return;
    if(!pcm.length){if(!visited.size)throw Error('stream');break}
    if(pcm.words){
     updateSpeech(speechRows(pcm.words,at));
    }else{
    report('Đang nạp bộ nhận dạng tiếng Trung · 42 MB lần đầu');
    const model=await loadMandarin();if(signal.aborted)return;
    report('Đang nhận dạng '+stamp(at)+' – '+stamp(at+pcm.length/16000));
    await listenWindow(model,pcm,at,signal,updateSpeech);
    }
    visited.add(at);
    if(pcm.length<319000)break;
    at+=20;
    while(!signal.aborted){
     const current=Math.floor(t/20)*20;
     if(!visited.has(current)){at=current;break}
     if(at<=current+40&&!visited.has(at))break;
     if(!visited.has(current+20)){at=current+20;break}
     report('Đã nhận dạng đến '+stamp(at)+' · Tiếp tục khi phát video');
     await new Promise(ok=>setTimeout(ok,600))
    }
   }
   if(!signal.aborted){if(!rows.length&&nativeReader)return readVideo();endSpeech();choices.open=!rows.length;report(rows.length?'Đã nhận dạng xong.':'Chưa nghe rõ tiếng Trung. Hãy thử nguồn âm thanh khác.')}
  }catch(e){
   if(signal.aborted)return;
   if(nativeReader)return readVideo();
   endSpeech();report(src.yt?'Không truy cập được CC tiếng Trung của video này. Phụ đề hiện trong khung YouTube có thể không được chia sẻ với app.':'Không lấy được phụ đề hoặc tiếng công khai. Bạn có thể nhập SRT hoặc VTT.')
  }
 }
 function stopListening(){endSpeech();el('ccStatus').textContent='';report('Đã dừng nhận dạng.')}
 async function live(kind){
  const signal=beginSpeech();liveMode=true;
  report('Đang chờ quyền truy cập…');
  if(!yt?.getCurrentTime&&!run)sync.click();
  try{await liveSpeech(kind,signal,()=>t,updateSpeech,report,stopListening)}
  catch(e){if(!signal.aborted){endSpeech();choices.open=true;report(e.message==='noaudio'?'Bạn cần bật chia sẻ âm thanh của thẻ.':'Không nghe được âm thanh. Hãy kiểm tra quyền và thử lại.')}}
 }
 el('tabAudio').onclick=()=>live('tab');el('micAudio').onclick=()=>live('mic');
 el('endSpeech').onclick=stopListening;el('retryAudio').onclick=()=>el('loadVideo').click();
 let visibleLine,visibleTime=-5,usingCC=false;
 function fromPlayer(event){
  const m=event.data,frame=el('player')?.querySelector('iframe');
  if(event.origin!=='https://www.youtube.com'||!src?.yt||!frame||frame.contentWindow!==event.source||m?.kind!=='hanngu-caption'||m.id!==src.id)return;
  if(!usingCC&&(rows.length||liveMode)&&!autoMode&&!window.readingFilm)return;
  if(usingCC&&!liveMode)return;
  const ccStatus=el('ccStatus');
  if(m.state){
   const labels=new Map([
    ['off','CC đang tắt. Chạm CC trên video để mở phụ đề.'],
    ['language','Chọn ⚙ → Phụ đề → Tiếng Trung nếu có. App đang chờ chữ Hán.'],
    ['waiting','Đã kết nối CC · Đang chờ phụ đề tiếng Trung.']
   ]);
   if(labels.has(m.state))ccStatus.textContent=labels.get(m.state);
   return
  }
  if(Array.isArray(m.items)&&m.items.length<=40){
   const cues=m.items.filter(x=>Array.isArray(x)&&x.length===3&&Number.isFinite(x[0])&&Number.isFinite(x[1])&&x[0]>=0&&x[1]>x[0]&&x[1]-x[0]<120&&typeof x[2]==='string'&&x[2].length<=250&&hasHan(x[2]));
   if(!cues.length)return;
   if(!usingCC){beginSpeech();usingCC=true;liveMode=true;report('CC YouTube · Văn bản được gửi đến Google Dịch')}
   const fresh=cues.filter(([a,b,h])=>!rows.some(x=>x.a===a&&x.h===h));
   if(fresh.length)show(rows.concat(fresh.map(([a,b,h])=>({a,b,h,v:''}))).sort((x,y)=>x.a-y.a));
   ccStatus.textContent='Đang đọc CC tiếng Trung';
   return
  }
  if(typeof m.text!=='string'||m.text.length>250||!hasHan(m.text)||!Number.isFinite(m.time)||m.time<0)return;
  if(!usingCC){
   beginSpeech();usingCC=true;liveMode=true;report('CC YouTube · Văn bản được gửi đến Google Dịch')
  }
  ccStatus.textContent='Đang đọc CC tiếng Trung';
  if(!yt?.getCurrentTime){run=false;setTime(m.time)}
  const timed=Number.isFinite(m.start)&&Number.isFinite(m.end)&&m.start>=0&&m.start<=m.time&&m.end>=m.time&&m.end-m.start<120;
  const a=timed?m.start:m.time,b=timed?m.end:m.time+1;
  if(visibleLine?.h===m.text&&(timed?visibleLine.a===a:Math.abs(m.time-visibleTime)<2)){
   visibleLine.b=b
  }else{
   if(visibleLine&&a>visibleLine.a&&a<visibleLine.b)visibleLine.b=a;
   const known=rows.find(x=>x.h===m.text&&x.a<=m.time&&x.b>m.time);
   if(known){visibleLine=known;select(rows.indexOf(known))}
   else{
    visibleLine={a,b,h:m.text,v:''};
    const prior=rows.find(x=>x.h===m.text&&x.v);
    if(prior)visibleLine.v=prior.v;
    const updated=rows.filter(x=>Math.abs(x.a-a)>.08);
    updated.push(visibleLine);
    show(updated.sort((x,y)=>x.a-y.a));
    select(rows.indexOf(visibleLine))
   }
  }
  visibleTime=m.time

 }
 window.addEventListener('message',fromPlayer);
 const timer=setInterval(tick,180);
 stopFilm=()=>{cueObserver?.disconnect();closeStudy();window.removeEventListener("message",fromPlayer);endSpeech();clearInterval(timer);ctrl?.abort();generation++;yt?.destroy?.();stopFilm=()=>{}};
 sync.onclick=()=>{run=!run;setTime(t);sync.textContent=run?'Ⅱ Dừng phụ đề':'▶ Chạy phụ đề'};
 repeat.onclick=()=>{loop=!loop;repeat.classList.toggle('on',loop)};
 async function translate(){
  const id=++generation;
  const todo=rows.map((x,i)=>i).filter(i=>!rows[i].v);
  const button=el('translate');button.disabled=true;
  for(let j=0;j<todo.length;j+=8){
   const batch=todo.slice(j,j+8);
   try{
    const q=batch.map(i=>rows[i].h.replace(/\s+/g,' ')).join('\n');
    const res=await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=zh-CN&tl=vi&dt=t&q='+encodeURIComponent(q),{signal:ctrl?.signal});
    const parts=(await res.json())[0].map(s=>s[0]).join('').trim().split(/\n+/);
    if(id!==generation)return;
    if(parts.length!==batch.length)throw Error();
    batch.forEach((i,k)=>{rows[i].v=parts[k].trim();list.children[i].querySelector('p').textContent=rows[i].v});
    save()
   }catch{
    if(id!==generation)return;
    for(const i of batch)list.children[i].querySelector('p').textContent='Chưa dịch được'
   }
  }
  if(id===generation)button.disabled=false
 }
 el('translate').onclick=translate;
 let cueObserver;
 function show(data){
  rows=data;idx=-1;
  tools.querySelectorAll('button:not(#review)').forEach(b=>b.disabled=!rows.length);
  cueObserver?.disconnect();
  list.innerHTML=rows.map((x,i)=>`<button class="filmCue"><small>${stamp(x.a)}</small><div lang="zh-CN">${i < 24 ? rubyLine(x.h) : esc(x.h)}</div><p>${esc(x.v)||'Đang dịch…'}</p></button>`).join('');
  if(window.IntersectionObserver){
   cueObserver=new IntersectionObserver(entries=>{
    for(const entry of entries){
     if(!entry.isIntersecting)continue;
     const button=entry.target;
     cueObserver.unobserve(button);
     button.querySelector('[lang]').innerHTML=rubyLine(rows[Number(button.dataset.row)].h);
    }
   },{root:list,rootMargin:'400px'})
  }
  Array.from(list.children).forEach((button,i)=>{
   button.onclick=()=>seek(i);
   if(i<24)return;
   button.dataset.row=i;
   if(cueObserver)cueObserver.observe(button);
   else button.querySelector('[lang]').innerHTML=rubyLine(rows[i].h);
  });
  msg.textContent=rows.length?rows.length+' câu · '+(src?.yt?'Chạm câu để tua video.':'Bấm chạy phụ đề khi video bắt đầu. Chạm câu để chỉnh lại giờ phụ đề.'):'Không lấy được phụ đề tiếng Trung công khai. Bạn có thể nhập SRT hoặc VTT bên dưới.';
  if(rows.length)list.after(el('importer'));else msg.after(el('importer'));
  el('importer').open=!rows.length;save();tick();translate()
 }
 function embed(s){
  const frame=document.createElement('iframe');frame.allowFullscreen=true;frame.allow='autoplay; encrypted-media; picture-in-picture';frame.title=s.dy?'Douyin':s.yt?'YouTube':'Bilibili';
  if(s.dy)el('douyinLink').href='https://www.douyin.com/video/'+s.id;
  frame.src=s.dy?'https://open.douyin.com/player/video?vid='+s.id+'&autoplay=0':s.yt?'https://www.youtube.com/embed/'+s.id+'?enablejsapi=1&cc_load_policy=1&cc_lang_pref=zh&playsinline=1&origin='+encodeURIComponent(location.origin):'https://player.bilibili.com/player.html?'+s.param+'&page='+s.p+'&p='+s.p+'&autoplay=0&danmaku=0';
  el('player').replaceChildren(frame);el('transport').hidden=false;repeat.hidden=!s.yt;sync.hidden=false;
  if(!s.yt)return;
  const connect=()=>{if(frame.isConnected&&window.YT?.Player)yt=new YT.Player(frame,{events:{onReady:()=>{sync.hidden=true;run=false}}})};
  if(window.YT?.Player)connect();
  else{
   window.onYouTubeIframeAPIReady=connect;
   const script=document.createElement('script');script.src='https://www.youtube.com/iframe_api';document.head.append(script)
  }
 }
 el('videoUrl').onpaste=e=>{
  const raw=e.clipboardData?.getData('text/plain')||'';
  if(/(?:youtu\.be|youtube(?:-nocookie)?\.com|bilibili\.com|b23\.tv|douyin\.com|iesdouyin\.com)\//i.test(raw)){
   e.preventDefault();el('videoUrl').value=raw.trim();el('videoUrl').blur();
   el('cinema').querySelector('form').requestSubmit()
  }
 };
 el('cinema').querySelector('form').onsubmit=async e=>{
  e.preventDefault();closeStudy();rows=[];el('ccStatus').textContent='';visibleLine=null;visibleTime=-5;usingCC=false;endSpeech();panel.hidden=true;el('douyinLink').hidden=true;el('importer').open=false;el('demo').hidden=true;ctrl?.abort();ctrl=new AbortController();
  const {signal}=ctrl;generation++;run=false;loop=false;idx=-1;setTime(0);
  yt?.destroy?.();yt=null;src=null;rows=[];list.replaceChildren();el('player').replaceChildren();el('transport').hidden=true;
  repeat.classList.remove('on');sync.textContent='▶ Chạy phụ đề';msg.textContent='Đang tìm phụ đề tiếng Trung…';
  el('translate').disabled=false;el('subText').value='';el('subFile').value='';
  try{
   const s=await sourceOf(el('videoUrl').value,signal);if(signal.aborted)return;
   src=s;if(s.yt)rememberVideo(s.id,signal);embed(s);el('douyinLink').hidden=!s.dy;
   let cached;try{cached=JSON.parse(localStorage.getItem('subs-'+s.key))}catch{}
   if(s.yt){
    try{cached=await videoShelf.read(s.id)||cached}catch{storageProblem()}
    if(signal.aborted)return
   }
   if(cached?.length){show(cached);return}
   const data=await loadSubs(s,signal).catch(()=>[]);
   if(!signal.aborted&&!rows.length&&panel.hidden){
    if(data.length)show(data);
    else if(s.yt&&location.hostname==='app.hanngu.local'){
     msg.textContent='Phát video để app đọc CC tiếng Trung. Nếu chưa có chữ, chọn ⚙ → Phụ đề → Tiếng Trung.';
     const wait=setInterval(()=>{
      if(signal.aborted||usingCC||rows.length||!panel.hidden){clearInterval(wait);return}
      if(t>=5||!yt?.getCurrentTime&&performance.now()-waitingSince>15000){clearInterval(wait);autoSpeech()}
     },500);
     const waitingSince=performance.now()
    }else autoSpeech()
   }
  }catch{if(!signal.aborted&&!rows.length){if(src){show([]);msg.textContent='Không tải được phụ đề từ nền tảng. Hãy nhập tệp SRT hoặc VTT bên dưới.'}else msg.textContent='Không mở được link. Hãy dán URL đầy đủ từ YouTube, Bilibili hoặc Douyin.'}}
 };
 el('demo').onclick=()=>{
  el('demo').hidden=true;el('transport').hidden=false;repeat.hidden=true;
  show([['老婆，你回来了。','Em yêu, em về rồi.'],['我给你买了西瓜。','Anh mua dưa hấu cho em rồi.'],['好巧啊！','Trùng hợp quá!'],['我也给你买了西瓜。','Em cũng mua dưa hấu cho anh.']].map(([h,v],i)=>({a:i*3,b:i*3+3,h,v})));
  msg.textContent='Phụ đề mẫu theo ảnh của bạn · Không có video';sync.click()
 };
 el('applySubs').onclick=async()=>{
  const file=el('subFile').files[0],s=src;
  try{
   const data=parseSubs(file?await file.text():el('subText').value);
   if(src!==s||!msg.isConnected)return;
   if(!data.length)throw Error();
   closeStudy();endSpeech();el('ccStatus').textContent='';panel.hidden=true;el('transport').hidden=false;show(data)
  }catch{msg.textContent='Cần phụ đề có mốc giờ và chữ Hán.'}
 };
 el('add').onclick=()=>{
  const h=el('han').value.trim();if(!hasHan(h))return;
  endSpeech();panel.hidden=true;show([...rows,{a:t,b:t+5,h,v:el('vn').value.trim()}].sort((a,b)=>a.a-b.a));
  el('han').value='';el('vn').value=''
 };
}
