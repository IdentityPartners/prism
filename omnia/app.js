/* Omnia core — v20261212b. Light theme. Docs-first rebuild of Study Hub + Knowledge Base. */
var OMN = (function(){
'use strict';
var WORKER = 'https://prism.identitypartners.uk';
var K = { docs:'omnia:docs', sections:'omnia:sections', counter:'omnia:counter' };
var state = { sections:[], docs:[], curSection:null, curDoc:null, cacheKey:null };

/* ---------- API layer: same-origin first, worker fallback, NEVER silent ---------- */
function api(method, path, body){
  var opts = { method: method, headers:{'Content-Type':'application/json'} };
  if (body) opts.body = JSON.stringify(body);
  var trySame = fetch(path, opts).then(ok);
  return trySame.catch(function(){
    return fetch(WORKER + path, opts).then(ok).catch(function(e){
      err('Could not reach the Prism API (' + path + ') — ' + (e.message||'network error') + '. Changes stay on this device and will sync when the connection returns.');
      throw e;
    });
  });
  function ok(r){
    var ct = r.headers.get('content-type')||'';
    if(!ct.includes('application/json')){
      err('Prism API returned a non-JSON response for ' + path + ' — the worker may need redeploying at ' + WORKER + '.');
      throw new Error('non-JSON response');
    }
    return r.json();
  }
}
function err(msg){ showBanner('err-banner', msg); }
function info(msg){ showBanner('info-banner', msg); }
function showBanner(id, msg){
  var b = document.getElementById(id); if(!b) return;
  b.textContent = msg; b.classList.add('show');
  clearTimeout(b._t); b._t = setTimeout(function(){ b.classList.remove('show'); }, 9000);
}
function toast(msg){
  var t = document.getElementById('toast'); if(!t) return;
  t.textContent = msg; t.style.display='block';
  clearTimeout(t._t); t._t = setTimeout(function(){ t.style.display='none'; }, 2600);
}

/* ---------- Local persistence (works fully offline; KV sync is additive) ---------- */
function saveLocal(){
  try{
    localStorage.setItem(K.docs, JSON.stringify(state.docs));
    localStorage.setItem(K.sections, JSON.stringify(state.sections));
  }catch(e){ err('localStorage full — docs with big content cannot be cached offline.'); }
}
function loadLocal(){
  try{
    state.docs = JSON.parse(localStorage.getItem(K.docs)||'[]');
    state.sections = JSON.parse(localStorage.getItem(K.sections)||'null') || null;
  }catch(e){ state.docs=[]; state.sections=null; }
}

/* ---------- Defaults (built once, then yours to edit/delete — breathable) ---------- */
function uid(pfx){ return pfx+'-'+Date.now()+'-'+Math.random().toString(36).slice(2,5); }
function defaultSections(){
  function grp(name){ return {id:uid('sub'), name:name, kind:'group', docs:[]}; }
  function sec(name, icon, subs){ return { id:uid('sec'), name:name, icon:icon, subs:subs, docs:[] }; }
  return [
    sec('Methodology','✅🔬'[1]||'🔬',[grp('Taught'),grp('Reflections'),grp('Research Proposal'),grp('Spec, examples, mark scheme')]),
    sec('Quantitative Research Methods','📊',[grp('Taught'),grp('MSD1 Part One — Literature Review'),grp('MSD1 Part Two — Content Analysis'),grp('MSD1 Spec, examples, mark scheme')]),
    sec('Dissertation','🎓',[grp('Planning'),grp('Abstract'),grp('Literature Review'),grp('Appendices / Data Sets')]),
    sec('SJ conceptual work','🧠',[grp('EVP'),grp('Allocated Alienation'),grp('Zemiagenesis / Zemiogenesis / Zemiosynthesis')]),
    sec('PhD','📖',[grp('Planning'),grp('Resources')]),
    sec('Imported chats','💬',[])
  ];
}

/* ---------- Boot ---------- */
function boot(){
  loadLocal();
  api('GET','/api/kv/get?key='+encodeURIComponent(K.sections)+'&t='+Date.now())
    .then(function(d){ if(d && d.value){ try{ state.sections = JSON.parse(d.value); }catch(e){} } })
    .catch(function(){})
    .then(function(){
      api('GET','/api/kv/get?key='+encodeURIComponent(K.docs)+'&t='+Date.now())
        .then(function(d){ if(d && d.value){ try{ var remote = JSON.parse(d.value); if(remote.length >= state.docs.length) state.docs = remote; }catch(e){} } })
        .catch(function(){})
        .then(function(){
          if(!state.sections || !state.sections.length){ state.sections = defaultSections(); persistSections(); }
          renderTree(); renderMain();
          info(state.docs.length + ' documents loaded.');
        });
    });
}
function persistSections(){ saveLocal(); api('POST','/api/kv/set',{key:K.sections,value:JSON.stringify(state.sections)}).catch(function(){}); }
function persistDocs(msg){ saveLocal(); api('POST','/api/kv/set',{key:K.docs,value:JSON.stringify(state.docs)}).catch(function(){}); if(msg) toast(msg); }

/* ---------- Doc numbers ---------- */
function nextDocno(){
  var n = 1;
  state.docs.forEach(function(d){ if(d.docno){ var m=/OMN-(\d+)/.exec(d.docno); if(m) n=Math.max(n,parseInt(m[1],10)+1); } });
  return 'OMN-' + String(n).padStart(3,'0');
}

/* ---------- Harvard auto-populate (authorless format; edit after) ---------- */
function harvardFrom(fileName, isWeb, url){
  var base = String(fileName||'Untitled').replace(/\.[^.]+$/,'').replace(/[_.]+/g,' ');
  var yr = new Date().getFullYear();
  if(isWeb && url){ try{ var h=new URL(url).hostname.replace(/^www\./,''); return base+' ('+yr+') Available at: '+url+' (Accessed: '+new Date().toLocaleDateString('en-GB')+')'; }catch(e){} }
  return base+' ('+yr+')';
}

/* ---------- Upload ---------- */
function upload(file, sectionId, opts){
  opts = opts || {};
  var docno = nextDocno();
  var doctype = opts.doctype || 'Source';
  var doc = {
    docno: docno, title: opts.title || file.name || 'Untitled', doctype: doctype,
    harvard: opts.harvard || harvardFrom(file.name||docno, false, null),
    tags: [], groups: [], series: [], links: [],
    section: sectionId, added: new Date().toISOString(),
    fileName: file.name, mimeType: file.type || guessMime(file.name),
    url: null, contentMd: null, notes: '', summary: null, spoken: false
  };
  state.docs.push(doc); persistDocs('Stored '+docno+' locally');
  if(typeof renderMain==='function') renderMain();
  var reader = new FileReader();
  reader.onload = function(e){
    var b64 = (e.target.result||'').split(',')[1];
    var r2Key = 'omnia/' + docno + '/' + (file.name||'file');
    doc._b64 = b64;
    api('POST','/api/r2/upload',{key:r2Key,content:b64,mimeType:doc.mimeType,fileName:file.name})
      .then(function(d){ if(d && d.url){ doc.url=d.url; doc.r2Key=r2Key; persistDocs('Uploaded '+docno+' ✓'); }
        else err('Upload of '+file.name+' failed: '+(d&&d.error||'unknown')+'. The file is kept locally; retry by reopening the doc.'); })
      .catch(function(){})
      .then(function(){ return extractText(doc, b64); })
      .then(function(text){
        if(text){ doc.contentMd = text; persistDocs();
          info('Extracted text from '+file.name+' — read-aloud and search now available for '+docno+'.');
          if(opts.readAloudNow){ OMN.speak(doc.docno); }
        } else {
          info('No text layer could be extracted from '+file.name+' — scanned PDFs need OCR, which is not wired yet.');
        }
      });
  };
  reader.readAsDataURL(file);
}
function guessMime(n){
  var e=(String(n).split('.').pop()||'').toLowerCase();
  return {pdf:'application/pdf',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',txt:'text/plain',md:'text/markdown',csv:'text/csv'}[e]||'application/octet-stream';
}
/* pdf.js text extraction (loaded lazily from CDN; txt/md read inline) */
var pdfjsReady = null;
function loadPdfJs(){
  if(pdfjsReady) return pdfjsReady;
  pdfjsReady = new Promise(function(res,rej){
    var s=document.createElement('script');
    s.src='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    s.onload=function(){ try{ window.pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'; res(window.pdfjsLib); }catch(e){ rej(e); } };
    s.onerror=function(){ rej(new Error('pdf.js CDN unreachable')); };
    document.head.appendChild(s);
  });
  return pdfjsReady;
}
function extractText(doc, b64){
  if(!b64) return Promise.resolve(null);
  var mime = doc.mimeType||'';
  if(mime==='text/plain'||mime==='text/markdown'||/\.(txt|md)$/i.test(doc.fileName||'')){
    try{ return Promise.resolve(decodeURIComponent(escape(atob(b64)))); }catch(e){ return Promise.resolve(null); }
  }
  if(mime!=='application/pdf'&&!/\.pdf$/i.test(doc.fileName||'')) return Promise.resolve(null);
  return loadPdfJs().then(function(lib){
    var bin = atob(b64); var u8 = new Uint8Array(bin.length);
    for(var i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i);
    return lib.getDocument({data:u8}).promise.then(function(pdf){
      var out=[]; var pages=Math.min(pdf.numPages,120);
      var chain=Promise.resolve();
      for(var p=1;p<=pages;p++){ (function(pg){ chain = chain.then(function(){
        return pdf.getPage(pg).then(function(page){
          return page.getTextContent().then(function(tc){
            var last=null, line='';
            tc.items.forEach(function(it){
              if(last!==null && Math.abs(it.transform[5]-last)>2){ out.push(line); line=''; }
              line += it.str; if(it.str&&it.hasEEOL){} if(it.hasEOL){ out.push(line); line=''; }
              last = it.transform[5];
            });
            if(line) out.push(line); out.push('');
          });
        });
      }); })(p); }
      return chain.then(function(){ return out.join('\n').replace(/\n{3,}/g,'\n\n').trim()||null; });
    });
  }).catch(function(e){ info('PDF text extraction unavailable ('+e.message+').'); return null; });
}

/* ---------- Import from old Study Hub ---------- */
function importLegacy(){
  try{
    var mods = JSON.parse(localStorage.getItem('study:modules')||'[]');
    var imp=[];
    mods.forEach(function(m){ (m.weeks||[]).forEach(function(w){ (w.resources||[]).forEach(function(r){
      var d={ docno:nextDocno(), title:r.title||'Imported resource', doctype:'Source',
        harvard:harvardFrom(String(r.title||'imported'), !!r.url, r.url),
        tags:['imported','study-hub'], groups:[], series:[], links:[],
        section:'secImported', added:new Date().toISOString(),
        fileName:r.title||null, mimeType:null, url:r.url||null, r2Key:r.r2Key||null,
        contentMd:r.content||null, notes:'', summary:null, spoken:false };
      imp.push(d); }); }); });
    if(!imp.length){ toast('Nothing to import from Study Hub.'); return; }
    var secs=state.sections;
    if(!secs.some(function(s){return s.id==='secImported';})) secs.push({id:'secImported',name:'Imported from Study Hub',icon:'📦',subs:[],docs:[]});
    state.docs = state.docs.concat(imp); persistDocs('Imported '+imp.length+' docs');
    persistSections(); renderTree(); renderMain();
    toast('Imported '+imp.length+' documents from Study Hub ✓');
  }catch(e){ err('Import failed: '+e.message); }
}

return { state:state, boot:boot, upload:upload, importLegacy:importLegacy,
  err:err, info:info, toast:toast, api:api, persistDocs:persistDocs,
  cacheCheck:function(key){ state.cacheKey=key; try{ if(localStorage.getItem('omnia:cache')!==key){ localStorage.setItem('omnia:cache',key); } }catch(e){} } };
})();
OMN.boot();
