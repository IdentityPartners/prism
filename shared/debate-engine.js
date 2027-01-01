/* Debate Society — engine v3 (2026-12-31).
   Rewritten for the shared Argentica shell: no inline onclick, buttons bound by id,
   rounds can run automatically, personas come from the debate formats, and past
   debates load from KV (/api/debate/list). */
(function () {
  'use strict';

  var WORKER = '';
  var topic = '';
  var round = 0;
  var personas = [];
  var transcript = [];        // [{speaker, cls, text}]
  var busy = false;
  var maxRounds = 3;

  var DEFAULT_PERSONAS = {
    '2': [
      { name: 'Advocate', cls: 'persona-a', role: 'Argues FOR the proposition',
        stance: 'You argue FOR the proposition, from principle and evidence. Do not concede unless forced; when you concede a point, say so explicitly and say why it does not change your conclusion.' },
      { name: 'Critic', cls: 'persona-b', role: 'Argues AGAINST the proposition',
        stance: 'You argue AGAINST the proposition. Attack the strongest version of your opponent\'s case, not a straw man; where you disagree about facts, say which fact you are disputing.' }
    ],
    '3': [
      { name: 'Advocate', cls: 'persona-a', role: 'Argues FOR the proposition',
        stance: 'You argue FOR the proposition, from principle and evidence.' },
      { name: 'Critic', cls: 'persona-b', role: 'Argues AGAINST the proposition',
        stance: 'You argue AGAINST the proposition, attacking the strongest version of the case.' },
      { name: 'Pragmatist', cls: 'persona-c', role: 'The measurable middle ground',
        stance: 'You take the pragmatic middle: what would actually work, what is measurable, what the costs of each side are in practice. You may side with either depending on the evidence.' }
    ],
    'socratic': [
      { name: 'Questioner', cls: 'persona-a', role: 'Questions every assumption',
        stance: 'You never assert a position. You ask short, pointed questions that expose hidden assumptions, ambiguities and consequences.' },
      { name: 'Respondent', cls: 'persona-b', role: 'Defends a position under questioning',
        stance: 'You hold a clear position and answer each question directly, conceding only where genuinely warranted.' }
    ],
    'panel': [
      { name: 'Academic', cls: 'persona-a', role: 'Scholarly, evidence-based',
        stance: 'You speak from the literature: name the relevant theory, study or debate and what it implies here. Flag where the evidence is thin.' },
      { name: 'Practitioner', cls: 'persona-b', role: 'What happens on the ground',
        stance: 'You speak from practice: what actually happens, what policy does, what gets lost between intention and delivery.' },
      { name: 'Advocate', cls: 'persona-c', role: 'Lived experience',
        stance: 'You speak for the people the decision lands on. First-person register is allowed; no clinical claims, no invented statistics.' }
    ]
  };

  var MODERATOR = { name: 'Moderator', cls: 'moderator', role: 'Synthesis' };

  function el(id) { return document.getElementById(id); }
  function q(sel) { return document.querySelector(sel); }

  function bind(id, fn) {
    var b = el(id);
    if (b) b.addEventListener('click', fn);
  }

  function renderTranscript() {
    var msgs = el('debate-messages');
    if (!msgs) return;
    msgs.innerHTML = '';
    if (!transcript.length) {
      msgs.innerHTML = '<div class="debate-empty">'
        + '<div style="font-size:32px;margin-bottom:10px;">&#127917;</div>'
        + '<div style="font-size:16px;font-weight:600;margin-bottom:6px;">Debate Society</div>'
        + '<div>Set a topic and a format, then start. Each persona argues from its own brief; the moderator reads the whole transcript before summing up. You can step in at any point.</div></div>';
      return;
    }
    transcript.forEach(function (t) {
      var div = document.createElement('div');
      div.className = 'debate-msg ' + t.cls;
      var label = document.createElement('div');
      label.className = 'persona-label';
      label.textContent = t.speaker;
      var content = document.createElement('div');
      content.textContent = t.text;
      div.appendChild(label);
      div.appendChild(content);
      msgs.appendChild(div);
    });
    msgs.scrollTop = msgs.scrollHeight;
  }

  function pushTurn(speaker, cls, text) {
    transcript.push({ speaker: speaker, cls: cls, text: text });
    renderTranscript();
  }

  /* The transcript as a persona sees it: each line labelled with its speaker. */
  function transcriptText() {
    if (!transcript.length) return '(debate has not begun)';
    return transcript.map(function (t) { return t.speaker.toUpperCase() + ': ' + t.text; }).join('\n\n');
  }

  function buildMessages(persona, instruction) {
    var common = 'You are taking part in a formal debate. TOPIC: "' + topic + '".\n\n'
      + 'YOUR BRIEF: ' + persona.stance + '\n\n'
      + 'THE TRANSCRIPT SO FAR (labels are speaker names. Only lines labelled ' + persona.name.toUpperCase() + ' are yours):\n'
      + transcriptText() + '\n\n'
      + 'RULES: British English. No asterisks for actions. Do not invent statistics, studies or quotations. '
      + 'Do not repeat what has already been said - respond to it. 2-3 short paragraphs, no headings. '
      + 'Speak only as ' + persona.name + '; never write another speaker\'s lines.';
    return [
      { role: 'system', content: common },
      { role: 'user', content: 'Your turn. ' + instruction }
    ];
  }

  function ask(persona, instruction) {
    return fetch(WORKER + '/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: buildMessages(persona, instruction), profile: persona.profile || 'balanced' })
    }).then(function (r) { return r.json(); }).then(function (d) {
      return (d && d.content) ? String(d.content).trim() : '(no response)';
    }).catch(function (e) { return 'Error: ' + e.message; });
  }

  function setBusy(b) {
    busy = b;
    ['round-btn', 'challenge-btn', 'evidence-btn', 'contribute-btn', 'start-btn'].forEach(function (id) {
      var x = el(id); if (x) x.disabled = b;
    });
    var s = el('synth-btn'), sv = el('save-btn'), ex = el('export-btn');
    if (s) s.disabled = b || !transcript.length;
    if (sv) sv.disabled = b || !transcript.length;
    if (ex) ex.disabled = b || !transcript.length;
  }

  function runRound(instructionFor) {
    var debaters = personas.filter(function (p) { return p.cls !== 'moderator'; });
    if (!debaters.length) return Promise.resolve();
    setBusy(true);
    var chain = Promise.resolve();
    debaters.forEach(function (persona) {
      chain = chain.then(function () {
        var instruction = typeof instructionFor === 'function' ? instructionFor(persona) : instructionFor;
        return ask(persona, instruction).then(function (text) {
          pushTurn(persona.name, persona.cls, text);
        });
      });
    });
    return chain.then(function () { round++; setBusy(false); });
  }

  var ROUND_INSTRUCTIONS = [
    'Give your opening statement: state your position in one sentence, then your strongest single reason for it.',
    'Rebut the strongest point made against you in the transcript so far. Name the speaker whose point you are answering, then answer it.',
    'Develop your position with one concrete piece of evidence or a specific case. Do not invent citations.',
    'Concede one point honestly - say which and why it does not change your conclusion - then press your strongest remaining argument.',
    'Make your closing statement: what you have established, and what your opponent would have to show to overturn it.'
  ];

  function nextInstruction() {
    return ROUND_INSTRUCTIONS[Math.min(round, ROUND_INSTRUCTIONS.length - 1)];
  }

  window.startDebate = function () {
    if (busy) return;
    topic = (el('debate-topic').value || '').trim();
    if (!topic) { el('debate-topic').focus(); return; }
    var fmt = el('debate-format').value;
    personas = (DEFAULT_PERSONAS[fmt] || DEFAULT_PERSONAS['2']).slice();
    transcript = [];
    round = 0;
    maxRounds = parseInt((el('debate-rounds') || {}).value || '3', 10);

    var cards = el('persona-cards');
    cards.innerHTML = '';
    personas.forEach(function (p) {
      var card = document.createElement('div');
      card.className = 'persona-card';
      card.innerHTML = '<h4>' + ARG.esc(p.name) + '</h4><p>' + ARG.esc(p.role) + '</p>';
      cards.appendChild(card);
    });
    el('persona-setup').style.display = 'block';

    renderTranscript();
    pushTurn('Moderator', 'moderator',
      'Topic: "' + topic + '". Opening statements from ' + personas.map(function (p) { return p.name; }).join(', ') + '.');

    setBusy(true);
    runRound(ROUND_INSTRUCTIONS[0]).then(function () {
      // auto-run the remaining rounds up to the chosen count
      var chain = Promise.resolve();
      for (var r = 1; r < maxRounds; r++) {
        chain = chain.then(function () { return runRound(nextInstruction()); });
      }
      return chain;
    }).then(function () { setBusy(false); });
  };

  window.nextRound = function () {
    if (busy || !transcript.length) return;
    runRound(nextInstruction());
  };

  window.requestSynthesis = function () {
    if (busy || !transcript.length) return;
    setBusy(true);
    var messages = [
      { role: 'system', content: 'You are the Moderator of a formal debate on "' + topic + '". '
        + 'You have read the whole transcript. Identify: (1) where the speakers actually agree, (2) the real points of disagreement, '
        + '(3) the strongest argument on each side, (4) which arguments were left unanswered, (5) your assessment of where the weight of argument lies. '
        + 'British English. No asterisks. Be balanced and intellectually honest - do not manufacture a verdict where the debate is unresolved.' },
      { role: 'user', content: 'THE TRANSCRIPT:\n' + transcriptText() + '\n\nPlease synthesise the debate so far.' }
    ];
    fetch(WORKER + '/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: messages, profile: 'balanced' })
    }).then(function (r) { return r.json(); }).then(function (d) {
      pushTurn('Moderator - synthesis', 'moderator', (d && d.content) ? String(d.content).trim() : '(no response)');
    }).catch(function (e) {
      pushTurn('Moderator - synthesis', 'moderator', 'Error: ' + e.message);
    }).then(function () { setBusy(false); });
  };

  window.challengePoint = function () {
    if (busy || !transcript.length) return;
    var debaters = personas.filter(function (p) { return p.cls !== 'moderator'; });
    if (!debaters.length) return;
    var last = transcript.filter(function (t) { return t.cls !== 'moderator'; }).slice(-1)[0];
    var target = debaters.find(function (p) { return p.name === (last && last.speaker); }) || debaters[0];
    setBusy(true);
    ask(target, 'The preceding argument (yours or someone else\'s) is the weakest so far. Challenge it directly, quoting the claim you are attacking.')
      .then(function (text) { pushTurn(target.name, target.cls, text); setBusy(false); });
  };

  window.requestEvidence = function () {
    if (busy || !transcript.length) return;
    var academic = personas.find(function (p) { return p.name === 'Academic'; })
      || personas.find(function (p) { return p.cls === 'persona-a'; });
    if (!academic) return;
    setBusy(true);
    ask(academic, 'Supply specific evidence for the most contested claim in the transcript. You may name well-known arguments, but if you are unsure of a citation, say so plainly rather than inventing one.')
      .then(function (text) { pushTurn(academic.name, academic.cls, text); setBusy(false); });
  };

  window.addUserContribution = function () {
    if (busy) return;
    var input = el('debate-input');
    var text = (input.value || '').trim();
    if (!text) return;
    input.value = '';
    pushTurn('Simon', 'moderator', text);
    runRound(function () { return 'Respond to Simon\'s contribution: "' + text + '". Address his specific point.'; });
  };

  window.clearDebate = function () {
    transcript = []; round = 0;
    el('persona-setup').style.display = 'none';
    renderTranscript();
    setBusy(false);
  };

  window.saveDebate = function () {
    if (!transcript.length) return;
    fetch('/api/debate/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic: topic,
        transcript: transcript.map(function (t) { return { role: 'assistant', content: t.speaker + ': ' + t.text }; }),
        personas: personas.map(function (p) { return p.name; })
      })
    }).then(function (r) { return r.json(); }).then(function (d) {
      ARG.toast(d.success ? 'Debate saved.' : ('Save failed: ' + (d.error || 'unknown')));
      if (d.success) loadSaved();
    }).catch(function (e) { ARG.toast('Save failed: ' + e.message); });
  };

  window.exportDebate = function () {
    if (!transcript.length) return;
    var lines = ['# Debate: ' + topic, ''];
    transcript.forEach(function (t) { lines.push('**' + t.speaker + '**', '', t.text, ''); });
    var blob = new Blob([lines.join('\n')], { type: 'text/markdown' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'debate-' + topic.substring(0, 30).replace(/\s+/g, '-') + '.md';
    a.click();
  };

  /* ---- saved debates ---- */
  function loadSaved() {
    var box = el('saved-list');
    if (!box) return;
    fetch('/api/debate/list').then(function (r) { return r.json(); }).then(function (d) {
      var list = (d && d.debates) || [];
      if (!list.length) { box.innerHTML = '<span style="font-size:12px;color:var(--ink-soft);">No saved debates yet.</span>'; return; }
      box.innerHTML = '';
      list.slice(0, 30).forEach(function (b) {
        var row = document.createElement('div');
        row.className = 'saved-debate';
        row.textContent = b.topic + '  (' + (b.turns || 0) + ')';
        row.title = b.created || '';
        row.onclick = function () { openSaved(b.id); };
        box.appendChild(row);
      });
    }).catch(function () {
      box.innerHTML = '<span style="font-size:12px;color:var(--ink-soft);">Could not load saved debates.</span>';
    });
  }

  function openSaved(id) {
    fetch('/api/kv/get?key=' + encodeURIComponent('debate:' + id)).then(function (r) { return r.json(); }).then(function (d) {
      var rec = d && d.value ? JSON.parse(d.value) : null;
      if (!rec) { ARG.toast('Debate not found.'); return; }
      topic = rec.topic || '';
      el('debate-topic').value = topic;
      transcript = (rec.transcript || []).map(function (t, i) {
        var line = String(t.content || '');
        var name = 'Speaker';
        if (line.indexOf(': ') > 0 && line.indexOf(': ') < 40) {
          name = line.slice(0, line.indexOf(': '));
          line = line.slice(line.indexOf(': ') + 2);
        }
        var cls = /moderator/i.test(name) ? 'moderator' : (i % 3 === 0 ? 'persona-a' : (i % 3 === 1 ? 'persona-b' : 'persona-c'));
        return { speaker: name, cls: cls, text: line };
      });
      round = 99;
      el('persona-setup').style.display = 'none';
      renderTranscript();
      setBusy(false);
      ARG.toast('Loaded: ' + topic);
    }).catch(function (e) { ARG.toast('Could not load that debate: ' + e.message); });
  }

  /* ---- init ---- */
  document.addEventListener('DOMContentLoaded', function () {
    bind('start-btn', window.startDebate);
    bind('round-btn', window.nextRound);
    bind('synth-btn', window.requestSynthesis);
    bind('challenge-btn', window.challengePoint);
    bind('evidence-btn', window.requestEvidence);
    bind('contribute-btn', window.addUserContribution);
    bind('clear-btn', window.clearDebate);
    bind('save-btn', window.saveDebate);
    bind('export-btn', window.exportDebate);

    var ta = el('debate-input');
    if (ta) ta.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); window.addUserContribution(); }
    });

    loadSaved();
    renderTranscript();
    setBusy(false);
  });
})();
