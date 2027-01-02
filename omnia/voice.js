/* Omnia voice v20270102a - read aloud through the Argentica TTS API instead of the
   browser's built-in voice (which on Windows is Microsoft Sam).
   Overrides OMN.speak from ui.js (this file is loaded last, so it wins).

   Providers are tried in order and the first that returns audio wins:
     deepgram (aura-arcas-en) -> gemini (Puck) -> cartesia -> smallest
   Audio is chunked to the worker's 5000-character cap and played in sequence
   through one <audio> element. The browser's speechSynthesis is used only if
   every API provider fails. */

var OMN_VOICE_KEY = 'omnia:voice-provider';

function voiceChunks(text) {
  text = String(text || '').replace(/\s+/g, ' ').trim();
  var out = [], i = 0, MAX = 4500;
  while (i < text.length) {
    var end = Math.min(i + MAX, text.length);
    if (end < text.length) {
      var cut = text.lastIndexOf('. ', end);
      if (cut > i + 800) end = cut + 1;
    }
    out.push(text.slice(i, end).trim());
    i = end;
  }
  return out.filter(function (s) { return s.length > 0; });
}

function voicePost(provider, text, voice) {
  var body = { text: text, provider: provider };
  if (voice) body.voice = voice;
  return fetch('/api/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  }).then(function (r) {
    if (!r.ok) throw new Error('status ' + r.status);
    var ct = r.headers.get('content-type') || '';
    if (ct.indexOf('audio') !== 0) throw new Error('not audio: ' + ct);
    return r.blob();
  }).catch(function (e) {
    if (String(e.message || '').indexOf('Failed to fetch') < 0) throw e;
    return fetch('https://prism.identitypartners.uk/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) {
      if (!r.ok) throw new Error('status ' + r.status);
      return r.blob();
    });
  });
}

/* Try the configured chain; resolve with a Blob on first success. */
function voiceBlob(text, voices) {
  var chain = [
    ['cartesia', null],
    ['elevenlabs', null],
    ['deepgram', null],
    ['gemini', 'Puck']
  ];
  if (voices && voices.chain) chain = voices.chain;
  var i = 0;
  function next() {
    if (i >= chain.length) return Promise.reject(new Error('no TTS provider returned audio'));
    var prov = chain[i][0], v = chain[i][1];
    i++;
    return voicePost(prov, text, v).then(function (blob) {
      if (!blob || blob.size < 200) throw new Error('empty audio');
      return blob;
    }).catch(function () { return next(); });
  }
  return next();
}

OMN.speak = function (docno) {
  var d = OMN.state.docs.find(function (x) { return x.docno === docno; });
  if (!d) { OMN.toast('Not found: ' + docno); return; }
  if (!d.contentMd) {
    OMN.info('No extracted text for ' + docno + ' yet — extract it on the Document tab first.');
    return;
  }

  var text = String(d.contentMd).replace(/\s+/g, ' ').trim();
  var chunks = voiceChunks(text);
  if (!chunks.length) { OMN.toast('Nothing to read.'); return; }

  /* stop anything already playing */
  if (window.OMN_VOICE_STOP) { try { window.OMN_VOICE_STOP(); } catch (e) {} }

  var stopBtn = $('tts-stop');
  var stopped = false;
  var audio = new Audio();
  window.OMN_VOICE_STOP = function () {
    stopped = true;
    try { audio.pause(); audio.src = ''; } catch (e) {}
    try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (e) {}
  };

  if (stopBtn) {
    stopBtn.style.display = 'inline-block';
    stopBtn.onclick = function () { window.OMN_VOICE_STOP(); stopBtn.style.display = 'none'; };
  }

  OMN.info('Preparing narration for ' + docno + '…');
  var idx = 0;

  function playChunk() {
    if (stopped) return;
    if (idx >= chunks.length) {
      OMN.toast('Finished reading ' + docno + '.');
      if (stopBtn) stopBtn.style.display = 'none';
      return;
    }
    var chunk = chunks[idx++];
    voiceBlob(chunk).then(function (blob) {
      if (stopped) return;
      var url = URL.createObjectURL(blob);
      audio.src = url;
      audio.onended = function () {
        URL.revokeObjectURL(url);
        playChunk();
      };
      audio.onerror = function () {
        URL.revokeObjectURL(url);
        playChunk();
      };
      return audio.play();
    }).catch(function () {
      /* all API providers failed — fall back to the browser voice for this chunk */
      if (!('speechSynthesis' in window)) {
        OMN.err('Read aloud failed: no TTS provider returned audio and this browser has no speech synthesis.');
        if (stopBtn) stopBtn.style.display = 'none';
        return;
      }
      var u = new SpeechSynthesisUtterance(chunk);
      u.lang = 'en-GB';
      u.onend = function () { playChunk(); };
      window.speechSynthesis.speak(u);
    });
  }

  playChunk();
  d.spoken = true;
  OMN.persistDocs();
  OMN.toast('Reading ' + docno + ' aloud — “Stop reading” to halt.');
};

/* The header stop button is wired in ui.js to speechSynthesis only; re-wire it
   to our stop hook once the DOM is ready. */
document.addEventListener('DOMContentLoaded', function () {
  var stopBtn = document.getElementById('tts-stop');
  if (stopBtn) {
    stopBtn.onclick = function () {
      if (window.OMN_VOICE_STOP) window.OMN_VOICE_STOP();
      stopBtn.style.display = 'none';
    };
  }
});
