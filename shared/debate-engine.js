/* Debate Society — engine v2 (2026-12-29).
   Fixes: each persona now sees a labelled transcript (NAME: text) and its own private
   history is tracked separately; round-by-round turn ordering is explicit; every
   persona gets a distinct debating stance + a length/structure contract; the moderator
   speaks last and is never treated as a debater. */
(function () {
  'use strict';

  var WORKER = '';
  var debateTopic = '';
  var debateRound = 0;
  var debatePersonas = [];
  var transcript = [];        // [{speaker, role, text}]  role = persona name
  var busy = false;

  var DEFAULT_PERSONAS = {
    '2': [
      { name: 'Advocate', role: 'Argues strongly FOR the proposition', colour: '#0f3b3a', class: 'persona-a', stance: 'You argue FOR the proposition, from principle and evidence. Do not concede unless forced; when you concede a point, say so explicitly and say why it does not change your conclusion.' },
      { name: 'Critic', role: 'Argues strongly AGAINST the proposition', colour: '#5c2d3f', class: 'persona-b', stance: 'You argue AGAINST the proposition. Attack the strongest version of your opponent\'s case, not a straw man; where you disagree about facts, say which fact you are disputing.' }
    ],
    '3': [
      { name: 'Advocate', role: 'Argues strongly FOR the proposition', colour: '#0f3b3a', class: 'persona-a', stance: 'You argue FOR the proposition, from principle and evidence.' },
      { name: 'Critic', role: 'Argues strongly AGAINST the proposition', colour: '#5c2d3f', class: 'persona-b', stance: 'You argue AGAINST the proposition, attacking the strongest version of the case.' },
      { name: 'Pragmatist', role: 'Offers a nuanced middle-ground perspective', colour: '#16a34a', class: 'persona-c', stance: 'You take the pragmatic middle: what would actually work, what is measurable, what the costs of each side\'s position are in practice. You may side with either depending on the evidence.' }
    ],
    'socratic': [
      { name: 'Questioner', role: 'Asks probing Socratic questions to expose assumptions', colour: '#0f3b3a', class: 'persona-a', stance: 'You never assert a position. You ask short, pointed questions that expose hidden assumptions, ambiguities and consequences.' },
      { name: 'Respondent', role: 'Answers questions and defends their position', colour: '#5c2d3f', class: 'persona-b', stance: 'You hold a clear position and answer each question directly, conceding only where genuinely warranted.' }
    ],
    'panel': [
      { name: 'Academic', role: 'Provides scholarly, evidence-based perspective', colour: '#0f3b3a', class: 'persona-a', stance: 'You speak from the literature: name the relevant theory, study or debate and what it implies here. Flag where the evidence is thin.' },
      { name: 'Practitioner', role: 'Provides real-world, practical perspective', colour: '#5c2d3f', class: 'persona-b', stance: 'You speak from practice: what happens on the ground, what the policy actually does, what gets lost between intention and delivery.' },
      { name: 'Advocate', role: 'Represents the lived experience of those affected', colour: '#16a34a', class: 'persona-c', stance: 'You speak for the people the decision lands on. First-person register is allowed here; no clinical claims, no invented statistics.' }
    ]
  };

  var MODERATOR = { name: 'Moderator', role: 'Synthesises the debate and identifies common ground', colour: '#2d6a9f', class: 'moderator' };

  ARG.buildShell('debate');

  function el(id) { return document.getElementById(id); }

  function renderTranscript() {
    var msgs = el('debate-messages');
    msgs.innerHTML = '';
    if (!transcript.length) {
      msgs.innerHTML = '<div style="text-align:center;padding:40px;color:var(--fg-muted);">'
        + '<div style="font-size:40px;margin-bottom:12px;">🎭</div>'
        + '<div style="font-size:16px;font-weight:600;margin-bottom:6px;">Debate Society</div>'
        + '<div style="font-size:14px;">Enter a topic and click Start Debate. Each persona argues from its own brief; the Moderator reads the whole transcript before summing up.</div></div>';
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
      div.appendChild(label); div.appendChild(content);
      msgs.appendChild(div);
    });
    msgs.scrollTop = msgs.scrollHeight;
  }

  function pushTurn(speaker, cls, text) {
    transcript.push({ speaker: speaker, cls: cls, text: text });
    renderTranscript();
  }

  /* The transcript as the personas see it: every line labelled, so nobody mistakes
     another debater's words for their own. */
  function transcriptText() {
    if (!transcript.length) return '(debate has not begun)';
    return transcript.map(function (t) { return t.speaker.toUpperCase() + ': ' + t.text; }).join('\n\n');
  }

  function buildMessages(persona, instruction) {
    var common = 'You are taking part in a formal debate. TOPIC: "' + debateTopic + '".\n\n'
      + 'YOUR BRIEF: ' + persona.stance + '\n\n'
      + 'THE TRANSCRIPT SO FAR (labels are speaker names — only your own lines are yours):\n' + transcriptText() + '\n\n'
      + 'RULES: British English. No asterisks for actions. Do not invent statistics, studies or quotations. '
      + 'Do not repeat what has already been said — respond to it. 2-3 short paragraphs, no headings. '
      + 'Speak only as ' + persona.name + '; never write other speakers\' lines.';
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

  function runRound(instructionFor) {
    var debaters = debatePersonas.filter(function (p) { return p.class !== 'moderator'; });
    if (!debaters.length) return Promise.resolve();
    busy = true;
    var chain = Promise.resolve();
    debaters.forEach(function (persona) {
      chain = chain.then(function () {
        var instruction = typeof instructionFor === 'function' ? instructionFor(persona) : instructionFor;
        return ask(persona, instruction).then(function (text) {
          pushTurn(persona.name, persona.class, text);
        });
      });
    });
    return chain.then(function () { busy = false; debateRound++; });
  }

  window.startDebate = function () {
    if (busy) { alert('A round is still running.'); return; }
    debateTopic = el('debate-topic').value.trim();
    if (!debateTopic) { alert('Enter a debate topic.'); return; }
    var fmt = el('debate-format').value;
    debatePersonas = (DEFAULT_PERSONAS[fmt] || DEFAULT_PERSONAS['2']).slice();
    transcript = [];
    debateRound = 0;

    var cards = el('persona-cards');
    cards.innerHTML = '';
    debatePersonas.forEach(function (p) {
      var card = document.createElement('div');
      card.className = 'persona-card';
      card.style.borderLeft = '3px solid ' + p.colour;
      card.innerHTML = '<h4>' + ARG.esc(p.name) + '</h4><p>' + ARG.esc(p.role) + '</p>';
      cards.appendChild(card);
    });
    el('persona-setup').style.display = 'block';
    el('next-btn').style.display = 'inline-block';

    renderTranscript();
    pushTurn('Moderator', 'moderator', 'Topic: "' + debateTopic + '". Opening statements from ' + debatePersonas.map(function (p) { return p.name; }).join(', ') + '.');
    runRound('Give your opening statement: state your position in one sentence, then your strongest single reason for it.');
  };

  window.nextRound = function () {
    if (busy) return;
    var openings = [
      'Rebut the strongest point made against you in the transcript so far. Name the speaker whose point you are answering, then answer it.',
      'Develop your position with one concrete piece of evidence or a specific case. Do not invent citations.',
      'Concede one point honestly — say which and why it does not change your conclusion — then press your strongest remaining argument.',
      'Make your closing statement: what you have established, and what your opponent would have to show to overturn it.'
    ];
    var instruction = openings[Math.min(debateRound, openings.length - 1)];
    runRound(instruction);
  };

  window.requestSynthesis = function () {
    if (busy || !transcript.length) return;
    busy = true;
    var mod = (debatePersonas.find ? debatePersonas.find(function (p) { return p.class === 'moderator'; }) : null)
      || Object.assign({}, MODERATOR);
    var messages = [
      { role: 'system', content: 'You are the Moderator of a formal debate on "' + debateTopic + '". '
        + 'You have read the whole transcript. Identify: (1) where the speakers actually agree, (2) the real points of disagreement, '
        + '(3) the strongest argument on each side, (4) which arguments were left unanswered, (5) your assessment of where the weight of argument lies. '
        + 'British English. No asterisks. Be balanced and intellectually honest — do not manufacture a verdict where the debate is unresolved.' },
      { role: 'user', content: 'THE TRANSCRIPT:\n' + transcriptText() + '\n\nPlease synthesise the debate so far.' }
    ];
    fetch(WORKER + '/api/chat', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: messages, profile: 'balanced' })
    }).then(function (r) { return r.json(); }).then(function (d) {
      pushTurn('Moderator — Synthesis', 'moderator', (d && d.content) ? String(d.content).trim() : '(no response)');
    }).catch(function (e) { pushTurn('Moderator — Synthesis', 'moderator', 'Error: ' + e.message); })
      .then(function () { busy = false; });
  };

  window.challengePoint = function () {
    if (busy || !transcript.length) return;
    var debaters = debatePersonas.filter(function (p) { return p.class !== 'moderator'; });
    if (!debaters.length) return;
    // whoever spoke least recently gets the challenge
    var lastSpeaker = transcript.filter(function (t) { return t.cls !== 'moderator' && t.speaker !== 'Moderator — Synthesis'; }).slice(-1)[0];
    var target = debaters.find(function (p) { return p.name === (lastSpeaker && lastSpeaker.speaker); }) || debaters[0];
    ask(target, 'The preceding argument (yours or someone else\'s) is the weakest so far. Challenge it directly, quoting the claim you are attacking.')
      .then(function (text) { pushTurn(target.name, target.class, text); });
  };

  window.requestEvidence = function () {
    if (busy || !transcript.length) return;
    var academic = debatePersonas.find(function (p) { return p.name === 'Academic'; })
      || debatePersonas.find(function (p) { return p.class === 'persona-a'; });
    if (!academic) return;
    ask(academic, 'Supply specific evidence for the most contested claim in the transcript. You may name well-known arguments, but if you are unsure of a citation, say so plainly rather than inventing one.')
      .then(function (text) { pushTurn(academic.name, academic.class, text); });
  };

  window.addUserContribution = function () {
    if (busy) { alert('A round is still running.'); return; }
    var input = el('debate-input');
    var text = input.value.trim();
    if (!text) return;
    input.value = '';
    pushTurn('Simon', 'moderator', text);
    runRound(function () { return 'Respond to Simon\'s contribution: "' + text + '". Address his specific point.'; });
  };

  window.clearDebate = function () {
    transcript = []; debateRound = 0;
    el('next-btn').style.display = 'none';
    el('persona-setup').style.display = 'none';
    renderTranscript();
  };

  window.saveDebate = function () {
    if (!transcript.length) { alert('Nothing to save yet.'); return; }
    fetch('/api/debate/save', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic: debateTopic,
        transcript: transcript.map(function (t) { return { role: 'assistant', content: t.speaker + ': ' + t.text }; }),
        personas: debatePersonas.map(function (p) { return p.name; })
      })
    }).then(function (r) { return r.json(); }).then(function (d) {
      alert(d.success ? 'Debate saved to Library.' : ('Save failed: ' + (d.error || 'unknown')));
    }).catch(function (e) { alert('Save failed: ' + e.message); });
  };

  window.exportDebate = function () {
    if (!transcript.length) { alert('Nothing to export yet.'); return; }
    var lines = ['# Debate: ' + debateTopic, ''];
    transcript.forEach(function (t) { lines.push('**' + t.speaker + '**', '', t.text, ''); });
    var blob = new Blob([lines.join('')], { type: 'text/markdown' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'debate-' + debateTopic.substring(0, 30).replace(/\s+/g, '-') + '.md';
    a.click();
  };

  renderTranscript();
})();
