/* Omnia UI — v20261212a. Requires /omnia/app.js (OMN core). */

/* ---------- helpers ---------- */
function $(id){ return document.getElementById(id); }
function esc(s){ return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

/* ---------- Tree ---------- */
function renderTree(){
  var body = $('tree-body'); if(!body) return;
  var q = ($('tree-q')&&$('tree-q').value||'').toLowerCase();
  body.innerHTML = '';
  OMN.state.sections.forEach(function(sec){
    if(q && !sec.name.toLowerCase().includes(q)) return;
    var el = document.createElement('div');
    el.className = 'sec-item' + (OMN.state.curSection && OMN.state.curSection.id===sec.id ? ' active':'');
    el.innerHTML = '<span>'+sec.icon+'</span><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">'+esc(sec.name)+'</span>';
    el.onclick = function(){ selectSection(sec); };
    body.appendChild(el);
    if(OMN.state.curSection && OMN.state.curSection.id===sec.id){
      (sec.subs||[]).forEach(function(sub){
        var se = document.createElement('div');
        se.className = 'sub-item' + (OMN.state.curSub && OMN.state.curSub.id===sub.id ? ' active':'');
        var cnt = (sub.docs||[]).length;
        se.innerHTML = '<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">'+esc(sub.name)+'</span><span class="cnt">'+cnt+'</span>';
        se.onclick = function(e){ e.stopPropagation(); selectSub(sec, sub); };
        body.appendChild(se);
      });
      var aw = document.createElement('div');
      aw.className='sub-item'; aw.style.color='var(--accent)';
      aw.textContent = '+ Add group';
      aw.onclick = function(e){ e.stopPropagation(); addGroup(sec); };
      body.appendChild(aw);
    }
  });
}
function selectSection(sec){
  OMN.state.curSection = sec; OMN.state.curSub = null;
  $('crumb').textContent = 'Omnia';
  $('main-title').textContent = sec.name;
  renderTree(); renderMain();
}
function selectSub(sec, sub){
  OMN.state.curSection = sec; OMN.state.curSub = sub;
  $('crumb').textContent = sec.name;
  $('main-title').textContent = sub.name;
  renderTree(); renderMain();
}
function addGroup(sec){
  promptModal('New group in '+sec.name, 'Group name (e.g. “W3 — Ethics” or “MSD1 Part One”)', '', function(name){
    sec.subs = sec.subs || [];
    sec.subs.push({ id:'sub-'+Date.now()+'-'+Math.random().toString(36).slice(2,5), name:name, kind:'group', docs:[] });
    OMN.persistSections = OMN.persistSections || null; // noop guard
    persistSectionsUI();
    renderTree();
  });
}
function persistSectionsUI(){
  // sections live in core state; mirror-save via core (private persistSections is not exported, so re-use api directly)
  try{ localStorage.setItem('omnia:sections', JSON.stringify(OMN.state.sections)); }catch(e){}
  OMN.api('POST','/api/kv/set',{key:'omnia:sections', value:JSON.stringify(OMN.state.sections)}).catch(function(){});
}

/* ---------- Main body ---------- */
function renderMain(){
  var body = $('main-body'); if(!body) return;
  var sec = OMN.state.curSection;
  if(!sec){ body.innerHTML = '<div class="empty">Pick a section, or use the tree filter.</div>'; return; }
  var inSub = OMN.state.curSub;
  var docIds = inSub ? (inSub.docs||[]) : allSectionDocIds(sec);
  var docs = OMN.state.docs.filter(function(d){ return docIds.indexOf(d.docno)>=0; });
  var hdr = document.createElement('div');
  hdr.style.cssText='display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;';
  hdr.innerHTML = '<span style="font-size:12px;color:var(--muted);">'+(inSub?esc(inSub.name):esc(sec.name))+' · '+docs.length+' document'+(docs.length===1?'':'s')+'</span>';
  body.innerHTML = '';
  body.appendChild(hdr);
  if(!docs.length){
    body.innerHTML += '<div class="empty">No documents here yet. Use “+ Document” above to upload or paste.</div>';
  }
  docs.forEach(function(d){ body.appendChild(docRow(d)); });
}
function allSectionDocIds(sec){
  var ids = (sec.docs||[]).slice();
  (sec.subs||[]).forEach(function(sub){ ids = ids.concat(sub.docs||[]); });
  return ids;
}
function docRow(d){
  var el = document.createElement('div');
  el.className='doc-list-item';
  el.innerHTML = '<span class="docno">'+esc(d.docno)+'</span>'+
    '<span class="doc-t">'+esc(d.title)+'</span>'+
    '<span class="doctype-chip">'+esc(d.doctype||'Source')+'</span>'+
    (d.spoken?'<span title="Spoken version saved" style="flex-shrink:0;">🔊</span>':'')+
    (d.url?'<span title="Original stored" style="flex-shrink:0;">☁</span>':'');
  el.onclick = function(){ openReader(d); };
  return el;
}

/* ---------- Upload modal ---------- */
var uploadCtx = null;
function openUploadModal(){
  var sec = OMN.state.curSection; if(!sec){ OMN.toast('Pick a section first.'); return; }
  var target = OMN.state.curSub || {id:sec.id, name:sec.name, docs:sec.docs};
  var ov = modalBase('Upload to ' + target.name);
  ov.appendChild(label('File'));
  var zone = document.createElement('div');
  zone.className='upload-zone';
  zone.innerHTML='<div style="font-size:30px;">📄</div><div style="font-weight:600;">Drop file here or click to browse</div><div style="font-size:12px;color:var(--muted);">PDF, DOCX, TXT, MD, CSV</div>';
  var fi = document.createElement('input'); fi.type='file'; fi.style.display='none';
  fi.accept='.pdf,.docx,.txt,.md,.csv';
  zone.onclick=function(){ fi.click(); };
  zone.ondragover=function(e){ e.preventDefault(); zone.classList.add('drag'); };
  zone.ondragleave=function(){ zone.classList.remove('drag'); };
  zone.ondrop=function(e){ e.preventDefault(); zone.classList.remove('drag'); if(e.dataTransfer.files[0]) picked(e.dataTransfer.files[0]); };
  fi.onchange=function(){ if(this.files[0]) picked(this.files[0]); };
  function picked(file){
    uploadCtx = { file:file, target:target };
    zone.innerHTML='<div style="font-weight:600;">'+esc(file.name)+'</div><div style="font-size:12px;color:var(--muted);">'+(file.size/1024|0)+' KB · click to change</div>';
    zone.onclick=function(){ fi.click(); };
  }
  ov.appendChild(zone); ov.appendChild(fi);
  ov.appendChild(label('Doc type'));
  var sel = document.createElement('select'); sel.className='sel';
  ['Ess. Reading','Rec. Reading','Dataset','Source','Spec / Mark Scheme','Journal (mine)','Imported Chat'].forEach(function(t){
    var o=document.createElement('option'); o.value=t; o.textContent=t; sel.appendChild(o);
  });
  ov.appendChild(sel);
  var cb = document.createElement('label');
  cb.style.cssText='display:flex;gap:8px;align-items:center;font-size:13px;margin:12px 0;cursor:pointer;';
  cb.innerHTML='<input type="checkbox" id="ra-now"> <span>Produce read-aloud version immediately (extracts text on upload)</span>';
  ov.appendChild(cb);
  var row = document.createElement('div'); row.style.cssText='display:flex;gap:8px;justify-content:flex-end;margin-top:8px;';
  row.appendChild(cancelBtn(ov));
  var ok = document.createElement('button'); ok.className='btn primary'; ok.textContent='Upload';
  ok.onclick=function(){
    if(!uploadCtx){ OMN.toast('Choose a file first.'); return; }
    var readNow = $('ra-now') && $('ra-now').checked;
    ov.remove();
    var t = uploadCtx.target;
    var sec2 = OMN.state.curSection;
    OMN.upload(uploadCtx.file, t.id, { doctype: sel.value, readAloudNow: readNow, onCreated:function(doc){
      t.docs = t.docs || []; t.docs.push(doc.docno); persistSectionsUI();
    }});
  };
  row.appendChild(ok); ov.appendChild(row);
  document.body.appendChild(ov);
}
function pasteModal(){
  var sec = OMN.state.curSection; if(!sec){ OMN.toast('Pick a section first.'); return; }
  var target = OMN.state.curSub || {id:sec.id, name:sec.name, docs:sec.docs};
  var ov = modalBase('Paste text as a document');
  ov.appendChild(label('Title'));
  var ti = document.createElement('input'); ti.className='inp'; ov.appendChild(ti);
  ov.appendChild(label('Text (markdown fine)'));
  var ta = document.createElement('textarea'); ta.className='ta'; ta.style.minHeight='180px'; ov.appendChild(ta);
  var row = document.createElement('div'); row.style.cssText='display:flex;gap:8px;justify-content:flex-end;margin-top:8px;';
  row.appendChild(cancelBtn(ov));
  var ok = document.createElement('button'); ok.className='btn primary'; ok.textContent='Create';
  ok.onclick=function(){
    if(!ta.value.trim()){ OMN.toast('Paste some text first.'); return; }
    ov.remove();
    var fake = new File([ta.value], (ti.value.trim()||'pasted-note')+'.md', {type:'text/markdown'});
    OMN.upload(fake, target.id, { onCreated:function(doc){
      target.docs = target.docs||[]; target.docs.push(doc.docno); persistSectionsUI();
    }});
  };
  row.appendChild(ok); ov.appendChild(row);
  document.body.appendChild(ov);
}

/* ---------- Reader (centralised per-document view) ---------- */
function openReader(d){
  OMN.state.curDoc = d;
  var ov = $('doc-overlay'); var rd = $('reader');
  if(!ov||!rd) return;
  rd.innerHTML = '';
  // Header with BACK button
  var hh = document.createElement('div'); hh.className='reader-hdr';
  hh.style.cssText='display:flex;align-items:center;gap:10px;';
  hh.innerHTML = '<button class="btn small" id="reader-back">← Back</button>' +
    '<span class="docno">'+esc(d.docno)+'</span>' +
    '<span style="font-weight:700;font-size:14px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">'+esc(d.title)+'</span>' +
    '<button class="btn small" id="reader-dl">⬇ .md</button>' +
    '<button class="btn small" id="reader-close">✕ Close</button>';
  rd.appendChild(hh);
  // Tabs
  var tabs = document.createElement('div'); tabs.className='reader-tabs';
  var tabNames = ['Document','Notes & Journals','Summary','Details'];
  tabs.innerHTML = tabNames.map(function(t,i){ return '<div class="rtab'+(i===0?' active':'')+'" data-t="'+t+'">'+t+'</div>'; }).join('');
  rd.appendChild(tabs);
  var rbody = document.createElement('div'); rbody.className='reader-body'; rd.appendChild(rbody);
  function showTab(t){
    tabs.querySelectorAll('.rtab').forEach(function(x){ x.classList.toggle('active', x.getAttribute('data-t')===t); });
    rbody.innerHTML='';
    if(t==='Document') renderDocTab(rbody,d);
    else if(t==='Notes & Journals') renderNotesTab(rbody,d);
    else if(t==='Summary') renderSummaryTab(rbody,d);
    else renderDetailsTab(rbody,d);
  }
  tabs.querySelectorAll('.rtab').forEach(function(x){ x.onclick=function(){ showTab(x.getAttribute('data-t')); }; });
  $('reader-back').onclick = function(){ closeReader(); };
  $('reader-close').onclick = function(){ closeReader(); };
  $('reader-dl').onclick = function(){ downloadMd(d); };
  showTab('Document');
  ov.classList.add('open');
  rbody.scrollTop = 0;
}
function closeReader(){ $('doc-overlay').classList.remove('open'); OMN.state.curDoc=null; }
function renderDocTab(rbody,d){
  var bar = document.createElement('div');
  bar.style.cssText='display:flex;gap:6px;margin-bottom:18px;flex-wrap:wrap;';
  var speak = mkBtn('🔊 Read aloud','primary');
  speak.onclick=function(){ OMN.speak(d.docno); };
  var mk spokenVar = null; // placeholder removed
  bar.appendChild(speak);
  var openOrig = mkBtn('☁ Open original');
  openOrig.onclick=function(){ if(d.url) window.open(d.url,'_blank'); else OMN.toast('No stored original — it may still be uploading or failed.'); };
  bar.appendChild(openOrig);
  rbody.appendChild(bar);
  if(d.contentMd){
    var pre = document.createElement('div');
    pre.style.cssText='white-space:pre-wrap;font-size:14.5px;line-height:1.8;';
    pre.textContent = d.contentMd;
    rbody.appendChild(pre);
  } else if(d.url && /\.pdf$/i.test(d.url||'')){
    var f = document.createElement('iframe'); f.style.cssText='width:100%;height:70vh;border:1px solid var(--border);border-radius:8px;';
    f.src = d.url; rbody.appendChild(f);
  } else {
    var em = document.createElement('div'); em.className='empty';
    em.innerHTML = 'No extracted text yet.<br><span style="font-size:12px;">If this is a PDF, close and reopen the doc to retry extraction, or use “Open original”.</span>';
    rbody.appendChild(em);
  }
}
function renderNotesTab(rbody,d){
  rbody.appendChild(label('My notes on this document (auto-saves)'));
  var ta = document.createElement('textarea'); ta.className='ta'; ta.style.minHeight='220px'; ta.value = d.notes||'';
  ta.oninput = function(){ d.notes = ta.value; clearTimeout(ta._t); ta._t=setTimeout(function(){ OMN.persistDocs(); },1200); };
  rbody.appendChild(ta);
  var sub = document.createElement('div'); sub.style.cssText='font-size:11px;color:var(--muted);margin-top:6px;';
  sub.textContent='Unlimited journals: use “+ Document → Paste text” to create journal entries and link them below via docno.';
  rbody.appendChild(sub);
}
function renderSummaryTab(rbody,d){
  if(d.summary){
    rbody.innerHTML = '<div style="white-space:pre-wrap;font-size:14px;line-height:1.7;">'+esc(d.summary)+'</div>';
  } else {
    rbody.innerHTML = '<div class="empty">No AI summary yet.<br><span style="font-size:12px;">Summaries are generated from the extracted text — paste the doc into your assistant of choice and save the result here via “Paste as summary”.</span></div>';
  }
  var pb = mkBtn('Paste as summary');
  pb.onclick=function(){
    var t = prompt('Paste the AI summary (bullets, short points, signposts):');
    if(t && t.trim()){ d.summary = t.trim(); OMN.persistDocs(); OMN.toast('Summary saved ✓'); renderSummaryTab(rbody,d); }
  };
  rbody.appendChild(pb);
}
function renderDetailsTab(rbody,d){
  var g = document.createElement('div'); g.className='meta-grid';
  g.innerHTML = '<label>Title</label><input class="inp" id="dt" value="'+esc(d.title)+'">';
  g.innerHTML += '<label>Harvard ref</label><textarea class="ta" id="dh" style="min-height:52px;">'+esc(d.harvard||'')+'</textarea>';
  g.innerHTML += '<label>Doc type</label><input class="inp" id="dy" value="'+esc(d.doctype||'')+'">';
  g.innerHTML += '<label>Tags (comma-sep)</label><input class="inp" id="dg" value="'+esc((d.tags||[]).join(', '))+'">';
  g.innerHTML += '<label>Groups</label><input class="inp" id="dgr" value="'+esc((d.groups||[]).join(', '))+'">';
  g.innerHTML += '<label>Series</label><input class="inp" id="dsr" value="'+esc((d.series||[]).join(', '))+'">';
  g.innerHTML += '<label>Links (other docnos, comma-sep)</label><input class="inp" id="dlk" value="'+esc((d.links||[]).join(', '))+'">';
  g.innerHTML += '<label>Added</label><span style="padding-top:6px;font-size:13px;color:var(--muted);">'+esc((d.added||'').replace('T',' ').slice(0,16))+'</span>';
  rbody.appendChild(g);
  var sv = mkBtn('Save details','primary');
  sv.style.marginTop='10px';
  sv.onclick=function(){
    d.title = $('dt').value; d.harvard = $('dh').value; d.doctype = $('dy').value;
    d.tags = splitCsv($('dg').value); d.groups = splitCsv($('dgr').value); d.series = splitCsv($('dsr').value); d.links = splitCsv($('dlk').value);
    OMN.persistDocs('Saved ✓'); renderMain();
  };
  rbody.appendChild(sv);
  var del = mkBtn('Delete document','danger');
  del.style.marginTop='14px';
  del.onclick=function(){
    if(!confirm('Delete '+d.docno+' “'+d.title+'”? The stored original in R2 is kept; the doc is removed from Omnia.')) return;
    OMN.state.docs = OMN.state.docs.filter(function(x){ return x.docno!==d.docno; });
    OMN.state.sections.forEach(function(s){ s.docs=(s.docs||[]).filter(function(x){return x!==d.docno;}); (s.subs||[]).forEach(function(sub){ sub.docs=(sub.docs||[]).filter(function(x){return x!==d.docno;}); }); });
    OMN.persistDocs('Deleted'); persistSectionsUI(); closeReader(); renderTree(); renderMain();
  };
  rbody.appendChild(del);
}
function splitCsv(v){ return v.split(',').map(function(x){return x.trim();}).filter(Boolean); }

/* ---------- Read aloud: Web Speech, chunked; marks doc as spoken ---------- */
OMN.speak = function(docno){
  var d = OMN.state.docs.find(function(x){ return x.docno===docno; });
  if(!d){ OMN.toast('Not found: '+docno); return; }
  if(!('speechSynthesis' in window)){ OMN.err('This browser has no speech synthesis — read-aloud unavailable.'); return; }
  if(!d.contentMd){ OMN.info('No extracted text for '+docno+' yet — extraction happens on upload, or reopen the doc to retry.'); return; }
  var text = d.contentMd.replace(/\s+/g,' ').trim();
  var chunks = [];
  while(text.length){ chunks.push(text.slice(0,220)); text = text.slice(220); }
  var stopBtn = $('tts-stop');
  window.speechSynthesis.cancel();
  chunks.forEach(function(c){
    var u = new SpeechSynthesisUtterance(c);
    u.lang='en-GB'; u.rate=1.0;
    speechSynthesis.speak(u);
  });
  d.spoken = true; OMN.persistDocs();
  if(stopBtn){ stopBtn.style.display='inline-block'; stopBtn.onclick=function(){ window.speechSynthesis.cancel(); stopBtn.style.display='none'; }; }
  OMN.toast('Reading '+docno+' aloud — “■ Stop reading” to halt.');
};

/* ---------- Search (full text across extracted content, notes, titles) ---------- */
function runSearch(q){
  var body = $('main-body'); if(!body) return;
  body.innerHTML='';
  var ql=q.toLowerCase(); var hits=0;
  OMN.state.docs.forEach(function(d){
    var hay = [d.title, d.harvard, d.contentMd, d.notes, d.summary].join(' ').toLowerCase();
    if(hay.includes(ql)){
      hits++;
      var i = hay.indexOf(ql);
      var ex = hay.substring(Math.max(0,i-80), i+160).replace(/</g,'&lt;');
      var el=document.createElement('div'); el.className='search-hit';
      el.innerHTML='<b>'+esc(d.docno)+' — '+esc(d.title)+'</b><div class="ex">…'+ex+'…</div>';
      el.onclick=function(){ openReader(d); };
      body.appendChild(el);
    }
  });
  if(!hits) body.innerHTML='<div class="empty">No documents match “'+esc(q)+'”.</div>';
}

/* ---------- .md export with YAML front matter ---------- */
function frontMatter(d){
  var y = '---\n';
  y += 'docno: '+d.docno+'\n';
  y += 'title: "'+d.title.replace(/"/g,'\\"')+'"\n';
  y += 'doctype: '+(d.doctype||'Source')+'\n';
  y += 'harvard: "'+String(d.harvard||'').replace(/"/g,'\\"')+'"\n';
  y += 'added: '+d.added+'\n';
  if((d.tags||[]).length) y += 'tags: ['+(d.tags.join(', '))+']\n';
  if((d.groups||[]).length) y += 'groups: ['+(d.groups.join(', '))+']\n';
  if((d.series||[]).length) y += 'series: ['+(d.series.join(', '))+']\n';
  if((d.links||[]).length) y += 'links: ['+(d.links.join(', '))+']\n';
  y += '---\n\n';
  return y;
}
function downloadMd(d){
  var md = frontMatter(d) + '# '+d.title+'\n\n' + (d.harvard?('**Reference:** '+d.harvard+'\n\n'):'') +
    (d.summary?('## AI Summary\n'+d.summary+'\n\n'):'') +
    '## Content\n\n' + (d.contentMd||'(no extracted text)') + '\n\n## My Notes\n\n' + (d.notes||'');
  var blob = new Blob([md],{type:'text/markdown'});
  var a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=d.docno+' — '+safeName(d.title)+'.md'; a.click();
}
function safeName(s){ return String(s).replace(/[<>:"/\\|?*]/g,'-').slice(0,80); }

/* ---------- Modal helpers ---------- */
function modalBase(title){
  var ov=document.createElement('div');
  ov.className='overlay open';
  ov.style.alignItems='center'; ov.style.padding='20px';
  var bx=document.createElement('div');
  bx.style.cssText='background:var(--elev);border:1px solid var(--border);border-radius:12px;padding:20px 22px;width:min(440px,94vw);max-height:86vh;overflow-y:auto;';
  var h=document.createElement('h3'); h.textContent=title; h.style.cssText='margin:0 0 12px;font-size:15px;';
  bx.appendChild(h); ov.appendChild(bx); document.body.appendChild(ov);
  ov._bx = bx; return bx;
}
function cancelBtn(ov){
  var b=document.createElement('button'); b.className='btn'; b.textContent='Cancel';
  b.onclick=function(){ ov.closest('.overlay').remove(); }; return b;
}
function label(txt){ var l=document.createElement('div'); l.textContent=txt; l.style.cssText='font-size:11px;font-weight:700;text-transform:uppercase;color:var(--muted);margin:10px 0 4px;'; return l; }
function mkBtn(txt,cls){ var b=document.createElement('button'); b.className='btn '+(cls||''); b.textContent=txt; return b; }
function promptModal(title, lab, initial, onOk){
  var ov=document.createElement('div'); ov.className='overlay open'; ov.style.alignItems='center'; ov.style.padding='20px';
  var bx=document.createElement('div'); bx.style.cssText='background:var(--elev);border:1px solid var(--border);border-radius:12px;padding:20px 22px;width:min(400px,94vw);';
  bx.appendChild(label(lab));
  var ip=document.createElement('input'); ip.className='inp'; ip.value=initial||''; bx.appendChild(ip);
  var row=document.createElement('div'); row.style.cssText='display:flex;gap:8px;justify-content:flex-end;margin-top:12px;';
  row.appendChild(cancelBtn(bx));
  var ok=document.createElement('button'); ok.className='btn primary'; ok.textContent='Save';
  ok.onclick=function(){ var v=ip.value.trim(); if(!v){ ip.focus(); return; } ov.remove(); onOk(v); };
  ip.onkeydown=function(e){ if(e.key==='Enter') ok.click(); };
  row.appendChild(ok); bx.appendChild(row); ov.appendChild(bx); document.body.appendChild(ov);
  setTimeout(function(){ ip.focus(); },50);
}

/* ---------- Wiring ---------- */
document.addEventListener('DOMContentLoaded', function(){
  $('add-doc-btn').onclick = openUploadModal;
  $('paste-btn').onclick = pasteModal;
  $('add-sec-btn').onclick = function(){
    promptModal('New section','Section name','',function(n){
      OMN.state.sections.push({id:'sec-'+Date.now()+'-'+Math.random().toString(36).slice(2,5),name:n,icon:'📁',subs:[],docs:[]});
      persistSectionsUI(); renderTree();
    });
  };
  $('tree-q').oninput = renderTree;
  $('tts-stop').onclick = function(){ window.speechSynthesis && window.speechSynthesis.cancel(); this.style.display='none'; };
  $('doc-overlay').onclick = function(e){ if(e.target===this) closeReader(); };
  var es = document.createElement('button'); es.className='edit-toggle'; es.textContent='🔍'; es.title='Search all documents';
  es.onclick=function(){ var q=prompt('Search every document (titles, text, notes, summaries):'); if(q) runSearch(q); };
  es.style.left='16px'; es.style.right='auto';
  document.body.appendChild(es);
});
