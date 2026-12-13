/* Omnia — one-time import from legacy Study Hub (KV-backed). Runs in your browser via the same-origin API. */
(function(){
'use strict';
var TYPE_MAP={ppt:'Slides',reading:'Ess. Reading',recommended:'Rec. Reading',further:'Rec. Reading',paper:'Source',news:'Source',blog:'Source',report:'Source',podcast:'Source',video:'Source',link:'Source',sample:'Spec / Mark Scheme',markscheme:'Spec / Mark Scheme',handout:'Spec / Mark Scheme',lecture:'Slides'};
function nextDocno(){
  var n=1;
  OMN.state.docs.forEach(function(d){ if(d.docno){ var m=/OMN-(\d+)/.exec(d.docno); if(m) n=Math.max(n,parseInt(m[1],10)+1); } });
  return n;
}
function sectionFor(mod){
  var nm=String((mod&&mod.name)||'').toLowerCase();
  if(!nm) return null;
  var secs=OMN.state.sections;
  for(var i=0;i<secs.length;i++){
    var sn=String(secs[i].name||'').toLowerCase();
    if(sn && (nm.indexOf(sn)>=0 || sn.indexOf(nm)>=0)) return secs[i];
  }
  return null;
}
function ensureImportSection(){
  var secs=OMN.state.sections;
  for(var i=0;i<secs.length;i++) if(secs[i].id==='secImported') return secs[i];
  var s={id:'secImported',name:'Imported from Study Hub',icon:'\uD83D\uDCE6',subs:[],docs:[]};
  secs.push(s); return s;
}
function importFromStudyHub(){
  if(!confirm('Pull every document from the old Study Hub into Omnia?\nExisting Omnia docs are untouched; duplicates by title are skipped.')) return;
  OMN.api('GET','/api/kv/get?key='+encodeURIComponent('study:modules')+'&t='+Date.now())
    .then(function(d){
      var mods=[];
      try{ mods=(d&&d.value)?JSON.parse(d.value):[]; }catch(e){}
      if(!mods.length){ OMN.toast('No Study Hub data found.'); return; }
      var n=nextDocno(), added=0, skipped=0;
      var have={};
      OMN.state.docs.forEach(function(d){ have[String(d.title||'').toLowerCase()]=1; });
      mods.forEach(function(mod){
        var sec=sectionFor(mod)||ensureImportSection();
        (mod.weeks||[]).forEach(function(w){
          var grp=null;
          (sec.subs||[]).forEach(function(g){ if(g.legacyWeek===w.id) grp=g; });
          if(!grp){ grp={id:'sub-'+Date.now()+'-'+Math.random().toString(36).slice(2,5),name:w.name||'Imported week',kind:'group',docs:[],legacyWeek:w.id}; sec.subs=sec.subs||[]; sec.subs.push(grp); }
          (w.resources||[]).forEach(function(r){
            var t=String(r.title||'');
            if(!t || have[t.toLowerCase()]){ skipped++; return; }
            have[t.toLowerCase()]=1;
            var doc={ docno:'OMN-'+String(n).padStart(3,'0'), title:t,
              doctype:TYPE_MAP[r.type]||'Source',
              harvard:t+' ('+new Date().getFullYear()+')',
              tags:['imported','study-hub'], groups:[], series:[], links:[],
              section:sec.id, added:(r.added||new Date().toISOString()),
              fileName:t, mimeType:null,
              url:r.url||null, r2Key:r.r2Key||null,
              contentMd:r.content||null, notes:'', summary:null, spoken:false };
            n++;
            OMN.state.docs.push(doc);
            grp.docs.push(doc.docno);
            added++;
          });
        });
      });
      if(added){ OMN.persistDocs('Imported '+added+' documents'); persistSectionsUI(); renderTree(); renderMain(); }
      OMN.toast('Import finished: '+added+' added'+(skipped?', '+skipped+' skipped (duplicates/untitled)':'')+'.');
    })
    .catch(function(e){ OMN.err('Import failed: '+(e&&e.message||'could not reach the API')+'. Your Omnia docs are unchanged.'); });
}
document.addEventListener('DOMContentLoaded',function(){
  var hdr=document.querySelector('.omn-hdr');
  if(!hdr) return;
  var b=document.createElement('button');
  b.className='btn small'; b.id='import-legacy-btn'; b.textContent='\u2935 Import from Study Hub';
  b.title='One-time: pull all old Study Hub modules, weeks and documents into Omnia';
  b.onclick=importFromStudyHub;
  var paste=document.getElementById('paste-btn');
  if(paste && paste.parentNode) paste.parentNode.insertBefore(b,paste); else hdr.appendChild(b);
});
})();
