/* Omnia extract v20261231d - attach + extract.
   Root cause fixed: every one of the 206 doc records was a link-only import from the
   VLE scrape (no r2Key, no stored bytes). So "Open original" pointed at learn.gold.ac.uk
   and "no stored file" showed for anything that never had a VLE link.
   Now: any doc can have a file attached from disk, it goes to R2, text is extracted,
   and a bulk drop matches many files to many docs at once. */

function fileSrc(d) {
  if (d.r2Key) return '/api/r2/file?key=' + encodeURIComponent(d.r2Key);
  if (d.url) return d.url;
  return null;
}

/* A doc is "backed" only when bytes live in R2 - a VLE url is not a file. */
function hasStoredFile(d) {
  return !!(d && d.r2Key);
}

var omnPdfJs = null;
function omnLoadPdfJs() {
  if (omnPdfJs) return omnPdfJs;
  omnPdfJs = new Promise(function (res, rej) {
    var s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    s.onload = function () {
      try {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        res(window.pdfjsLib);
      } catch (e) { rej(e); }
    };
    s.onerror = function () { rej(new Error('pdf.js CDN unreachable')); };
    document.head.appendChild(s);
  });
  return omnPdfJs;
}

function omnBytesToText(u8, name, mime) {
  name = String(name || '').toLowerCase();
  if (/\.(txt|md|markdown|csv)$/.test(name) || String(mime || '').indexOf('text/') === 0) {
    return Promise.resolve(new TextDecoder().decode(u8));
  }
  return omnLoadPdfJs().then(function (lib) {
    return lib.getDocument({ data: u8 }).promise.then(function (pdf) {
      var out = [];
      var chain = Promise.resolve();
      for (var p = 1; p <= pdf.numPages; p++) {
        (function (pg) {
          chain = chain.then(function () {
            return pdf.getPage(pg).then(function (page) {
              return page.getTextContent().then(function (tc) {
                tc.items.forEach(function (it) {
                  out.push(it.str);
                  out.push(it.hasEOL ? '\n' : ' ');
                });
                out.push('\n');
              });
            });
          });
        })(p);
      }
      return chain.then(function () {
        return out.join('').replace(/[ ]*\n/g, '\n').replace(/\n{3,}/g, '\n\n').replace(/[ ]{2,}/g, ' ').trim();
      });
    });
  });
}

/* ── attach one file to one doc ───────────────────────────────────────────── */
function attachFileToDoc(d, file, opts) {
  opts = opts || {};
  return new Promise(function (resolve) {
    var reader = new FileReader();
    reader.onload = function (e) {
      var b64 = String(e.target.result || '').split(',')[1];
      if (!b64) { resolve(false); return; }
      var safe = String(file.name || 'file').replace(/[^\w.\-() ]+/g, '_');
      var r2Key = 'omnia/' + d.docno + '/' + safe;
      OMN.info && OMN.info('Uploading ' + file.name + ' …');
      fetch('/api/r2/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: r2Key, content: b64, mimeType: file.type || '', fileName: file.name })
      })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (!res || !res.url) throw new Error((res && res.error) || 'upload failed');
          d.r2Key = r2Key;
          d.url = res.url;
          d.fileName = file.name;
          d.mimeType = file.type || d.mimeType || '';
          d.shared = false;
          OMN.persistDocs && OMN.persistDocs('Attached ' + file.name + ' to ' + d.docno + ' ✓');
          OMN.toast && OMN.toast('Attached ' + file.name + ' to ' + d.docno + ' ✓');
          var u8 = new Uint8Array(b64.length);
          var bin = atob(b64);
          for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
          return omnBytesToText(u8, file.name, file.type)
            .then(function (text) {
              if (text) {
                d.contentMd = text;
                OMN.persistDocs && OMN.persistDocs();
              }
              resolve(true);
              if (opts.onDone) opts.onDone(true);
            })
            .catch(function () { resolve(true); if (opts.onDone) opts.onDone(true); });
        })
        .catch(function (err) {
          OMN.err && OMN.err('Attach failed for ' + d.docno + ': ' + (err.message || err));
          resolve(false);
          if (opts.onDone) opts.onDone(false);
        });
    };
    reader.onerror = function () { resolve(false); };
    reader.readAsDataURL(file);
  });
}

/* ── pick a single file for the open doc ─────────────────────────────────── */
function attachPicker(d, rbody) {
  var inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.pdf,.txt,.md,.markdown,.csv,.docx,.doc,.rtf,.odt,.pptx,.xlsx';
  inp.style.display = 'none';
  document.body.appendChild(inp);
  inp.onchange = function () {
    var f = inp.files && inp.files[0];
    if (!f) { inp.remove(); return; }
    attachFileToDoc(d, f).then(function () {
      inp.remove();
      if (rbody) { rbody.innerHTML = ''; renderDocTab(rbody, d); }
    });
  };
  inp.click();
}

/* ── bulk: drop many files, match them to docs by filename or title ─────── */
function omnNormalise(s) {
  return String(s || '').toLowerCase()
    .replace(/\.[a-z0-9]{2,5}$/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function omnMatchDoc(fileName) {
  var docs = (OMN.state && OMN.state.docs) || [];
  var want = omnNormalise(fileName);
  var raw = String(fileName).toLowerCase();
  var i;
  for (i = 0; i < docs.length; i++) {
    if (omnNormalise(docs[i].fileName) === want) return docs[i];
  }
  for (i = 0; i < docs.length; i++) {
    if (String(docs[i].fileName || '').toLowerCase() === raw) return docs[i];
  }
  for (i = 0; i < docs.length; i++) {
    var t = omnNormalise(docs[i].title);
    if (t && (t === want || (want.length > 12 && t.indexOf(want) >= 0) || (t.length > 12 && want.indexOf(t) >= 0))) return docs[i];
  }
  return null;
}

function omnAttachMany(files, report) {
  files = Array.prototype.slice.call(files || []);
  var matched = 0, skipped = 0, done = 0;
  var chain = Promise.resolve();
  files.forEach(function (f) {
    chain = chain.then(function () {
      var d = omnMatchDoc(f.name);
      if (!d) { skipped++; return null; }
      matched++;
      return attachFileToDoc(d, f).then(function () {
        done++;
        if (report) report(done, matched, skipped);
      });
    });
  });
  return chain.then(function () {
    if (report) report(done, matched, skipped);
    return { matched: matched, skipped: skipped, done: done };
  });
}

/* a drop zone for the shell */
function omnMountDropZone(host) {
  if (!host) return;
  var zone = document.createElement('div');
  zone.style.cssText = 'border:2px dashed var(--border);border-radius:10px;padding:14px 18px;margin-bottom:14px;'
    + 'font-size:12.5px;color:var(--muted);background:var(--elev);';
  zone.innerHTML = '<b style="color:var(--fg);">Drop files here</b> to attach them to matching documents '
    + '(matches by filename or title). Or <span style="text-decoration:underline;cursor:pointer;color:var(--accent);">choose files</span>.';
  var inp = document.createElement('input');
  inp.type = 'file'; inp.multiple = true; inp.style.display = 'none';
  document.body.appendChild(inp);
  inp.onchange = function () { omnAttachMany(inp.files); };
  zone.querySelector('span').onclick = function () { inp.click(); };
  zone.ondragover = function (e) { e.preventDefault(); zone.style.borderColor = 'var(--accent)'; };
  zone.ondragleave = function () { zone.style.borderColor = 'var(--border)'; };
  zone.ondrop = function (e) {
    e.preventDefault();
    zone.style.borderColor = 'var(--border)';
    omnAttachMany(e.dataTransfer.files);
  };
  host.appendChild(zone);
}

/* ── the Document tab ────────────────────────────────────────────────────── */
function renderDocTab(rbody, d) {
  var bar = document.createElement('div');
  bar.style.cssText = 'display:flex;gap:6px;margin-bottom:18px;flex-wrap:wrap;';

  var speak = mkBtn('🔊 Read aloud', 'primary');
  speak.onclick = function () { OMN.speak(d.docno); };
  bar.appendChild(speak);

  if (hasStoredFile(d)) {
    var openOrig = mkBtn('☁ Open file');
    openOrig.onclick = function () { window.open(fileSrc(d), '_blank'); };
    bar.appendChild(openOrig);
  } else if (d.url) {
    var openVle = mkBtn('↗ Open on the VLE');
    openVle.title = 'Opens ' + d.url;
    openVle.onclick = function () { window.open(d.url, '_blank'); };
    bar.appendChild(openVle);
  }

  var attach = mkBtn((hasStoredFile(d) ? '⟳ Replace file' : '📎 Attach the file'), hasStoredFile(d) ? '' : 'primary');
  attach.onclick = function () { attachPicker(d, rbody); };
  bar.appendChild(attach);

  rbody.appendChild(bar);

  if (d.contentMd) {
    var pre = document.createElement('div');
    pre.style.cssText = 'white-space:pre-wrap;font-size:14.5px;line-height:1.8;';
    pre.textContent = d.contentMd;
    rbody.appendChild(pre);
    return;
  }

  if (hasStoredFile(d)) {
    var isPdf = /\.pdf$/i.test(String(d.fileName || '')) || String(d.mimeType || '').indexOf('pdf') >= 0;
    if (isPdf) {
      var f = document.createElement('iframe');
      f.style.cssText = 'width:100%;height:68vh;border:1px solid var(--border);border-radius:8px;background:#fff;';
      f.src = fileSrc(d);
      rbody.appendChild(f);
    }
    var exBar = document.createElement('div');
    exBar.style.cssText = 'margin-top:12px;';
    var exBtn = mkBtn('⚙ Extract text now (enables read aloud + search)', 'primary');
    exBtn.onclick = function () { extractNow(d, rbody); };
    exBar.appendChild(exBtn);
    rbody.appendChild(exBar);
    if (!isPdf) {
      var hint0 = document.createElement('div');
      hint0.className = 'empty';
      hint0.innerHTML = 'Text not extracted yet.';
      rbody.appendChild(hint0);
    }
    return;
  }

  /* nothing in R2 and no readable text: explain, and offer the two real routes */
  var em = document.createElement('div');
  em.className = 'empty';
  em.innerHTML = 'No file has been stored for this document yet. It came in from the VLE as a '
    + 'reference only (code, title, and a link), so there are no bytes here to show.<br>'
    + '<span style="font-size:12px;">Use <b>Attach the file</b> above to pick the PDF, or drop a batch of '
    + 'files into the tree panel to attach them all at once.</span>';
  rbody.appendChild(em);
}

function extractNow(d, rbody) {
  var src = fileSrc(d);
  if (!src) { OMN.toast('No stored file for this document.'); return; }
  OMN.info('Extracting text from "' + d.title + '" - one moment.');
  fetch(src, { credentials: 'include' })
    .then(function (r) {
      if (!r.ok) throw new Error('server returned ' + r.status);
      return r.arrayBuffer();
    })
    .then(function (buf) {
      return omnBytesToText(new Uint8Array(buf), d.fileName, d.mimeType);
    })
    .then(function (text) {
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
    .catch(function (e) {
      OMN.err('Extraction failed for ' + d.docno + ': ' + (e.message || e) + '. Use "Attach the file" to store the file here first.');
    });
}
