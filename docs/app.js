'use strict';
const main=document.querySelector('#main'),back=document.querySelector('#back');
let curriculum=[], lessons=[],vocabulary=[],exerciseIndex=[],strokeMap={},volume=0,index=0,chapterIndex=0,page='home',character='你',recorder,stream,recordingURL,writingText='你好',guideFrame=0;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const speak=text=>{if(!('speechSynthesis'in window)){alert('Trình duyệt chưa hỗ trợ đọc tiếng Trung.');return}speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang='zh-CN';u.rate=.82;speechSynthesis.speak(u)};
const el=(id)=>document.getElementById(id);
function navigate(p){releaseMedia();if(page==='video')stopFilm();if(guideFrame)cancelAnimationFrame(guideFrame);guideFrame=0;if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}page=p;back.hidden=p==='home';window.scrollTo(0,0);render()}
back.onclick=()=>navigate('home');document.querySelectorAll('nav button').forEach(b=>b.onclick=()=>navigate(b.dataset.page));
function row(i){const l=lessons[i];return `<button class="row" data-lesson="${i}"><span class="glyph">${esc(l[1][0])}</span><span><small>BÀI ${i+1} · ${esc(l[1])}</small><strong>${esc(l[0])}</strong></span><span class="arrow">›</span></button>`}
function home(){
 const chapters=curriculum[volume],v=volume*5;
 let last=0;
 try{last=Number(localStorage.getItem('last-'+volume))||0}catch{}
 if(!chapters[last])last=0;
 const current=chapters[last];
 const progress=i=>{try{return Number(localStorage.getItem('page-'+volume+'-'+i))||0}catch{return 0}};
 const n=chapters.filter((_,i)=>progress(i)>0).length;
 main.innerHTML=`<div class="shelf">
 <div class="pillrow" aria-label="Chọn giáo trình">${curriculum.map((_,i)=>`<button class="pill ${i===volume?'on':''}" aria-pressed="${i===volume}" data-volume="${i}">Quyển ${i+1}</button>`).join('')}</div>
 <section class="hero intro"><small>QUYỂN ${volume+1}　/　BÀI ${current.number}</small><h1>${esc(current.vi)}</h1>
 <div lang="zh-CN">${esc(current.title)}</div><p>${esc(pinyinPro.pinyin(current.title))}</p>
 <button class="pill" id="start">${progress(last)?(library?'Học tiếp · Trang '+progress(last):'Học tiếp'):'Bắt đầu học'}　→</button></section>
 <div class="tools"><button data-go="speak">Luyện nói</button><button data-go="write">Luyện viết</button><button data-go="video">Học qua video</button></div>
 <details id="library"><summary>Tài liệu cá nhân · ${library?'Đã kết nối':'Mở sách và bản thu'}</summary><p id="libInfo">Nếu có bộ Hán Ngữ 0.13, hãy chọn tệp APK trong mục Tệp. Trang chỉ đọc tài liệu trên máy trong phiên này. Không cần cài ứng dụng. Bạn vẫn có thể học từ vựng khi chưa chọn tệp.</p><input type="file" id="pack" aria-label="Mở bộ tài liệu Hán Ngữ"></details>
 <div class="sectionTop"><h2>Mục lục</h2><small>${n}/${chapters.length} bài đã mở</small></div>
 <input id="filter" type="search" placeholder="Tìm theo tên bài, chữ Hán hoặc pinyin" aria-label="Tìm bài trong quyển">
 <div class="chapterGrid">${chapters.map((ch,j)=>`<button class="row" data-chapter="${j}"><span class="glyph" lang="zh">${esc(ch.title[0])}</span><span><small>BÀI ${ch.number} · ${progress(j)?(library?'ĐANG ĐỌC TRANG '+progress(j):'ĐÃ MỞ'):'TRANG '+ch.printedPage}</small><strong>${esc(ch.vi)}</strong><small lang="zh">${esc(ch.title)}</small></span><span class="arrow">›</span></button>`).join('')}</div>
 <p id="emptyList" hidden>Không tìm thấy bài trong quyển này.</p>
 <h2>Luyện thêm</h2><div class="chapterGrid">${Array.from({length:5},(_,j)=>row(v+j)).join('')}</div></div>`;
 el('pack').onchange=e=>chooseLibrary(e.target);
 const fold=s=>s.normalize('NFD').replace(/[\u0300-\u036f\s]/g,'').toLowerCase().replaceAll('đ','d');
 const labels=chapters.map(x=>fold([x.number,x.vi,x.title,pinyinPro.pinyin(x.title)].join(' ')));
 const links=[...main.querySelectorAll('[data-chapter]')];
 el('filter').oninput=e=>{
  const q=fold(e.target.value);
  links.forEach((b,i)=>b.hidden=!labels[i].includes(q));
  el('emptyList').hidden=links.some(b=>!b.hidden)
 };
 main.querySelectorAll('[data-volume]').forEach(b=>b.onclick=()=>{volume=+b.dataset.volume;home()});
 links.forEach(b=>b.onclick=()=>{chapterIndex=+b.dataset.chapter;navigate('chapter')});
 main.querySelectorAll('[data-lesson]').forEach(b=>b.onclick=()=>{index=+b.dataset.lesson;navigate('lesson')});
 el('start').onclick=()=>{chapterIndex=last;navigate('chapter')};
 main.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{index=v;writingText=current.title;character=[...writingText].find(ch=>strokeMap[ch])||'你';navigate(b.dataset.go)});
 const tabs=main.querySelector('.pillrow'),active=tabs.querySelector('.on');
 tabs.scrollLeft=active.offsetLeft-tabs.offsetLeft-(tabs.clientWidth-active.clientWidth)/2
}
let activePDF=null, renderToken=0, currentPDFPage=1, pdfRenderTask=null;
async function renderBookPage(){
 const token=++renderToken;
 if(!activePDF||!el('bookcanvas')) return;
 const pageObj=await activePDF.getPage(currentPDFPage);
 if(token!==renderToken||!el('bookcanvas')) return;
 let canvas=el('bookcanvas'), ctx=canvas.getContext('2d');
 const table=volume===0&&chapterIndex===4&&currentPDFPage===9;
 const rotation=(pageObj.rotate+(table?90:0))%360;
 const base=pageObj.getViewport({scale:1,rotation});
 const width=Math.min(900,Math.max(320,Math.floor((canvas.parentElement.clientWidth||360)*1.5)));
 const viewport=pageObj.getViewport({scale:(table?1900:width)/base.width,rotation});
 if(pdfRenderTask){const prior=pdfRenderTask;prior.cancel();try{await prior.promise}catch(_){}}
 if(token!==renderToken||!el('bookcanvas'))return;
 canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
 pdfRenderTask=pageObj.render({canvasContext:ctx,viewport});
 try { await pdfRenderTask.promise; } catch(err) { if(err.name==='RenderingCancelledException')return; throw err; }
 if(token!==renderToken)return;
 if(page==='chapter')try {localStorage.setItem('page-'+volume+'-'+chapterIndex,String(currentPDFPage))} catch(_){}
 if(el('bookPage')) el('bookPage').textContent='Trang '+currentPDFPage+' / '+activePDF.numPages;
 if(el('ocrPanel')?.open)loadOCR();
 if(page==='exercise')loadExercisePage();
 if(el('prevPage')) el('prevPage').disabled=currentPDFPage<=1;
 if(el('nextPage')) el('nextPage').disabled=currentPDFPage>=activePDF.numPages;
}
function chapter(){releaseMedia();
 try{localStorage.setItem('last-'+volume,chapterIndex);localStorage.setItem('last-volume',volume)}catch{}
 const c=curriculum[volume][chapterIndex];
 let audio=c.audio.map(a=>`<div class="card"><small>${esc(a.name)}</small><audio controls preload="none" data-audio="${esc(a.file)}"></audio></div>`).join('');
 if(!audio)audio='<div class="notice">Bài này chưa có bản thu riêng. Bạn có thể nghe từng từ trong mục Từ vựng.</div>';
 main.innerHTML=`<div class="hero"><small>QUYỂN ${volume+1} · BÀI ${c.number}</small><h1>${esc(c.vi)}</h1><div class="chinese">${esc(c.title)}</div><p class="pinyin">${esc(pinyinPro.pinyin(c.title))}</p><p>Giáo trình gốc · từ trang ${c.printedPage}</p><button class="pill" id="speakTitle">🔊 Nghe tên bài</button></div><button class="btn" id="originalExercises">📝 Làm bài tập trong sách</button><div class="grid"><button class="btn alt" id="chapterQuiz">🧩 Ôn tên bài</button><button class="btn alt" id="chapterWrite">✍️ Luyện viết</button></div><section id="reading"><h2>Đọc bài trong giáo trình</h2><div id="bookStatus" class="notice">Đang tải bài học…</div><canvas id="bookcanvas" class="bookcanvas" aria-label="Trang giáo trình"></canvas><div class="readerbar"><button class="pill" id="prevPage">‹ Trang trước</button><span id="bookPage"></span><button class="pill" id="nextPage">Trang sau ›</button></div>
 <details id="ocrPanel"><summary>Chữ nhận dạng từ trang đang xem</summary><p id="ocrQuality" class="muted">Máy nhận dạng có thể sai. Hãy đối chiếu với trang sách phía trên.</p><button class="pill" hidden id="ocrToggle">Xem bản đa ngữ cũ</button><div id="ocrText" class="ocr-text">Đang tải…</div><textarea id="ocrEditor" rows="10" class="hidden" aria-label="Chỉnh sửa chữ nhận dạng"></textarea><button class="btn alt" id="editOCR">Chỉnh sửa chữ nhận dạng</button><div class="grid"><button class="btn alt" id="selectOCR">Thêm chữ vào thẻ từ</button><button class="btn alt" id="hearOCR">🔊 Nghe chữ đã chọn</button><button class="btn alt" id="writeOCR">✍️ Viết chữ đã chọn</button><button class="btn alt" id="dictationOCR">Tập chép chữ đã chọn</button></div></details>
 </section><details id="vocabPanel"><summary>Từ vựng gợi ý · ${vocabulary[volume][chapterIndex].length} từ</summary><p class="muted">Chạm loa để nghe từng từ. Nghĩa có thể thay đổi theo ngữ cảnh.</p><div id="suggestedWords"></div><button class="btn" id="vocabQuiz">Ôn từ vựng</button><p class="muted">Nghĩa tham khảo từ OpenCidian by Perxel, CVDICT và CC-CEDICT, giấy phép CC BY-SA 4.0. <a href="vendor/OPENCIDIAN-LICENSE" target="_blank">Giấy phép</a>.</p></details>
 <h2>📇 Thẻ từ của bài</h2><p class="muted">Thêm từ trong bài, ghi nghĩa tiếng Việt rồi luyện tập.</p>
 <div id="wordCards"></div><input id="cardHan" placeholder="Chữ Hán"><input id="cardPin" placeholder="Pinyin"><input id="cardVi" placeholder="Nghĩa tiếng Việt">
 <div class="grid"><button class="btn alt" id="makePinyin">Tạo pinyin</button><button class="btn" id="addCard">Thêm thẻ</button></div><button class="btn alt" id="practiceCards">Luyện thẻ từ</button><p id="cardMessage" class="muted"></p>
 <section id="recordings"><h2>Nghe bài</h2>${audio}</section><div class="grid"><button class="btn alt" id="prevChapter" ${chapterIndex===0?'disabled':''}>‹ Bài trước</button><button class="btn alt" id="nextChapter" ${chapterIndex===curriculum[volume].length-1?'disabled':''}>Bài tiếp ›</button></div>`;
 if(!library){
  el('reading').hidden=true;el('recordings').hidden=true;
  el('originalExercises').textContent='Luyện từ vựng · 5 câu';
  el('vocabPanel').open=true;
 }else{
  main.querySelectorAll('[data-audio]').forEach(async player=>{
   try{const data=await library.bytes(player.dataset.audio);if(player.isConnected)player.src=mediaUrl(data,'audio/mpeg')}
   catch{if(player.isConnected)player.replaceWith('Không đọc được bản thu trên máy.')}
  })
 }
 el('speakTitle').onclick=()=>speak(c.title);
 const key='hanngu-cards-'+volume+'-'+chapterIndex;
 const getCards=()=>{try{return JSON.parse(localStorage.getItem(key)||'[]')}catch(_){return []}};
 function showCards(){const cards=getCards();el('wordCards').innerHTML=cards.map((w,i)=>`<div class="card word"><button class="iconbtn" data-card-speak="${i}" aria-label="Nghe từ">🔊</button><b>${esc(w.han)}</b><small>${esc(w.pin)}</small><span>${esc(w.vi)}</span><button class="iconbtn" data-card-remove="${i}" aria-label="Xóa thẻ">×</button></div>`).join('');
   main.querySelectorAll('[data-card-speak]').forEach(b=>b.onclick=()=>speak(cards[+b.dataset.cardSpeak].han));
   main.querySelectorAll('[data-card-remove]').forEach(b=>b.onclick=()=>{cards.splice(+b.dataset.cardRemove,1);localStorage.setItem(key,JSON.stringify(cards));showCards()})}
 showCards();
 const suggested=vocabulary[volume][chapterIndex];
 el('suggestedWords').innerHTML=suggested.map((w,i)=>`<div class="card word"><button class="iconbtn" data-vocab-speak="${i}" aria-label="Nghe từ">🔊</button><div><b>${esc(w.han)}</b> <small>${esc(w.pin)}</small><p>${esc(w.vi)}</p><button class="pill" data-word-write="${i}">Luyện viết</button></div></div>`).join('');
 main.querySelectorAll('[data-vocab-speak]').forEach(b=>b.onclick=()=>speak(suggested[+b.dataset.vocabSpeak].han));
 main.querySelectorAll('[data-word-write]').forEach(b=>b.onclick=()=>{
  const word=suggested[+b.dataset.wordWrite].han;
  const first=[...word].find(c=>strokeMap[c]);
  if(!first){alert('Chưa có dữ liệu nét cho từ này.');return}
  writingText=word;character=first;navigate('write');
 });
 el('vocabQuiz').onclick=()=>vocabQuiz(0,0);
 el('makePinyin').onclick=()=>{el('cardPin').value=pinyinPro.pinyin(el('cardHan').value.trim())};
 el('addCard').onclick=()=>{const han=el('cardHan').value.trim(),vi=el('cardVi').value.trim(),pin=el('cardPin').value.trim()||pinyinPro.pinyin(han);if(!han||!vi){el('cardMessage').textContent='Nhập chữ Hán và nghĩa tiếng Việt.';return}const cards=getCards();cards.push({han,pin,vi});try{localStorage.setItem(key,JSON.stringify(cards));el('cardHan').value='';el('cardPin').value='';el('cardVi').value='';el('cardMessage').textContent='Đã lưu thẻ trên thiết bị này.';showCards()}catch(_){el('cardMessage').textContent='Không lưu được thẻ trên thiết bị.'}};
 el('practiceCards').onclick=()=>{const cards=getCards();if(cards.length<4){el('cardMessage').textContent='Thêm ít nhất 4 thẻ có nghĩa khác nhau để luyện.';return}practiceCards(cards,0,0)};
 el('ocrPanel').ontoggle=()=>{if(el('ocrPanel').open)loadOCR()};
 el('editOCR').onclick=()=>{
  const editor=el('ocrEditor'),text=el('ocrText');
  if(editor.classList.contains('hidden')){editor.value=text.textContent;editor.classList.remove('hidden');text.classList.add('hidden');el('editOCR').textContent='Lưu chữ đã sửa trên máy'}
  else{try{localStorage.setItem(ocrKey(),editor.value);text.textContent=editor.value;el('ocrQuality').textContent='Bản chữ đã được chỉnh riêng trên thiết bị này.';editor.classList.add('hidden');text.classList.remove('hidden');el('editOCR').textContent='Chỉnh sửa chữ nhận dạng'}catch(_){el('cardMessage').textContent='Không lưu được chữ đã sửa trên thiết bị.'}}
 };
 let savedSelection='';
 el('ocrText').addEventListener('pointerup',()=>setTimeout(()=>{const current=window.getSelection().toString().trim();if(/[\u4e00-\u9fff]/.test(current))savedSelection=current},0));
 function selectedOCR(){const selection=window.getSelection().toString().trim()||savedSelection;return /[\u4e00-\u9fff]/.test(selection)?selection:''}
 el('hearOCR').onclick=()=>{const value=selectedOCR();if(value)speak(value);else alert('Hãy bôi chọn chữ Hán ở phần nhận dạng.')};
 el('writeOCR').onclick=()=>{const value=selectedOCR();if(!value){alert('Hãy bôi chọn chữ Hán ở phần nhận dạng.');return}if(![...value].some(ch=>strokeMap[ch])){alert('Chưa có mẫu viết cho chữ đã chọn.');return}writingText=value;character=[...value].find(ch=>strokeMap[ch])||'你';navigate('write')};
 el('dictationOCR').onclick=()=>{const value=selectedOCR();if(!value){alert('Hãy bôi chọn chữ Hán ở phần nhận dạng.');return}dictation(value)};
 el('selectOCR').onclick=()=>{const selection=selectedOCR();if(!selection){el('cardMessage').textContent='Hãy bôi chọn chữ Hán ở phần chữ nhận dạng.';return}el('cardHan').value=selection;el('cardPin').value=pinyinPro.pinyin(selection);el('cardHan').focus()};

 el('chapterWrite').onclick=()=>{writingText=c.title;character=[...c.title].find(ch=>strokeMap[ch])||'你';navigate('write')};
 el('chapterQuiz').onclick=()=>chapterQuiz(0,0);
 el('originalExercises').onclick=()=>library?openExercises():vocabQuiz(0,0);
 el('prevChapter').onclick=()=>{chapterIndex--;chapter()};
 el('nextChapter').onclick=()=>{chapterIndex++;chapter()};
 try {currentPDFPage=Number(localStorage.getItem('page-'+volume+'-'+chapterIndex))||1} catch(_){currentPDFPage=1} activePDF=null;
 el('prevPage').onclick=()=>{if(currentPDFPage>1){currentPDFPage--;renderBookPage()}};
 el('nextPage').onclick=()=>{if(activePDF&&currentPDFPage<activePDF.numPages){currentPDFPage++;renderBookPage()}};
 if(!library){try{localStorage.setItem('page-'+volume+'-'+chapterIndex,'1')}catch{}return}
 pdfjsLib.GlobalWorkerOptions.workerSrc='vendor/pdf.worker.min.js';
 openLocalBook(c.pdf).then(pdf=>{
   if(page!=='chapter'||curriculum[volume][chapterIndex]!==c)return;
   activePDF=pdf;currentPDFPage=Math.max(1,Math.min(currentPDFPage,pdf.numPages));el('bookStatus').remove();return renderBookPage();
 }).catch(()=>{if(el('bookStatus'))el('bookStatus').textContent='Không tải được trang sách. Hãy kiểm tra kết nối và thử lại.'});
}
function ocrKey(){return 'hanngu-ocr-'+volume+'-'+chapterIndex+'-'+currentPDFPage}
async function pageText(v,j,p){
 const name=(v+1)+'-'+(j+1);
 const [original,layer]=await Promise.all([
  library.text('ocr/'+name+'-'+p+'.txt').catch(()=>''),
  library.text('hantext/'+name+'.json').then(JSON.parse).catch(()=>({}))
 ]);
 if(!original&&!layer[p])throw Error();
 return {original,reading:layer[p]||original};
}
async function loadOCR(){
 const target=el('ocrText');if(!target)return;
 const v=volume,j=chapterIndex,p=currentPDFPage,toggle=el('ocrToggle');
 target.textContent='Đang tải…';toggle.hidden=true;
 try{
  const {reading,original}=await pageText(v,j,p);
  if(el('ocrText')!==target||volume!==v||chapterIndex!==j||currentPDFPage!==p)return;
  const reviewed=['1-5-9','1-1-1', '1-1-10', '1-2-1', '3-10-11', '4-1-11', '4-1-12', '4-2-14'].includes([v+1,j+1,p].join('-'));
  const edit=el('editOCR'),editor=el('ocrEditor');
  let old=false;
  function show(){
   let value=reading;
   try{value=localStorage.getItem(ocrKey())??reading}catch(_){}
   target.textContent=old?original:value;
   toggle.hidden=!original||original===reading;
   toggle.textContent=old?'Về bản chữ Hán':'Xem bản đa ngữ cũ';
   edit.hidden=old;
   el('ocrQuality').textContent=old?'Bản nhận dạng cũ có thể sai dấu và chữ.':value!==reading?'Bản chữ đã được chỉnh riêng trên thiết bị này.':reviewed?'Trang này đã được đối chiếu với ảnh sách.':reading===original?'Trang này dùng bản nhận dạng cũ. Hãy đối chiếu với ảnh sách.':'Chữ Hán nhận dạng tự động. Đối chiếu ảnh sách để xem bố cục và phần dịch.';
   editor.classList.add('hidden');target.classList.remove('hidden');edit.textContent='Chỉnh sửa chữ nhận dạng';
  }
  toggle.onclick=()=>{if(editor.classList.contains('hidden')){old=!old;show()}};
  show();
 }catch(_){if(el('ocrText')===target)target.textContent='Chưa có chữ nhận dạng cho trang này.'}
}
function dictation(text){
 page='dictation';
 main.innerHTML=`<h2>Tập chép chữ Hán</h2><p>Đọc câu mẫu hoặc nhấn nghe, sau đó nhập lại.</p><div class="hero"><div class="chinese">${esc(text)}</div><p>${esc(pinyinPro.pinyin(text))}</p><button class="pill" id="dictationListen">🔊 Nghe</button></div><textarea id="dictationAnswer" rows="3" placeholder="Nhập chữ Hán vào đây"></textarea><button class="btn" id="dictationCheck">Kiểm tra</button><p id="dictationResult"></p><button class="btn alt" id="dictationBack">Về bài học</button>`;
 el('dictationListen').onclick=()=>speak(text);
 el('dictationCheck').onclick=()=>{const normalize=x=>x.replace(/[\s，。！？、,.!?；;：:]/g,'');el('dictationResult').textContent=normalize(el('dictationAnswer').value)===normalize(text)?'Chính xác!':'Chưa trùng với câu mẫu. Bạn hãy kiểm tra lại.'};
 el('dictationBack').onclick=()=>{page='chapter';chapter()};
}
function practiceCards(cards,q,score){
 page='cardsQuiz';
 let unique=[...new Map(cards.map(c=>[c.vi,c])).values()];
 if(unique.length<4){page='chapter';chapter();el('cardMessage').textContent='Cần ít nhất 4 thẻ có nghĩa khác nhau.';return}
 let target=unique[q%unique.length], alternatives=unique.filter(c=>c.vi!==target.vi).slice(0,3);
 let options=[target,...alternatives].sort((a,b)=>a.vi.localeCompare(b.vi,'vi'));
 main.innerHTML=`<h2>Luyện thẻ từ · ${q+1}/${unique.length}</h2><div class="hero"><div class="chinese">${esc(target.han)}</div><p>${esc(target.pin)}</p><button id="listenCard" class="pill">🔊 Nghe</button></div>${options.map((o,i)=>`<button class="row" data-option="${i}">${esc(o.vi)}</button>`).join('')}<div id="cardsFeedback"></div>`;
 el('listenCard').onclick=()=>speak(target.han);
 main.querySelectorAll('[data-option]').forEach(b=>b.onclick=()=>{main.querySelectorAll('[data-option]').forEach(x=>x.disabled=true);let ok=options[+b.dataset.option]===target;el('cardsFeedback').innerHTML=`<p>${ok?'Chính xác!':'Đáp án: '+esc(target.vi)}</p><button class="btn" id="cardsNext">${q+1===unique.length?'Xem kết quả':'Câu tiếp theo'}</button>`;el('cardsNext').onclick=()=>{let n=score+(ok?1:0);if(q+1<unique.length)practiceCards(unique,q+1,n);else{main.innerHTML=`<div class="hero"><h1>Đúng ${n}/${unique.length} câu</h1></div><button class="btn" id="backToChapter">Về bài học</button>`;el('backToChapter').onclick=()=>{page='chapter';chapter()}}}});
}
function vocabQuiz(question,score){
 page='vocabQuiz';
 const words=vocabulary[volume][chapterIndex];
 if(!words.length){page='chapter';chapter();return}
 const count=Math.min(5,words.length),target=words[question];
 let pool=[...words,...vocabulary[volume].flat(),...vocabulary.flat(2)];
 let options=[target];
 for(const candidate of pool){if(options.length>=4)break;if(!options.some(o=>o.vi===candidate.vi||o.han===candidate.han))options.push(candidate)}
 options.sort((a,b)=>a.vi.localeCompare(b.vi,'vi'));
 main.innerHTML=`<h2>Ôn từ vựng · ${question+1}/${count}</h2><p>Chọn một nghĩa tham khảo của từ.</p><div class="hero"><div class="chinese">${esc(target.han)}</div><p>${esc(target.pin)}</p><button class="pill" id="hearVocab">🔊 Nghe</button></div>${options.map((c,i)=>`<button class="row" data-vocab-option="${i}">${esc(c.vi)}</button>`).join('')}<div id="vocabFeedback"></div><p class="muted">Nghĩa có thể thay đổi theo ngữ cảnh. Hãy đối chiếu sách.</p>`;
 el('hearVocab').onclick=()=>speak(target.han);
 main.querySelectorAll('[data-vocab-option]').forEach(btn=>btn.onclick=()=>{main.querySelectorAll('[data-vocab-option]').forEach(x=>x.disabled=true);const ok=options[+btn.dataset.vocabOption]===target;el('vocabFeedback').innerHTML=`<p>${ok?'Chính xác!':'Nghĩa tham khảo: '+esc(target.vi)}</p><button class="btn" id="vocabNext">${question+1===count?'Xem kết quả':'Câu tiếp theo'}</button>`;el('vocabNext').onclick=()=>{const n=score+(ok?1:0);if(question+1<count)vocabQuiz(question+1,n);else{main.innerHTML=`<div class="hero"><h1>Đúng ${n}/${count} câu</h1></div><button class="btn" id="backVocab">Về bài học</button>`;el('backVocab').onclick=()=>{page='chapter';chapter()}}}});
}
function chapterQuiz(question,score){
 page='chapterQuiz';
 const book=curriculum[volume], targetIndex=(chapterIndex+question)%book.length, target=book[targetIndex];
 const others=book.filter((c,i)=>i!==targetIndex && c.vi!==target.vi);
 let seed=(targetIndex*7+volume*3)%others.length, options=[target];
 for(let i=0;options.length<4&&i<others.length;i++){const option=others[(seed+i)%others.length];if(!options.some(x=>x.vi===option.vi))options.push(option)}
 options.sort((a,b)=>((book.indexOf(a)*11+targetIndex*3)%book.length)-((book.indexOf(b)*11+targetIndex*3)%book.length));
 main.innerHTML=`<h2>Ôn tên bài · Câu ${question+1}/5</h2><p>Chọn nghĩa tiếng Việt của tên bài sau.</p><div class="hero"><div class="chinese">${esc(target.title)}</div><button class="pill" id="quizListen">🔊 Nghe</button></div>${options.map((c,i)=>`<button class="row" data-answer="${i}">${esc(c.vi)}</button>`).join('')}<div id="quizFeedback"></div>`;
 el('quizListen').onclick=()=>speak(target.title);
 main.querySelectorAll('[data-answer]').forEach(btn=>btn.onclick=()=>{
  main.querySelectorAll('[data-answer]').forEach(x=>x.disabled=true);
  const ok=options[+btn.dataset.answer]===target;
  el('quizFeedback').innerHTML=`<p>${ok?'Chính xác!':'Đáp án: '+esc(target.vi)}</p><button class="btn" id="nextQuestion">${question===4?'Xem kết quả':'Câu tiếp theo'}</button>`;
  el('nextQuestion').onclick=()=>{const nextScore=score+(ok?1:0);if(question<4)chapterQuiz(question+1,nextScore);else{main.innerHTML=`<div class="hero"><h1>Đúng ${nextScore}/5 câu</h1></div><button class="btn" id="retryTitles">Ôn lại</button><button class="btn alt" id="returnChapter">Quay về bài</button>`;el('retryTitles').onclick=()=>chapterQuiz(0,0);el('returnChapter').onclick=()=>{page='chapter';chapter()}}};
 });
}
let exerciseRenderToken=0, exerciseRowsState=[];
function openExercises(){
 page='exercise';back.hidden=false;
 const c=curriculum[volume][chapterIndex], idx=exerciseIndex[volume][chapterIndex];
 main.innerHTML=`<div class="hero"><small>QUYỂN ${volume+1} · BÀI ${c.number}</small><h1>Bài tập trong sách</h1><p>${esc(c.vi)} · ${esc(c.title)}</p></div>
 <div class="notice">Làm bài theo trang sách gốc. Chữ nhận dạng có thể sai, hãy đối chiếu ảnh. Các câu trả lời được lưu trên thiết bị và bạn tự đối chiếu đáp án.</div>
 <p class="muted">Bắt đầu gần phần luyện tập của bài. Dùng nút chuyển trang nếu cần xem trang trước hoặc sau.</p>
 <div id="bookStatus" class="notice">Đang tải trang sách…</div>
 <canvas id="bookcanvas" class="bookcanvas" aria-label="Trang bài tập gốc"></canvas>
 <div class="readerbar"><button class="pill" id="prevPage">‹ Trang trước</button><span id="bookPage"></span><button class="pill" id="nextPage">Trang sau ›</button></div>
 <h2>Trả lời theo trang</h2><p class="muted">Chọn câu gợi ý bên dưới hoặc thêm ô trả lời nếu trang có thêm câu.</p>
 <div id="exerciseRows"></div><button class="btn alt" id="addExerciseRow">＋ Thêm câu trả lời</button>
 <details><summary>Xem chữ nhận dạng của trang</summary><div id="exerciseOCR" class="ocr-text">Đang tải…</div></details>
 ${volume>=2?`<details id="keyPanel"><summary>Đáp án tham khảo trong sách</summary><p class="muted">Sách chỉ cung cấp đáp án cho một số bài tập. Xem số bài và số câu trong đáp án để đối chiếu.</p><div id="keyStatus" class="muted">Đang tải…</div><canvas id="keyCanvas" class="bookcanvas" aria-label="Trang đáp án tham khảo"></canvas><div class="readerbar"><button class="pill" id="prevKey">‹ Trang trước</button><span id="keyPage"></span><button class="pill" id="nextKey">Trang sau ›</button></div></details>`:'<p class="muted">Bản sách này không kèm phần đáp án tham khảo riêng.</p>'}
 <button class="btn alt" id="backFromExercises">Về bài học</button>`;
 currentPDFPage=idx.start;activePDF=null;
 function changeExercisePage(next){
  exerciseRenderToken++;el('addExerciseRow').disabled=true;exerciseRowsState=[];
  el('exerciseRows').textContent='Đang tải trang…';el('exerciseOCR').textContent='Đang tải…';
  currentPDFPage=next;renderBookPage();
 }
 el('prevPage').onclick=()=>{if(currentPDFPage>1)changeExercisePage(currentPDFPage-1)};
 el('nextPage').onclick=()=>{if(activePDF&&currentPDFPage<activePDF.numPages)changeExercisePage(currentPDFPage+1)};
 el('backFromExercises').onclick=()=>{page='chapter';chapter()};
 if(el('keyPanel'))initializeKeyViewer();
 el('addExerciseRow').onclick=()=>{if(!activePDF)return;const rows=exerciseRowsState;rows.push({prompt:'',answer:'',done:false});writeExerciseRows(rows);paintExerciseRows(rows)};
 if(!library){try{localStorage.setItem('page-'+volume+'-'+chapterIndex,'1')}catch{}return}
 pdfjsLib.GlobalWorkerOptions.workerSrc='vendor/pdf.worker.min.js';
 openLocalBook(c.pdf).then(pdf=>{
  if(page!=='exercise'||curriculum[volume][chapterIndex]!==c)return;
  activePDF=pdf;el('bookStatus').remove();return renderBookPage();
 }).catch(()=>{if(el('bookStatus'))el('bookStatus').textContent='Không tải được trang sách. Hãy kiểm tra kết nối và thử lại.'});
}
function initializeKeyViewer(){
 const book=volume+1, chapter=chapterIndex;
 const starts={3:[1,1,1,2,2,2,3,3,3,4],4:[1,1,2,2,3,3,3,4,4,5],5:[1,1,2,2,3,4,4,5,5,6,7,7,8],6:[1,1,2,2,3,4,4,5,5,6,6,7,8]};
 let keyPage=starts[book][chapter],keyPDF=null,keyTask=null,keyToken=0;
 async function drawKey(){
  if(!keyPDF||!el('keyCanvas'))return;
  const token=++keyToken,p=await keyPDF.getPage(keyPage);
  if(token!==keyToken||!el('keyCanvas'))return;
  const canvas=el('keyCanvas'),base=p.getViewport({scale:1}),width=Math.min(900,Math.max(320,Math.floor((canvas.parentElement.clientWidth||360)*1.5))),viewport=p.getViewport({scale:width/base.width});
  if(keyTask){const prior=keyTask;prior.cancel();try{await prior.promise}catch(_){}}
  if(token!==keyToken||!el('keyCanvas'))return;
  canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height);
  keyTask=p.render({canvasContext:canvas.getContext('2d'),viewport});
  try{await keyTask.promise}catch(e){if(e.name==='RenderingCancelledException')return;throw e}
  if(el('keyPage'))el('keyPage').textContent='Trang '+keyPage+' / '+keyPDF.numPages;
  if(el('prevKey'))el('prevKey').disabled=keyPage<=1;
  if(el('nextKey'))el('nextKey').disabled=keyPage>=keyPDF.numPages;
 }
 el('keyPanel').ontoggle=()=>{
  if(!el('keyPanel').open||keyPDF)return;
  openLocalBook('books/key-'+book+'.pdf').then(pdf=>{
   if(page!=='exercise'||volume+1!==book||chapterIndex!==chapter||!el('keyCanvas'))return;
   keyPDF=pdf;el('keyStatus').textContent='';return drawKey();
  }).catch(()=>{if(el('keyStatus'))el('keyStatus').textContent='Không tải được đáp án. Hãy thử lại.'});
 };
 el('prevKey').onclick=()=>{if(keyPage>1){keyPage--;drawKey()}};
 el('nextKey').onclick=()=>{if(keyPDF&&keyPage<keyPDF.numPages){keyPage++;drawKey()}};
}
function exerciseKey(){return 'hanngu-original-ex-'+volume+'-'+chapterIndex+'-'+currentPDFPage}
function readExerciseRows(){try{return JSON.parse(localStorage.getItem(exerciseKey())||'null')}catch(_){return null}}
function writeExerciseRows(rows){try{localStorage.setItem(exerciseKey(),JSON.stringify(rows))}catch(_){if(el('exerciseRows'))el('exerciseRows').insertAdjacentHTML('afterbegin','<p class="error">Không lưu được trên thiết bị.</p>')}}
function extractExerciseRows(text){
 const lines=text.split(/\r?\n/),rows=[];
 for(let i=0;i<lines.length;i++){
  const line=lines[i].trim();
  if(!/^[(（]\s*\d{1,2}\s*[)）]/.test(line)||line.length<5)continue;
  let prompt=line;
  if(i+1<lines.length && !/^[(（]\s*\d/.test(lines[i+1].trim()) && /[\u4e00-\u9fff]/.test(lines[i+1]) && lines[i+1].trim().length<100)prompt+=' '+lines[++i].trim();
  rows.push({prompt,answer:'',done:false});
 }
 return rows.length?rows:[{prompt:'',answer:'',done:false}];
}
function paintExerciseRows(rows){
 exerciseRowsState=rows;
 const area=el('exerciseRows');if(!area)return;el('addExerciseRow').disabled=false;
 area.innerHTML=rows.map((row,i)=>`<div class="card"><label for="prompt-${i}"><strong>Câu ${i+1}</strong> · sửa đề nếu chữ nhận dạng sai</label><textarea id="prompt-${i}" data-prompt="${i}" rows="2" placeholder="Nhập đề từ trang sách">${esc(row.prompt)}</textarea><label for="answer-${i}">Câu trả lời của bạn</label><textarea id="answer-${i}" data-answer-text="${i}" rows="2" placeholder="Nhập câu trả lời">${esc(row.answer)}</textarea><label class="exercise-done"><input type="checkbox" data-done="${i}" ${row.done?'checked':''}> Đã tự đối chiếu</label></div>`).join('');
 area.querySelectorAll('[data-prompt]').forEach(x=>x.oninput=()=>{rows[+x.dataset.prompt].prompt=x.value;writeExerciseRows(rows)});
 area.querySelectorAll('[data-answer-text]').forEach(x=>x.oninput=()=>{rows[+x.dataset.answerText].answer=x.value;writeExerciseRows(rows)});
 area.querySelectorAll('[data-done]').forEach(x=>x.onchange=()=>{rows[+x.dataset.done].done=x.checked;writeExerciseRows(rows)});
}
async function loadExercisePage(){
 const request=++exerciseRenderToken,v=volume,j=chapterIndex,p=currentPDFPage,target=el('exerciseOCR');
 if(!target)return;
 target.textContent='Đang tải…';exerciseRowsState=[];el('addExerciseRow').disabled=true;el('exerciseRows').textContent='Đang chuẩn bị câu hỏi…';
 try{
  const {reading:scanned,original}=await pageText(v,j,p);
  if(request!==exerciseRenderToken||page!=='exercise'||volume!==v||chapterIndex!==j||currentPDFPage!==p)return;
  let text=scanned;try{text=localStorage.getItem(ocrKey())??scanned}catch(_){}
  target.textContent=text||'Không nhận dạng được chữ ở trang này.';
  const rows=extractExerciseRows(text);paintExerciseRows(readExerciseRows()||(rows[0].prompt?rows:extractExerciseRows(original)));
 }catch(_){if(request===exerciseRenderToken&&page==='exercise'){target.textContent='Chưa tải được chữ nhận dạng.';paintExerciseRows(readExerciseRows()||[{prompt:'',answer:'',done:false}])}}
}
function lesson(){const l=lessons[index];main.innerHTML=`<div class="hero"><small>BÀI ${index+1} · QUYỂN ${volume+1}</small><h1>${esc(l[0])}</h1><div class="chinese">${esc(l[1])}</div><p class="pinyin">${esc(l[2])}</p><button class="pill" id="listen">🔊 Nghe câu mẫu</button></div><h2>Từ mới</h2>${l[4].map((w,i)=>`<div class="card word"><button class="iconbtn" data-speak="${i}" aria-label="Nghe">🔊</button><b>${esc(w[0])}</b><small>${esc(w[1])}</small><span>${esc(w[2])}</span></div>`).join('')}<div class="notice">${esc(l[3])}</div><div class="grid"><button class="btn" id="speaking">🎙 Luyện nói</button><button class="btn" id="writing">✍️ Luyện viết</button></div><button class="btn alt" id="quiz">Luyện tập 4 câu →</button>`;
 el('listen').onclick=()=>speak(l[1]);main.querySelectorAll('[data-speak]').forEach(b=>b.onclick=()=>speak(l[4][+b.dataset.speak][0]));el('speaking').onclick=()=>navigate('speak');el('writing').onclick=()=>{writingText=l[1];character=[...l[1]].find(ch=>strokeMap[ch])||'你';navigate('write')};el('quiz').onclick=()=>quiz(0,0)}
function quiz(q,score){const words=lessons[index][4];main.innerHTML=`<h2>Câu ${q+1}/4 · Chọn nghĩa đúng</h2><div class="hero"><div class="chinese">${esc(words[q][0])}</div><p>${esc(words[q][1])}</p></div>${[0,1,2,3].map(n=>(n+q+index+1)%4).map(i=>`<button class="row" data-answer="${i}">${esc(words[i][2])}</button>`).join('')}<div id="feedback"></div>`;
 main.querySelectorAll('[data-answer]').forEach(b=>b.onclick=()=>{main.querySelectorAll('[data-answer]').forEach(x=>x.disabled=true);let ok=+b.dataset.answer===q;el('feedback').innerHTML=`<p>${ok?'Chính xác!':'Đáp án đúng: '+esc(words[q][2])}</p><button class="btn" id="next">${q===3?'Xem kết quả':'Câu tiếp theo'}</button>`;el('next').onclick=()=>{let n=score+(ok?1:0);if(q<3)quiz(q+1,n);else{main.innerHTML=`<div class="hero"><h1>Đúng ${n}/4 câu 🎉</h1></div><button class="btn" id="retry">Làm lại</button><button class="btn alt" id="return">Quay lại bài học</button>`;el('retry').onclick=()=>quiz(0,0);el('return').onclick=()=>navigate('lesson')}}})}
function speaking(){const l=lessons[index];main.innerHTML=`<h2>🎙 Luyện nói</h2><div class="hero"><div class="chinese">${esc(l[1])}</div><p>${esc(l[2])}</p><button class="pill" id="listen">🔊 Nghe mẫu</button></div><p>Ghi âm câu nói của bạn rồi nghe lại để tự so sánh với câu mẫu.</p><button class="btn" id="record">Bắt đầu ghi âm</button><p id="recordStatus" class="muted"></p><audio id="playback" controls class="hidden"></audio><div class="notice">Bạn cần cho phép trình duyệt sử dụng micro. Bản ghi chỉ nằm trên thiết bị trong phiên học này.</div>`;
 el('listen').onclick=()=>speak(l[1]);el('record').onclick=async()=>{if(recorder?.state==='recording'){recorder.stop();return}try{if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error('Trình duyệt chưa hỗ trợ ghi âm.');stream=await navigator.mediaDevices.getUserMedia({audio:true});recorder=new MediaRecorder(stream);let chunks=[];recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};recorder.onstop=()=>{stream?.getTracks().forEach(t=>t.stop());stream=null;if(recordingURL)URL.revokeObjectURL(recordingURL);recordingURL=URL.createObjectURL(new Blob(chunks,{type:recorder.mimeType}));if(el('playback')){el('playback').src=recordingURL;el('playback').classList.remove('hidden');el('record').textContent='Ghi lại';el('recordStatus').textContent='Đã ghi xong. Nhấn phát để nghe lại.'}};recorder.start();el('record').textContent='■ Dừng ghi âm';el('recordStatus').textContent='Đang ghi âm…'}catch(e){el('recordStatus').textContent='Không mở được micro. '+e.message}}}
function drawWritingGrid(ctx){
 ctx.save();ctx.strokeStyle='#e2ebe5';ctx.lineWidth=1;ctx.lineCap='butt';ctx.setLineDash([5,5]);ctx.beginPath();ctx.moveTo(130,0);ctx.lineTo(130,260);ctx.moveTo(0,130);ctx.lineTo(260,130);ctx.stroke();ctx.restore();
}
function writing(){
 if(guideFrame)cancelAnimationFrame(guideFrame);guideFrame=0;
 const choices=[...new Set([...writingText].filter(c=>strokeMap[c]))];
 if(!choices.includes(character))character=choices[0]||'你';
 const missing=[...new Set([...writingText].filter(c=>/[一-鿿]/.test(c)&&!strokeMap[c]))];

 main.innerHTML=`<h2>✍️ Luyện viết chữ Hán</h2><p>Xem chữ được viết từng nét, rồi tự viết vào ô bên dưới.</p>
 <label for="writeText">Chọn chữ trong bài hoặc nhập chữ cần luyện</label>
 <div class="write-input"><input id="writeText" maxlength="40" value="${esc(writingText)}" placeholder="Nhập chữ Hán"><button class="pill" id="chooseText">Chọn</button></div>
 <div class="pillrow">${choices.map(c=>`<button class="pill ${c===character?'on':''}" data-char="${esc(c)}">${esc(c)}</button>`).join('')}</div>
 ${missing.length?'<p class="muted">Chưa có mẫu cho '+esc(missing.join(' · '))+'</p>':''}
 <div id="guideStatus"  class="muted" aria-live="polite">Đang hướng dẫn…</div>
 <div id="guide" aria-label="Hướng dẫn thứ tự nét"></div><div class="grid"><button class="btn" id="pauseGuide" disabled>Tạm dừng</button>
 <button class="btn alt" id="replay">▶ Xem lại cách viết</button></div>
 <h2>Đến lượt bạn</h2><p class="muted">Dùng ngón tay viết từng nét theo thứ tự đã xem.</p>
 <canvas id="drawing" width="260" height="260" aria-label="Ô tập viết"></canvas>
 <button class="btn" id="clear">Xóa và viết lại</button>`;
 main.querySelectorAll('[data-char]').forEach(b=>b.onclick=()=>{character=b.dataset.char;writing()});
 el('chooseText').onclick=()=>{const value=el('writeText').value.trim();if(![...value].some(c=>strokeMap[c])){el('guideStatus').textContent='Chưa có dữ liệu nét cho chữ này. Hãy thử chữ khác.';return}writingText=value;character=[...value].find(c=>strokeMap[c]);writing()};
 const guide=el('guide'),status=el('guideStatus'),replayButton=el('replay');
 let writer,version=0,paused=false;
 const pause=el('pauseGuide');
 const alive=()=>guide.isConnected;
 async function replay(){
  const id=++version;
  paused=false;pause.textContent='Tạm dừng';pause.disabled=false;
  replayButton.textContent='↻ Phát lại';
  await writer.hideCharacter({duration:0});
  for(let i=0;i<count;i++){
   if(!alive()||id!==version)return;
   status.textContent='Nét '+(i+1)+' / '+count;
   await writer.animateStroke(i);
   if(i+1<count)await new Promise(resolve=>setTimeout(resolve,220));
   while(paused&&alive()&&id===version)await new Promise(resolve=>setTimeout(resolve,80));
  }
  if(!alive()||id!==version)return;
  pause.disabled=true;
  status.textContent='Đã viết xong '+count+' nét. Đến lượt bạn!';
  replayButton.textContent='▶ Xem lại cách viết';
 }
 let count=0;
 async function loadGuide(){
  try{
   replayButton.disabled=true;
   const response=await fetch('hanzi/'+strokeMap[character]+'.json');
   if(!response.ok)throw Error();
   const group=await response.json();
   if(!alive())return;
   const data=group[character];count=data.strokes.length;
   writer=HanziWriter.create(guide,character,{width:260,height:260,padding:12,showCharacter:false,showOutline:true,outlineColor:'#e2eae6',strokeColor:'#103e35',strokeAnimationSpeed:0.85,charDataLoader:()=>data});
   replayButton.disabled=false;
   replayButton.onclick=()=>{writer.resumeAnimation();replay()};
   pause.onclick=()=>{paused=!paused;paused?writer.pauseAnimation():writer.resumeAnimation();pause.textContent=paused?'Tiếp tục':'Tạm dừng'};
   await replay();
  }catch(e){if(alive()){status.textContent='Không tải được nét chữ.';replayButton.disabled=false;replayButton.textContent='Thử lại';replayButton.onclick=loadGuide}}
 }
 const d=el('drawing'),ctx=d.getContext('2d');drawWritingGrid(ctx);ctx.lineWidth=5;ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='#126c58';let active=false;
 function point(e){let r=d.getBoundingClientRect();return [(e.clientX-r.left)*260/r.width,(e.clientY-r.top)*260/r.height]}
 d.onpointerdown=e=>{e.preventDefault();active=true;d.setPointerCapture(e.pointerId);ctx.beginPath();ctx.moveTo(...point(e))};
 d.onpointermove=e=>{if(active){ctx.lineTo(...point(e));ctx.stroke()}};
 d.onpointerup=d.onpointercancel=()=>{active=false};
 el('clear').onclick=()=>{ctx.clearRect(0,0,260,260);drawWritingGrid(ctx);ctx.lineWidth=5;ctx.strokeStyle='#126c58'};
 loadGuide();
}
function render(){document.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-current',b.dataset.page===(['write','video'].includes(page)?page:'home')?'page':'false'));if(page==='home')home();else if(page==='lesson')lesson();else if(page==='chapter')chapter();else if(page==='speak')speaking();else if(page==='write')writing();else video()}
Promise.all([fetch('lessons.json').then(r=>r.json()),fetch('hanzi/index.json').then(r=>r.json()),fetch('curriculum.json').then(r=>r.json()),fetch('vocabulary.json').then(r=>r.json()),fetch('exercise_index.json').then(r=>r.json())]).then(([l,data,c,v,e])=>{lessons=l;curriculum=c;vocabulary=v;exerciseIndex=e;strokeMap=data;try{const saved=Number(localStorage.getItem('last-volume'));if(c[saved])volume=saved}catch{}
 const params=new URLSearchParams(location.search),yt=params.get('youtube'),bv=params.get('bili'),dy=params.get('douyin');
 const url=yt&&/^[A-Za-z0-9_-]{11}$/.test(yt)?'https://youtu.be/'+yt:
  dy&&/^[0-9]{15,22}$/.test(dy)?'https://www.douyin.com/video/'+dy:
  bv&&/^BV[A-Za-z0-9]{10}$/.test(bv)?'https://www.bilibili.com/video/'+bv+'?p='+Math.max(1,parseInt(params.get('p'))||1):'';
 if(url){
  navigate('video');el('videoUrl').value=url;el('cinema').querySelector('form').requestSubmit()
 }else render()}).catch(()=>{main.textContent='Không tải được dữ liệu. Hãy kiểm tra kết nối và tải lại trang.'});
if('serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
