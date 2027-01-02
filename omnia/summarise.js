/* Omnia summarise v20270102a - AI summary on demand.
   Overrides renderSummaryTab() from ui.js (this file is loaded last, so it wins).
   Calls POST /api/chat with a custom system prompt. Nothing is saved to the chat
   threads or memory: the request passes a threadId of 'omnia-summary-<docno>'.

   Controls: Short / Medium / Long length, Bullets / Prose / Mixed shape,
   an optional free-text "extra instructions" box, and a Summarise button.
   Blank extra instructions => the model is told to use its own judgement. */

function sumNoSessionId(docno) {
  return 'omnia-summary-' + docno;
}

var SUM_WORKER = 'https://prism.identitypartners.uk';

function sumPost(path, payload) {
  var opts = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) };
  return fetch(path, opts).then(function (r) {
    return r.json().then(function (j) {
      if (!r.ok) throw new Error((j && j.error) || ('server returned ' + r.status));
      return j;
    });
  }).catch(function (e) {
    if (String(e.message || '').indexOf('Failed to fetch') < 0) throw e;
    return fetch(SUM_WORKER + path, opts).then(function (r) { return r.json(); });
  });
}

function sumPrompt(length, style, extra) {
  var words = { short: 'about 100-150 words', medium: 'about 350-450 words', long: 'about 700-900 words' };
  var shape = {
    bullets: 'Use bullet points only, one idea per bullet, no prose paragraphs.',
    prose: 'Write in continuous prose paragraphs, no bullet points.',
    mixed: 'Use a mix: a short prose summary, then bullet points for the key points.'
  };
  var p = 'You are summarising a document for a sociologist. Summary of the following document. '
    + 'Length: ' + (words[length] || words.medium) + '. '
    + (shape[style] || shape.bullets) + ' '
    + 'Do not add opinions or commentary beyond the document. Do not invent content. '
    + 'Output only the summary itself. No hashtags, no signature, no contact details, no footer, no preamble, and no closing remarks. ';
  if (extra && extra.trim()) {
    p += 'Extra instructions from the reader (follow these above all): ' + extra.trim();
  } else {
    p += 'Use your own judgement about what matters most in this document.';
  }
  return p;
}

function renderSummaryTab(rbody, d) {
  rbody.innerHTML = '';

  var wrap = document.createElement('div');

  /* --- existing summary, if any --- */
  if (d.summary) {
    var pv = document.createElement('div');
    pv.style.cssText = 'white-space:pre-wrap;font-size:14px;line-height:1.7;margin-bottom:18px;'
      + 'padding:14px 16px;border:1px solid var(--border);border-radius:9px;background:var(--elev);';
    pv.textContent = d.summary;
    wrap.appendChild(pv);
  }

  /* --- controls --- */
  var bar = document.createElement('div');
  bar.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;margin-bottom:14px;';

  function labelled(label, el) {
    var g = document.createElement('div');
    g.style.cssText = 'display:flex;flex-direction:column;gap:3px;';
    var l = document.createElement('span');
    l.textContent = label;
    l.style.cssText = 'font-size:11px;color:var(--muted);font-weight:600;';
    g.appendChild(l); g.appendChild(el);
    return g;
  }

  function select(opts, val) {
    var s = document.createElement('select');
    s.className = 'sel';
    s.style.cssText = 'width:auto;min-width:110px;';
    opts.forEach(function (o) {
      var op = document.createElement('option');
      op.value = o[0]; op.textContent = o[1];
      if (o[0] === val) op.selected = true;
      s.appendChild(op);
    });
    return s;
  }

  var lenSel = select([['short', 'Short'], ['medium', 'Medium'], ['long', 'Long']], 'medium');
  var stySel = select([['bullets', 'Bullets'], ['prose', 'Prose'], ['mixed', 'Mixed']], 'bullets');

  bar.appendChild(labelled('Length', lenSel));
  bar.appendChild(labelled('Style', stySel));

  wrap.appendChild(bar);

  /* --- free text box --- */
  var ta = document.createElement('textarea');
  ta.className = 'ta';
  ta.style.cssText = 'min-height:70px;margin-bottom:12px;width:100%;';
  ta.placeholder = 'Extra instructions (optional) — e.g. "focus on the methodology", "give me a Marxist reading", "flag every claim about desert". Leave blank and I will use my own judgement.';
  ta.value = d._sumExtra || '';
  wrap.appendChild(ta);

  /* --- button row --- */
  var row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;';

  var btn = mkBtn(d.summary ? '☀ Re-summarise' : '☀ Summarise this document', 'primary');
  var status = document.createElement('span');
  status.style.cssText = 'font-size:12px;color:var(--muted);';

  btn.onclick = function () {
    var extra = ta.value;
    d._sumExtra = extra;
    var prompt = sumPrompt(lenSel.value, stySel.value, extra);
    var text = String(d.contentMd || '').slice(0, 60000);
    if (!text) {
      status.textContent = 'No extracted text — use Attach/Extract on the Document tab first.';
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Summarising…';
    status.textContent = 'Asking the model…';
    sumPost('/api/chat', {
      messages: [
        { role: 'system', content: prompt },
        { role: 'user', content: 'DOCUMENT:\n\n' + text }
      ],
      profile: 'fast',
      threadId: sumNoSessionId(d.docno)
    }).then(function (res) {
      var content = res && res.content;
      if (!content) throw new Error((res && res.error) || 'no content returned');
      d.summary = String(content).trim();
      OMN.persistDocs();
      OMN.toast('Summary saved for ' + d.docno + ' ✓');
      renderSummaryTab(rbody, d);
    }).catch(function (e) {
      btn.disabled = false;
      btn.textContent = d.summary ? '☀ Re-summarise' : '☀ Summarise this document';
      status.textContent = '';
      OMN.err('Summarise failed: ' + (e.message || e));
    });
  };

  row.appendChild(btn);
  row.appendChild(status);
  wrap.appendChild(row);

  /* --- legacy paste option kept as a fallback --- */
  var pb = mkBtn('Paste a summary instead');
  pb.style.marginLeft = '6px';
  pb.onclick = function () {
    var t = prompt('Paste the summary text:');
    if (t && t.trim()) {
      d.summary = t.trim();
      OMN.persistDocs();
      OMN.toast('Summary saved ✓');
      renderSummaryTab(rbody, d);
    }
  };
  row.appendChild(pb);

  rbody.appendChild(wrap);
}
