/* Omnia repair v1 - one-shot: rebuilds sections from study:modules (modules->weeks->resources),
   renumbers all docs, fixes undefined/empty titles, dissolves the broken flat import. Runs once. */
(function(){
'use strict';
var DONE_FLAG = 'omnia:repair-v1';
try { if (localStorage.getItem(DONE_FLAG) === '1') { return; } } catch(e){ return; }

var TYPE_MAP = { lecture:'Slides', ppt:'Slides', video:'Source', podcast:'Source', reading:'Ess. Reading', recommended:'Rec. Reading', further:'Rec. Reading', link:'Source', news:'Source', blog:'Source', report:'Source', paper:'Source', sample:'Spec / Mark Scheme', markscheme:'Spec / Mark Scheme', handout:'Spec / Mark Scheme', dataset:'Dataset', recording:'Source' };
var SECTION_ICONS = { methodology:'\uD83D\uDD2C', quant:'\uD83D\uDCCA', dissertation:'\uD83C\uDF93', conceptual:'\uD83E\uDDE0', phd:'\uD83D\uDCD6', imported:'\uD83D\uDCE6' };

function cleanTitle(t){
  var s = String(t == null ? '' : t).replace(/undefined/g, '').replace(/\s+/g, ' ').trim();
  return s || 'Untitled';
}
function secIcon(name){
  var n = String(name).toLowerCase();
  if (n.indexOf('methodolog') >= 0) return SECTION_ICONS.methodology;
  if (n.indexOf('quant') >= 0) return SECTION_ICONS.quant;
  if (n.indexOf('dissert') >= 0) return SECTION_ICONS.dissertation;
  if (n.indexOf('conceptual') >= 0 || n.indexOf('sj') === 0) return SECTION_ICONS.conceptual;
  if (n.indexOf('phd') >= 0) return SECTION_ICONS.phd;
  return '\uD83D\uDCDD';
}

function run(){
  Promise.all([
    OMN.api('GET', '/api/kv/get?key=' + encodeURIComponent('study:modules') + '&t=' + Date.now()).catch(function(){ return null; }),
    OMN.api('GET', '/api/kv/get?key=' + encodeURIComponent('omnia:docs') + '&t=' + Date.now()).catch(function(){ return null; }),
    OMN.api('GET', '/api/kv/get?key=' + encodeURIComponent('omnia:sections') + '&t=' + Date.now()).catch(function(){ return null; })
  ]).then(function(results){
    var mods = [], docs = [], secs;
    try { mods = (results[0] && results[0].value) ? JSON.parse(results[0].value) : []; } catch(e){ mods = []; }
    try { docs = (results[1] && results[1].value) ? JSON.parse(results[1].value) : []; } catch(e){ docs = []; }
    try { secs = (results[2] && results[2].value) ? JSON.parse(results[2].value) : null; } catch(e){ secs = null; }
    if (!secs || !secs.length) secs = [];

    /* 1. find or create the six canonical sections */
    function findSec(name){
      var want = String(name).toLowerCase();
      for (var i = 0; i < secs.length; i++) {
        var have = String(secs[i].name || '').toLowerCase();
        if (have.indexOf(want) >= 0 || want.indexOf(have) >= 0) return secs[i];
      }
      return null;
    }
    function ensureSec(name){
      var s = findSec(name);
      if (!s) { s = { id: 'sec-' + Date.now() + '-' + Math.floor(Math.random()*999), name: name, icon: secIcon(name), subs: [], docs: [] }; secs.push(s); }
      if (!s.subs) s.subs = [];
      if (!s.docs) s.docs = [];
      return s;
    }
    var CANON = ['Methodology', 'Quantitative Research Methods', 'Dissertation', 'SJ conceptual work', 'PhD', 'Imported chats'];
    var canonSecs = {};
    CANON.forEach(function(n){ canonSecs[n] = ensureSec(n); });

    /* 2. remove the broken flat import section */
    secs = secs.filter(function(s){ return s.id !== 'secImported'; });

    /* 3. clear doc references everywhere; re-file from scratch */
    secs.forEach(function(s){ s.docs = []; s.subs.forEach(function(g){ g.docs = []; }); });

    /* 4. index existing docs by title */
    var byTitle = {};
    docs.forEach(function(d){
      d.title = cleanTitle(d.title || d.fileName);
      d.doctype = d.doctype || 'Source';
      if (!d.harvard) d.harvard = d.title + ' (' + new Date().getFullYear() + ')';
      if (!d.tags) d.tags = []; d.groups = []; d.series = d.series || []; d.links = d.links || [];
      byTitle[d.title.toLowerCase()] = d;
    });

    /* 5. walk modules -> weeks -> resources; file docs into canonical sections */
    function modSec(mod){
      var mn = String(mod && mod.name || '');
      var ml = mn.toLowerCase();
      if (ml.indexOf('quant') >= 0) return canonSecs['Quantitative Research Methods'];
      if (ml.indexOf('methodolog') >= 0) return canonSecs['Methodology'];
      if (mn) {
        for (var k in canonSecs) {
          if (mn.toLowerCase().indexOf(k.toLowerCase()) >= 0) return canonSecs[k];
        }
        return ensureSec(mn);
      }
      return canonSecs['Imported chats'];
    }
    var groupByName = {};
    function ensureGroup(sec, name){
      var key = sec.id + '::' + name;
      if (groupByName[key]) return groupByName[key];
      var g = { id: 'sub-' + Date.now() + '-' + Math.floor(Math.random()*999), name: name, kind: 'group', docs: [] };
      sec.subs.push(g);
      groupByName[key] = g;
      return g;
    }
    var members = []; /* [groupObj, docObj] */
    mods.forEach(function(mod){
      var sec = modSec(mod);
      var taught = ensureGroup(sec, 'Taught');
      (mod.weeks || []).forEach(function(w){
        var gname = w.name || 'Week';
        if (!/^W\d/i.test(gname)) gname = 'W \u2014 ' + gname;
        var g = ensureGroup(sec, gname);
        (w.resources || []).forEach(function(r){
          var t = cleanTitle(r.title);
          var d = byTitle[t.toLowerCase()];
          if (!d) {
            d = { docno: null, title: t, doctype: TYPE_MAP[r.type] || 'Source', harvard: t + ' (' + new Date().getFullYear() + ')', tags: ['imported'], groups: [], series: [], links: [], section: sec.id, added: new Date().toISOString(), fileName: t, mimeType: null, url: r.url || null, r2Key: r.r2Key || null, contentMd: r.content || null, notes: '', summary: null, spoken: false };
            docs.push(d);
            byTitle[t.toLowerCase()] = d;
          }
          members.push([taught, d]);
          members.push([g, d]);
        });
      });
    });

    /* 6. docs not matched to any week resource go to Imported chats > Unclassified */
    var matched = {};
    members.forEach(function(m){ matched[m[1].title.toLowerCase()] = 1; });
    var unfiledSec = canonSecs['Imported chats'];
    var unfiledGrp = ensureGroup(unfiledSec, 'Unclassified');
    docs.forEach(function(d){
      if (!matched[d.title.toLowerCase()]) members.push([unfiledGrp, d]);
    });

    /* 7. renumber everything sequentially */
    var seq = 1;
    docs.forEach(function(d){ d.docno = 'OMN-' + String(seq++).padStart(3, '0'); });

    /* 8. flatten group membership to docnos, dedupe; rebuild section lists from groups */
    members.forEach(function(m){
      var g = m[0], d = m[1];
      if (g.docs.indexOf(d.docno) < 0) g.docs.push(d.docno);
    });
    secs.forEach(function(s){
      s.docs = [];
      s.subs.forEach(function(g){ s.docs = s.docs.concat(g.docs || []); });
    });

    /* 9. persist */
    OMN.state.docs = docs;
    OMN.state.sections = secs;
    try {
      localStorage.setItem('omnia:docs', JSON.stringify(docs));
      localStorage.setItem('omnia:sections', JSON.stringify(secs));
      localStorage.setItem(DONE_FLAG, '1');
    } catch(e){}
    OMN.api('POST', '/api/kv/set', { key: 'omnia:docs', value: JSON.stringify(docs) }).catch(function(){});
    OMN.api('POST', '/api/kv/set', { key: 'omnia:sections', value: JSON.stringify(secs) }).then(function(){
      OMN.info('Library repaired: ' + docs.length + ' documents re-filed by module and week.');
      renderTree();
      if (OMN.state.curSection) renderMain();
    }).catch(function(){
      OMN.err('Repair computed but could not save to the server - your changes are on this device only.');
      renderTree();
    });
  });
}

if (window.OMN) { run(); }
else { document.addEventListener('DOMContentLoaded', run); }
})();
