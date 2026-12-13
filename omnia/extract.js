/* Omnia extract v20261213c - on-demand text extraction from stored files (R2/VLE).
   Overrides renderDocTab from ui.js (loaded after it, so it wins at call time). */

function fileSrc(d){
  if (d.url) return d.url;
  if (d.r2Key) return '/api/r2/file?key=' + encodeURIComponent(d.r2Key);
  return null;
}

var omnPdfJs = null;
function omnLoadPdfJs(){
  if (omnPdfJs) return omnPdfJs;
  omnPdfJs = new Promise(function(res, rej){
    var s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    s.onload = function(){
      try {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        res(window.pdfjsLib);
      } catch(e){ rej(e); }
    };
    s.onerror = function(){ rej(new Error('pdf.js CDN unreachable')); };
    document.head.appendChild(s);
  });
  return omnPdfJs;
}

function extractNow(d, rbody){
  var src = fileSrc(d);
  if (!src) { OMN.toast('No stored file for this document - it may be a link-only entry.'); return; }
  OMN.info('Extracting text from "' + d.title + '" - one moment…');
  fetch(src, { credentials: 'include' })
    .then(function(r){
      if (!r.ok) throw new Error('server returned ' + r.status);
      return r.arrayBuffer();
    })
    .then(function(buf){
      var u8 = new Uint8Array(buf);
      var name = String(d.fileName || '').toLowerCase();
      var mime = String(d.mimeType || '');
      if (/\.(txt|md|csv)$/.test(name) || mime.indexOf('text/') === 0) {
        return new TextDecoder().decode(u8);
      }
      return omnLoadPdfJs().then(function(lib){
        return lib.getDocument({ data: u8 }).promise.then(function(pdf){
          var out = [];
          var chain = Promise.resolve();
          for (var p = 1; p <= pdf.numPages; p++) {
            (function(pg){
              chain = chain.then(function(){
                return pdf.getPage(pg).then(function(page){
                  return page.getTextContent().then(function(tc){
                    tc.items.forEach(function(it){
                      out.push(it.str);
                      if (it.hasEOL) out.push('\n');
                      else out.push(' ');
                    });
                    out.push('\n');
                  });
                });
              });
            })(p);
          }
          return chain.then(function(){
            return out.join('').replace(/[ ]*\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/[ ]{2,}/g, ' ').trim();
          });
        });
      });
    })
    .then(function(text){
      if (!text) {
        OMN.info('No text layer found in "' + d.title + '" - it may be a scanned file (needs OCR, not wired yet) or an image/recording.');
        return;
      }
      d.contentMd = text;
      d.spoken = false;
      OMN.persistDocs();
      OMN.toast('Text extracted for ' + d.docno + ' - Read aloud and search now work ✓');
      if (rbody) { rbody.innerHTML = ''; renderDocTab(rbody, d); }
    })
    .catch(function(e){
      OMN.err('Extraction failed for ' + d.docno + ': ' + (e.message || e) + '. If this file was stored under the old Study Hub, it may need re-uploading via + Document.');
    });
}

function renderDocTab(rbody, d){
  var bar = document.createElement('div');
  bar.style.cssText = 'display:flex;gap:6px;margin-bottom:18px;flex-wrap:wrap;';
  var speak = mkBtn('🔊 Read aloud', 'primary');
  speak.onclick = function(){ OMN.speak(d.docno); };
  bar.appendChild(speak);
  var src = fileSrc(d);
  var openOrig = mkBtn('☁ Open original');
  openOrig.onclick = function(){
    if (src) window.open(src, '_blank');
    else OMN.toast('No stored file behind this entry.');
  };
  bar.appendChild(openOrig);
  rbody.appendChild(bar);

  if (d.contentMd) {
    var pre = document.createElement('div');
    pre.style.cssText = 'white-space:pre-wrap;font-size:14.5px;line-height:1.8;';
    pre.textContent = d.contentMd;
    rbody.appendChild(pre);
    return;
  }

  var isPdf = /\.pdf$/i.test(String(d.fileName || '')) || /\.pdf/i.test(String(d.r2Key || '')) || String(d.mimeType || '').indexOf('pdf') >= 0;
  if (src && isPdf) {
    var f = document.createElement('iframe');
    f.style.cssText = 'width:100%;height:68vh;border:1px solid var(--border);border-radius:8px;background:#fff;';
    f.src = src;
    rbody.appendChild(f);
    var exBar = document.createElement('div');
    exBar.style.cssText = 'margin-top:12px;';
    var exBtn = mkBtn('⚙ Extract text now (enables read aloud + search)', 'primary');
    exBtn.onclick = function(){ extractNow(d, rbody); };
    exBar.appendChild(exBtn);
    rbody.appendChild(exBar);
    return;
  }

  if (src) {
    var exBar2 = document.createElement('div');
    var exBtn2 = mkBtn('⚙ Extract text now', 'primary');
    exBtn2.onclick = function(){ extractNow(d, rbody); };
    exBar2.appendChild(exBtn2);
    rbody.appendChild(exBar2);
    var hint = document.createElement('div');
    hint.className = 'empty';
    hint.innerHTML = 'Text not extracted yet.<br><span style="font-size:12px;">Extraction runs on this device and then works forever for this doc.</span>';
    rbody.appendChild(hint);
    return;
  }

  var em = document.createElement('div');
  em.className = 'empty';
  em.innerHTML = 'No stored file behind this entry — it was a link-only or metadata-only import.<br><span style="font-size:12px;">Use “+ Document” to re-upload the file and it will slot in with full read-aloud support.</span>';
  rbody.appendChild(em);
}
