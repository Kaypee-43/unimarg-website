/* UniMarg Readiness Check — client app (Option B pilot).
   Collects answers, shows progress, never scores in the browser. On the contact
   step it posts to /api/assess, which scores server-side and returns the allowed result. */
(function () {
  'use strict';
  var app = document.getElementById('rc-app');
  if (!app) return;

  var FW = {
    naac: { label: 'NAAC', routeLabel: 'Institution type', advisory: true, routes: [
      { slug: 'naac-university', cat: 'University' },
      { slug: 'naac-autonomous', cat: 'Autonomous College' },
      { slug: 'naac-affiliated', cat: 'Affiliated / Constituent College' } ] },
    nba: { label: 'NBA', routeLabel: 'Programme route', routes: [
      { slug: 'nba-eng-tier1', cat: 'UG Engineering — Tier I' },
      { slug: 'nba-eng-tier2', cat: 'UG Engineering — Tier II' },
      { slug: 'nba-mba', cat: 'MBA / PGDM (PG Management)' } ] },
    nirf: { label: 'NIRF', routeLabel: 'Ranking category', routes: [
      { slug: 'nirf-overall', cat: 'Overall' }, { slug: 'nirf-university', cat: 'University' },
      { slug: 'nirf-college', cat: 'College' }, { slug: 'nirf-engineering', cat: 'Engineering' },
      { slug: 'nirf-management', cat: 'Management' }, { slug: 'nirf-pharmacy', cat: 'Pharmacy' } ] }
  };
  var DESIGNATIONS = ['Chairman','Trustee','President','Chancellor','Vice Chancellor','Pro Vice Chancellor',
    'Director','Principal','Registrar','Dean','IQAC Coordinator','Accreditation Coordinator',
    'Head of Department','Faculty Member','Consultant','Other'];
  var SERVICES = ['As-Is Study','Accreditation support','NIRF improvement','Institutional establishment',
    'Admissions and outreach','Strategic advisory','Not sure yet'];

  var PROD = location.hostname === 'unimarg.in' || location.hostname === 'www.unimarg.in';
  var qp = new URLSearchParams(location.search);
  var mode = (qp.get('f') || 'naac').toLowerCase();
  var state = { selected: [], manifests: {}, gates: {}, answers: {}, gateAns: {}, profile: {}, idx: 0, seg: 0 };
  var manifestCache = {};

  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(s){ return String(s==null?'':s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];}); }
  async function getJSON(u){ var r = await fetch(u); if(!r.ok) throw new Error('load'); return r.json(); }
  async function manifest(slug){ if(manifestCache[slug]) return manifestCache[slug];
    return manifestCache[slug] = await getJSON('/tools/rules/'+slug+'.json'); }
  var GATES = null; async function gatesCfg(){ if(!GATES) GATES = await getJSON('/tools/rules/_gates.json'); return GATES; }

  function attribution(){ try{var s=JSON.parse(localStorage.getItem('um_attr')||'null'); if(s) return s;}catch(e){}
    var p=new URLSearchParams(location.search),g=function(k){return p.get(k)||'';};
    return {utm_source:g('utm_source'),utm_medium:g('utm_medium'),utm_campaign:g('utm_campaign'),
      utm_term:g('utm_term'),utm_content:g('utm_content'),gclid:g('gclid'),landing_page:location.pathname,referrer:document.referrer||''}; }

  function stepsBar(active){
    var steps = mode==='combined' ? ['Select','Eligibility','Questions','Your details','Results']
                                  : ['Start','Eligibility','Questions','Your details','Results'];
    var html = steps.map(function(s,i){var c=i<active?'done':(i===active?'on':'');
      return '<span class="'+c+'"><b>'+(i<active?'\u2713':(i+1))+'</b>'+s+'</span>';}).join('');
    return '<div class="rc-steps">'+html+'</div>';
  }

  // ---------- SELECT ----------
  function keepReady(){
    return '<div class="rc-ready"><h3>What to keep ready</h3>'+
      '<ul class="rc-list">'+
      '<li>Admissions figures: sanctioned intake and students admitted, for your most recent completed academic year.</li>'+
      '<li>Faculty figures: total faculty, faculty with a PhD, and the student-faculty ratio.</li>'+
      '<li>Student outcomes: on-time completion and placement, higher-study or self-employment counts, for your most recently graduated batch.</li>'+
      '<li>Accreditation status: graduated batches, current recognition and approvals.</li>'+
      '</ul>'+
      '<p class="rc-ready-note">Reporting periods: use your most recent completed <b>academic year</b> for admissions and faculty, your most recently <b>graduated batch</b> for completion and placement, and your latest audited <b>financial year</b> for any spend figure. Each question also says which period it wants. Enter whole figures, not percentages, where we ask for counts.</p></div>';
  }
  async function renderSelect(){
    var host = el('div');
    if (mode === 'combined') {
      host.innerHTML = stepsBar(0) + '<div class="rc-panel"><h2>Build your combined check</h2>'+
        '<p class="rc-sub">Choose each framework and the exact route that applies. Each is assessed and reported independently; there is no combined score.</p><div id="combo"></div>'+
        '<p class="rc-meta" id="comboest">Select frameworks to see the estimated time.</p>'+
        keepReady()+
        '<div class="rc-err" id="selerr"></div><div class="rc-actions"><a class="btn btn-ghost" href="/tools/">Back</a><button class="btn btn-blue" id="selnext">Continue</button></div></div>';
    } else {
      var f = FW[mode]; if(!f){ location.href='/tools/'; return; }
      host.innerHTML = stepsBar(0) + '<div class="rc-panel"><h2>'+f.label+' Readiness Check</h2>'+
        '<p class="rc-sub">Select the '+f.routeLabel.toLowerCase()+' that applies to your institution.</p>'+
        '<div class="rc-cards" id="routes"></div>'+
        '<div class="rc-notice">You can view your personalised results and download a one-page PDF after entering your contact details. No account or login is needed. This takes about 7 to 10 minutes with your figures ready.</div>'+
        keepReady()+
        '<div class="rc-err" id="selerr"></div><div class="rc-actions"><a class="btn btn-ghost" href="/tools/">Back</a><button class="btn btn-blue" id="selnext">Start assessment</button></div></div>';
    }
    app.innerHTML=''; app.appendChild(host);

    if (mode==='combined'){
      var combo = host.querySelector('#combo'); var picks = {};
      Object.keys(FW).forEach(function(k){ var f=FW[k];
        var wrap=el('div'); wrap.style.margin='16px 0';
        wrap.innerHTML='<label class="rc-consent" style="font-weight:600"><input type="checkbox" data-fw="'+k+'"> Include '+f.label+'</label>'+
          '<select data-route="'+k+'" style="margin-top:8px;display:none;max-width:420px;width:100%;padding:10px;border:1.5px solid var(--line);border-radius:10px">'+
          f.routes.map(function(r){return '<option value="'+r.slug+'">'+esc(r.cat)+'</option>';}).join('')+'</select>';
        combo.appendChild(wrap);
        var cb=wrap.querySelector('input'),sel=wrap.querySelector('select');
        cb.addEventListener('change',function(){ sel.style.display=cb.checked?'block':'none'; picks[k]=cb.checked; updEst(); });
      });
      var estEl=host.querySelector('#comboest');
      function updEst(){ var n=Object.keys(picks).filter(function(k){return picks[k];}).length;
        estEl.textContent = n? (n+' framework'+(n>1?'s':'')+' selected \u2022 about '+(n*7)+' to '+(n*10)+' minutes \u2022 assessed one at a time')
          : 'Select frameworks to see the estimated time.'; }
      host.querySelector('#selnext').addEventListener('click',function(){
        var chosen=[]; combo.querySelectorAll('input[data-fw]').forEach(function(cb){ if(cb.checked){
          var k=cb.getAttribute('data-fw'); var slug=combo.querySelector('select[data-route="'+k+'"]').value;
          var cat=FW[k].routes.filter(function(r){return r.slug===slug;})[0].cat; chosen.push({key:k,slug:slug,cat:cat}); } });
        if(!chosen.length){ var e=host.querySelector('#selerr'); e.textContent='Please include at least one framework.'; e.style.display='block'; return; }
        state.selected=chosen; startFlow();
      });
    } else {
      var f=FW[mode], routesEl=host.querySelector('#routes'); var chosenSlug=f.routes[0].slug;
      f.routes.forEach(function(r,i){ var c=el('button','rc-card'+(i===0?' sel':''));
        c.innerHTML='<div class="rc-cardhead"><span class="tag">'+f.label+'</span><span class="check"></span></div><h3>'+esc(r.cat)+'</h3>';
        c.addEventListener('click',function(){ routesEl.querySelectorAll('.rc-card').forEach(function(x){x.classList.remove('sel');}); c.classList.add('sel'); chosenSlug=r.slug; });
        routesEl.appendChild(c); });
      host.querySelector('#selnext').addEventListener('click',function(){
        var cat=f.routes.filter(function(r){return r.slug===chosenSlug;})[0].cat;
        state.selected=[{key:mode,slug:chosenSlug,cat:cat}]; startFlow(); });
    }
  }

  async function startFlow(){ state.idx=0; state.seg=0;
    for (var i=0;i<state.selected.length;i++){ var s=state.selected[i].slug;
      state.manifests[s]=await manifest(s); state.answers[s]=state.answers[s]||{}; state.gateAns[s]=state.gateAns[s]||{}; }
    state.gatesCfg=await gatesCfg(); renderSegment();
  }

  // segments: for each selected profile -> gate then questions; then contact
  function renderSegment(){
    if (state.idx >= state.selected.length){ return renderCompleteness(); }
    if (state.seg===0) return renderGate();
    return renderQuestions();
  }
  function nextSeg(){ if(state.seg===0){state.seg=1;} else {state.seg=0; state.idx++;} renderSegment(); }
  function prevSeg(){ if(state.seg===1){state.seg=0;} else { if(state.idx===0) return renderSelect(); state.idx--; state.seg=1; } renderSegment(); }

  var DOMNAMES={'Mission':'Vision and Mission','Governance':'Governance and Management','Outcomes':'Programme Outcomes','Curriculum':'Curriculum and Delivery','Teaching':'Teaching and Learning','Assessment':'Assessment and Evaluation','Students':'Student Progression','Faculty':'Faculty Strength and Quality','Contributions':'Faculty Research and Contributions','Connections':'Industry and International Linkages','Engagement':'Industry and Community Engagement','Facilities':'Facilities and Resources','Infrastructure':'Infrastructure and Resources','Finance':'Financial Management','Sustainability':'Financial Sustainability','Alumni':'Alumni Engagement','Improvement':'Continuous Improvement','Research':'Research and Professional Practice'};
  function prettyDom(s){ var b=String(s).replace(/^\d+\s*/,'').replace(/&/g,'and').trim(); return DOMNAMES[b]||b; }
  function isAnswered(v){ if(v==null||v==='') return false;
    if(typeof v==='object'){
      if('x' in v||'y' in v||'z' in v||'n' in v && !('d' in v)){ return ['x','y','z','n'].every(function(k){return v[k]!=null&&v[k]!=='';}); }
      return v.n!=null&&v.n!==''&&v.d!=null&&v.d!==''; }
    return true; }
  function progressPct(){ var tot=0,ans=0; state.selected.forEach(function(s){ var m=state.manifests[s.slug];
    tot+=m.items.length; var a=state.answers[s.slug]; m.items.forEach(function(it){ if(isAnswered(a[it.id])) ans++; }); });
    return tot?Math.round(100*ans/tot):0; }

  // ---------- GATE ----------
  function renderGate(){
    var sel=state.selected[state.idx], route=state.gatesCfg.routes[sel.slug], ans=state.gateAns[sel.slug];
    var host=el('div'); var head=mode==='combined'?('<p class="rc-sub">'+esc(FW[sel.key].label)+' \u2014 '+esc(sel.cat)+' ('+(state.idx+1)+' of '+state.selected.length+')</p>'):'';
    host.innerHTML=stepsBar(1)+'<div class="rc-panel"><h2>Eligibility check</h2>'+head+
      '<p class="rc-sub">A few factual questions. We do not ask you to judge your own clearance; we work it out. These do not affect your readiness score.</p>'+
      (route.advisoryEligibility?'<div class="rc-notice">For '+esc(FW[sel.key].label)+', regulatory eligibility is shown as <b>unverified</b> in this pilot. The operative manual decides official eligibility.</div>':'')+
      '<div id="gq"></div><div class="rc-err" id="gerr"></div>'+
      '<div class="rc-actions"><button class="btn btn-ghost" id="gback">Back</button><button class="btn btn-blue" id="gnext">Continue</button></div></div>';
    app.innerHTML=''; app.appendChild(host);
    var gq=host.querySelector('#gq');
    route.questions.forEach(function(q){ var w=el('div','rc-q');
      var cur=ans[q.id];
      if (q.uiType==='number'){
        w.innerHTML='<span class="q-label">'+esc(q.label)+(q.critical?' <b style="color:#B0361B">*</b>':'')+'</span>'+(q.help?'<div class="q-hint">'+esc(q.help)+'</div>':'')+
          '<div class="rc-num"><input type="number" inputmode="decimal" value="'+(cur!=null&&cur!=='unknown'?esc(cur):'')+'"><span class="unit">'+esc(q.unit||'')+'</span><button type="button" class="unkbtn'+(cur==='unknown'?' on':'')+'">Unknown</button></div>';
        var inp=w.querySelector('input'),unk=w.querySelector('.unkbtn');
        inp.addEventListener('input',function(){ ans[q.id]=inp.value===''?undefined:Number(inp.value); unk.classList.remove('on'); });
        unk.addEventListener('click',function(){ ans[q.id]='unknown'; inp.value=''; unk.classList.add('on'); });
      } else {
        w.innerHTML='<span class="q-label">'+esc(q.label)+(q.critical?' <b style="color:#B0361B">*</b>':'')+'</span>'+(q.help?'<div class="q-hint">'+esc(q.help)+'</div>':'')+
          '<div class="rc-seg">'+['Yes','No','Unknown'].map(function(o){var v=o.toLowerCase();var on=(cur===true&&v==='yes')||(cur===false&&v==='no')||(cur==='unknown'&&v==='unknown');return '<button type="button" data-v="'+v+'" class="'+(v==='unknown'?'unk':'')+(on?' on':'')+'">'+o+'</button>';}).join('')+'</div>';
        w.querySelectorAll('.rc-seg button').forEach(function(b){ b.addEventListener('click',function(){
          w.querySelectorAll('.rc-seg button').forEach(function(x){x.classList.remove('on');}); b.classList.add('on');
          var v=b.getAttribute('data-v'); ans[q.id]= v==='yes'?true:(v==='no'?false:'unknown'); }); });
      }
      gq.appendChild(w); });
    host.querySelector('#gback').addEventListener('click',prevSeg);
    host.querySelector('#gnext').addEventListener('click',nextSeg);
  }

  // ---------- QUESTIONS ----------
  function renderQuestions(){
    var sel=state.selected[state.idx], m=state.manifests[sel.slug], ans=state.answers[sel.slug];
    var qN=m.items.length, estMin=Math.max(3,Math.round(qN*0.4));
    var host=el('div'); var head=mode==='combined'?('<p class="rc-sub">'+esc(FW[sel.key].label)+' \u2014 '+esc(sel.cat)+' ('+(state.idx+1)+' of '+state.selected.length+')</p>'):'';
    host.innerHTML=stepsBar(2)+'<div class="rc-panel"><h2>'+esc(FW[sel.key].label)+' readiness questions</h2>'+head+
      '<p class="rc-meta">'+qN+' questions \u2022 about '+estMin+' minutes \u2022 covering '+[...new Set(m.items.map(function(x){return x.domain;}))].length+' areas</p>'+
      '<div class="rc-progwrap"><span>Assessment completion</span><span id="ppct">'+progressPct()+'%</span></div><div class="rc-progress"><i id="pbar"></i></div>'+
      '<p class="rc-sub">Answer with your latest figures. Choose Information unavailable for anything you do not have; a blank never counts against you. Enter 0 only for a true zero. Use figures from your most recent completed year unless a question says otherwise.</p>'+
      '<div id="qlist"></div><div class="rc-actions"><button class="btn btn-ghost" id="qback">Back</button><button class="btn btn-blue" id="qnext">'+(state.idx===state.selected.length-1?'Continue to your details':'Next framework')+'</button></div></div>';
    app.innerHTML=''; app.appendChild(host);
    var qlist=host.querySelector('#qlist'), lastGroup='';
    if (m.variant){ state.variants=state.variants||{};
      if(state.variants[sel.slug]==null) state.variants[sel.slug]=m.variant.default;
      var vw=el('div','rc-variant');
      vw.innerHTML='<span class="q-label">'+esc(m.variant.label)+'</span>'+(m.variant.help?'<div class="q-hint">'+esc(m.variant.help)+'</div>':'')+
        '<div class="rc-seg">'+m.variant.options.map(function(o){return '<button type="button" data-v="'+esc(o.value)+'" class="'+(state.variants[sel.slug]===o.value?'on':'')+'">'+esc(o.label)+'</button>';}).join('')+'</div>';
      vw.querySelectorAll('.rc-seg button').forEach(function(b){ b.addEventListener('click',function(){
        vw.querySelectorAll('.rc-seg button').forEach(function(x){x.classList.remove('on');}); b.classList.add('on');
        state.variants[sel.slug]=b.getAttribute('data-v'); state.dirty=true; }); });
      qlist.appendChild(vw); }
    var domTotals={}; m.items.forEach(function(it){ domTotals[it.domain]=(domTotals[it.domain]||0)+1; });
    var domCountEls={};
    function updDomains(){ var seen={}; m.items.forEach(function(it){ if(isAnswered(ans[it.id])) seen[it.domain]=(seen[it.domain]||0)+1; });
      Object.keys(domCountEls).forEach(function(d){ domCountEls[d].textContent=(seen[d]||0)+'/'+domTotals[d]; }); }
    function upd(){ state.dirty=true; host.querySelector('#ppct').textContent=progressPct()+'%'; host.querySelector('#pbar').style.width=progressPct()+'%'; updDomains(); }
    m.items.forEach(function(it){
      if (it.domain!==lastGroup){ lastGroup=it.domain;
        var h=el('div','rc-domhdr'); h.innerHTML='<span>'+esc(prettyDom(it.domain))+'</span><span class="rc-domcount"></span>';
        qlist.appendChild(h); domCountEls[it.domain]=h.querySelector('.rc-domcount'); }
      var w=el('div','rc-q'); var cur=ans[it.id];
      var hdr='<span class="q-label">'+esc(it.label)+'</span><div class="q-hint">'+esc(it.hint)+'</div>';
      if (it.inputType==='stage'){
        var opts=[['2','Fully implemented with supporting records'],['1','Partially implemented'],['0','Not implemented']];
        w.innerHTML=hdr+'<div class="rc-seg">'+opts.map(function(o){return '<button type="button" data-v="'+o[0]+'" class="'+(String(cur)===o[0]?'on':'')+'">'+o[1]+'</button>';}).join('')+
          '<button type="button" data-v="unk" class="unk'+(cur==null?'':'')+'">Information unavailable</button></div>';
        w.querySelectorAll('.rc-seg button').forEach(function(b){ b.addEventListener('click',function(){
          w.querySelectorAll('.rc-seg button').forEach(function(x){x.classList.remove('on');});
          var v=b.getAttribute('data-v'); if(v==='unk'){ delete ans[it.id]; b.classList.add('on'); } else { ans[it.id]=Number(v); b.classList.add('on'); } upd(); }); });
      } else if (it.inputType==='count2'){
        var co=(cur&&typeof cur==='object')?cur:{};
        w.innerHTML=hdr+'<div class="rc-pair">'+
          '<label><span>'+esc(it.numLabel||'Count')+'</span><input type="number" inputmode="numeric" min="0" step="1" data-k="n" value="'+(co.n!=null&&co.n!==''?esc(co.n):'')+'"></label>'+
          '<label><span>'+esc(it.denLabel||'Total')+'</span><input type="number" inputmode="numeric" min="0" step="1" data-k="d" value="'+(co.d!=null&&co.d!==''?esc(co.d):'')+'"></label>'+
          '<button type="button" class="unkbtn'+(cur==null?'':'')+'">Information unavailable</button><div class="rc-derived" aria-live="polite"></div></div>';
        var ins=w.querySelectorAll('input'),unk=w.querySelector('.unkbtn'),der=w.querySelector('.rc-derived');
        function sync(){ var o={}; ins.forEach(function(x){ var v=x.value; if(v!=='') o[x.getAttribute('data-k')]=Number(v); });
          if(o.n==null&&o.d==null){ delete ans[it.id]; der.textContent=''; }
          else { ans[it.id]=o; der.textContent=(o.n!=null&&o.d!=null&&o.d>0)?('= '+Math.round(Math.min(o.n/o.d,1)*1000)/10+'%'):''; }
          unk.classList.remove('on'); upd(); }
        ins.forEach(function(x){ x.addEventListener('input',sync); });
        unk.addEventListener('click',function(){ delete ans[it.id]; ins.forEach(function(x){x.value='';}); der.textContent=''; unk.classList.add('on'); upd(); });
      } else if (it.inputType==='placement'){
        var po=(cur&&typeof cur==='object')?cur:{};
        var yrs=[['y1','Most recent completed year (CAYm1)'],['y2','Year before (CAYm2)'],['y3','Earliest of the three (CAYm3)']];
        var pf=[['x',it.xLabel||'Students placed'],['y',it.yLabel||'Progressing to higher education'],['z',it.zLabel||'Turned entrepreneur'],['n',it.nLabel||'Admitted in first year']];
        w.innerHTML=hdr+'<div class="rc-place3">'+
          yrs.map(function(yr){ var yo=(po[yr[0]]&&typeof po[yr[0]]==='object')?po[yr[0]]:{};
            return '<fieldset class="rc-yr"><legend>'+esc(yr[1])+'</legend><div class="rc-pair rc-pair4">'+
              pf.map(function(f){return '<label><span>'+esc(f[1])+'</span><input type="number" inputmode="numeric" min="0" step="1" data-yr="'+yr[0]+'" data-k="'+f[0]+'" value="'+(yo[f[0]]!=null&&yo[f[0]]!==''?esc(yo[f[0]]):'')+'"></label>';}).join('')+
              '</div><div class="rc-derived" data-idx="'+yr[0]+'" aria-live="polite"></div></fieldset>'; }).join('')+
          '<button type="button" class="unkbtn'+(cur==null?'':'')+'">Information unavailable for this indicator</button>'+
          '<div class="rc-note">All three years are required for the official placement calculation. A year left blank counts as information unavailable, and the indicator is then treated as unanswered rather than computed from fewer years.</div>'+
          '<div class="rc-derived rc-place-avg" aria-live="polite"></div></div>';
        var pins=w.querySelectorAll('input'),punk=w.querySelector('.unkbtn'),pavg=w.querySelector('.rc-place-avg');
        function yrIndex(o){ if(o.x==null||o.y==null||o.z==null||o.n==null) return null; if(o.n<=0) return {bad:'base must be above zero'}; if(o.x+o.y+o.z>o.n) return {bad:'placed, higher study and entrepreneurs cannot exceed admitted'}; return Math.min((o.x+o.y+1.2*o.z)/o.n,1); }
        function psync(){ var by={y1:{},y2:{},y3:{}};
          pins.forEach(function(x){ var v=x.value; if(v!=='') by[x.getAttribute('data-yr')][x.getAttribute('data-k')]=Number(v); });
          var any=false, complete=0, sum=0;
          yrs.forEach(function(yr){ var o=by[yr[0]]; var der=w.querySelector('.rc-derived[data-idx="'+yr[0]+'"]');
            if(o.x!=null||o.y!=null||o.z!=null||o.n!=null) any=true;
            var ix=yrIndex(o);
            if(ix==null){ der.textContent=''; } else if(ix&&ix.bad){ der.textContent='Check entries: '+ix.bad; } else { der.textContent='Year index = '+Math.round(ix*1000)/10+'%'; complete++; sum+=ix; } });
          if(!any){ delete ans[it.id]; pavg.textContent=''; }
          else { ans[it.id]={y1:by.y1,y2:by.y2,y3:by.y3}; pavg.textContent=(complete===3)?('Three-year average placement = '+Math.round(sum/3*1000)/10+'%'):('Enter all three years to compute the official average ('+complete+' of 3 complete).'); }
          punk.classList.remove('on'); upd(); }
        pins.forEach(function(x){ x.addEventListener('input',psync); });
        punk.addEventListener('click',function(){ delete ans[it.id]; pins.forEach(function(x){x.value='';}); w.querySelectorAll('.rc-derived').forEach(function(d){d.textContent='';}); punk.classList.add('on'); upd(); });
        psync();
      } else {
        var unit=it.inputType==='percent'?'%':(it.inputType==='ratio'?':1':'');
        w.innerHTML=hdr+'<div class="rc-num"><input type="number" inputmode="decimal" min="0" value="'+(cur!=null?esc(cur):'')+'"><span class="unit">'+unit+'</span><button type="button" class="unkbtn">Information unavailable</button></div>';
        var inp=w.querySelector('input'),unk=w.querySelector('.unkbtn');
        inp.addEventListener('input',function(){ if(inp.value===''){delete ans[it.id];} else {ans[it.id]=Number(inp.value);} unk.classList.remove('on'); upd(); });
        unk.addEventListener('click',function(){ delete ans[it.id]; inp.value=''; unk.classList.add('on'); upd(); });
      }
      qlist.appendChild(w);
    });
    upd();
    host.querySelector('#qback').addEventListener('click',prevSeg);
    host.querySelector('#qnext').addEventListener('click',nextSeg);
  }

  // ---------- COMPLETENESS GATE ----------
  var COVMSG={
    insufficient:{cls:'b-significant',t:'Not enough information yet. Please add more detail before continuing.'},
    observations:{cls:'b-review',t:'You will receive preliminary qualitative observations only.'},
    limited:{cls:'b-good',t:'Coverage is sufficient, though limited. Your view will say so.'},
    full:{cls:'b-strong',t:'Coverage is sufficient for a full indicative view.'}
  };
  async function renderCompleteness(){
    var host=el('div');
    host.innerHTML=stepsBar(2)+'<div class="rc-panel"><h2>Check your coverage</h2>'+
      '<p class="rc-sub">We check how complete your answers are before showing results. This does not reveal any score.</p>'+
      '<div id="covlist"><p class="rc-sub">Checking\u2026</p></div><div class="rc-err" id="coverr"></div>'+
      '<div class="rc-actions"><button class="btn btn-ghost" id="covback">Back to questions</button><span id="covnext"></span></div></div>';
    app.innerHTML=''; app.appendChild(host);
    host.querySelector('#covback').addEventListener('click',function(){ state.idx=state.selected.length-1; state.seg=1; renderSegment(); });
    var out;
    try{
      var r=await fetch('/api/precheck',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({ profiles:state.selected.map(function(s){return s.slug;}), answers:state.answers, variants:state.variants||{} })});
      out=await r.json(); if(!r.ok||!out.ok) throw new Error(out.error||'failed');
    }catch(e){ host.querySelector('#coverr').textContent='Could not check coverage. Please try again.'; host.querySelector('#coverr').style.display='block'; return; }
    var rows=out.results.map(function(r){ var m=COVMSG[r.band]||COVMSG.observations;
      var miss=(r.band!=='full'&&r.missingDomains&&r.missingDomains.length)?'<div class="rc-note">Areas with no answers yet: '+r.missingDomains.map(esc).join(', ')+'</div>':'';
      return '<div class="rc-covrow"><div class="rc-covhead"><span>'+esc(r.framework)+' \u2014 '+esc(r.category)+'</span><span class="rc-badge '+m.cls+'">'+r.coverage+'% coverage</span></div><div class="rc-note">'+m.t+'</div>'+miss+'</div>'; }).join('');
    host.querySelector('#covlist').innerHTML=rows;
    var slot=host.querySelector('#covnext');
    if (out.proceed){ var b=el('button','btn btn-blue'); b.textContent='Continue to your details'; b.addEventListener('click',renderContact); slot.appendChild(b); }
    else {
      host.querySelector('#covlist').insertAdjacentHTML('beforeend','<div class="rc-notice">One or more assessments need more information before we can prepare a reliable view. Please go back and add detail, or request a consultation and our team will help.</div>');
      var c=el('a','btn btn-gold'); c.href='/contact.html#enquiry'; c.textContent='Request a consultation instead'; slot.appendChild(c);
    }
  }

  // ---------- CONTACT ----------
  function renderContact(){
    var p=state.profile; var host=el('div');
    host.innerHTML=stepsBar(3)+'<div class="rc-panel"><h2>See your results</h2>'+
      '<p class="rc-sub">Enter your details to view your personalised dashboard and download your one-page PDF. Your details go to UniMarg only.</p>'+
      '<form id="cform" novalidate class="rc-form">'+
      '<div><label>Full name *</label><input name="name" value="'+esc(p.name||'')+'"></div>'+
      '<div><label>Designation *</label><select name="designation"><option value="">Select</option>'+DESIGNATIONS.map(function(d){return '<option'+(p.designation===d?' selected':'')+'>'+d+'</option>';}).join('')+'</select></div>'+
      '<div class="full"><label>Institution name *</label><input name="institution" value="'+esc(p.institution||'')+'"></div>'+
      '<div><label>Official email *</label><input name="email" type="email" value="'+esc(p.email||'')+'"></div>'+
      '<div><label>Mobile number *</label><input name="mobile" type="tel" value="'+esc(p.mobile||'')+'"></div>'+
      '<div><label>City</label><input name="city" value="'+esc(p.city||'')+'"></div>'+
      '<div><label>State</label><input name="state" value="'+esc(p.state||'')+'"></div>'+
      '<div><label>Target accreditation year</label><input name="targetYear" placeholder="e.g. 2028"></div>'+
      '<div><label>Interested service</label><select name="interestedService"><option value="">Select</option>'+SERVICES.map(function(s){return '<option>'+s+'</option>';}).join('')+'</select></div>'+
      '<input type="text" name="_gotcha" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;opacity:0">'+
      '<label class="rc-consent full"><input type="checkbox" name="contactConsent"> I agree to be contacted by UniMarg about my assessment and accept the <a href="/privacy-policy.html" target="_blank">Privacy Policy</a>. *</label>'+
      '<label class="rc-consent full"><input type="checkbox" name="consultConsent"> I would like a consultation about my results.</label>'+
      '<label class="rc-consent full"><input type="checkbox" name="marketingConsent"> UniMarg may send me relevant updates and resources.</label>'+
      '<label class="rc-consent full"><input type="checkbox" name="asIsInterest"> I am interested in a professional As-Is Study.</label>'+
      '<div class="rc-privacy full">What we collect: your name, designation, institution and contact details, and the aggregate figures you enter. Why: to generate your readiness snapshot and, only with your permission, to discuss it or send updates. We never collect student records. Retention: up to 24 months, or until you ask us to delete it sooner. Your data is handled by UniMarg and the service providers that run our lead management and email, and it is never sold. You can ask to access or delete your data any time at info@unimarg.in. The marketing and consultation permissions below are separate and optional. Full details are in our <a href="/privacy-policy.html" target="_blank">Privacy Policy</a>.</div>'+
      '</form><div class="rc-err" id="cerr"></div>'+
      '<div class="rc-actions"><button class="btn btn-ghost" id="cback">Back</button><button class="btn btn-blue" id="csubmit">View my results</button></div></div>';
    app.innerHTML=''; app.appendChild(host);
    host.querySelector('#cback').addEventListener('click',function(){ state.idx=state.selected.length-1; state.seg=1; renderSegment(); });
    host.querySelector('#csubmit').addEventListener('click',submitAll);
  }

  async function submitAll(){
    var form=document.getElementById('cform'), err=document.getElementById('cerr'), btn=document.getElementById('csubmit');
    function f(n){return form.elements.namedItem(n);}
    if (f('_gotcha').value) return;
    var c={ name:f('name').value.trim(), designation:f('designation').value, institution:f('institution').value.trim(),
      email:f('email').value.trim(), mobile:f('mobile').value.trim(), city:f('city').value.trim(), state:f('state').value.trim(),
      targetYear:f('targetYear').value.trim(), interestedService:f('interestedService').value,
      contactConsent:f('contactConsent').checked, consultConsent:f('consultConsent').checked,
      marketingConsent:f('marketingConsent').checked, asIsInterest:f('asIsInterest').checked };
    state.profile=c;
    var em=/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, ph=function(v){return v.replace(/[^\d]/g,'').length>=7;};
    function fail(m){err.textContent=m; err.style.display='block';}
    if(!c.name) return fail('Please enter your full name.');
    if(!c.designation) return fail('Please select your designation.');
    if(!c.institution) return fail('Please enter your institution name.');
    if(!em.test(c.email)) return fail('Please enter a valid official email address.');
    if(!ph(c.mobile)) return fail('Please enter a valid mobile number.');
    if(!c.contactConsent) return fail('Please agree to be contacted to view your results.');
    err.style.display='none'; btn.disabled=true; btn.textContent='Scoring\u2026';
    try{
      var res=await fetch('/api/assess',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({ profiles:state.selected.map(function(s){return s.slug;}),
          answers:state.answers, gates:state.gateAns, variants:state.variants||{}, contact:c, attribution:attribution() })});
      var out=await res.json().catch(function(){return{};});
      if(!res.ok||!out.ok) throw new Error(out.error||'failed');
      if(PROD && window.gtag) gtag('event','conversion',{send_to:'AW-18480187105/O8MGCOzZkokdEOGNhexE',value:0,currency:'INR'});
      renderResults(out);
    }catch(e){ btn.disabled=false; btn.textContent='View my results'; fail(e.message&&e.message!=='failed'?e.message:'Something went wrong. Please email info@unimarg.in or call 079 3582 1805.'); }
  }

  // ---------- RESULTS ----------
  var BANDCLS={'Strong':'b-strong','Good':'b-good','Moderate':'b-moderate','Improvement required':'b-improvement','Significant improvement required':'b-significant'};
  function renderResults(out){
    state.done=true; state.dirty=false;
    var host=el('div');
    var cards=out.results.map(function(r){ return resultCard(r); }).join('');
    host.innerHTML=stepsBar(4)+
      '<div class="rc-reshead"><div><h2 style="margin-bottom:2px">'+esc(out.institution)+'</h2>'+
      '<p class="rc-sub">Readiness snapshot \u2014 Ref '+esc(out.rid)+' \u2014 '+esc(out.date)+'</p></div>'+
      '<a class="btn btn-gold" href="/api/report" id="pdf">Download one-page PDF</a></div>'+
      (out.test?'<div class="rc-notice">Preview test mode. This submission did not create a live CRM lead, send an email alert or record a production conversion.</div>':'')+
      '<div class="rc-resgrid">'+cards+'</div>'+
      '<div class="rc-cta"><h3>Ready to take the next step?</h3>'+
      '<p>Your preliminary snapshot highlights where your institution can strengthen its preparedness. A UniMarg As-Is Study provides criterion-wise analysis, documentary verification, benchmarking and a customised improvement roadmap. Your details are already with us, so one tap is enough.</p>'+
      '<div class="btns"><button class="btn btn-gold" data-interest="asis">Request a detailed As-Is Study</button>'+
      '<button class="btn btn-blue" data-interest="consult">Schedule an expert consultation</button>'+
      '<button class="btn btn-ghost" data-interest="discuss">Discuss my assessment</button></div>'+
      '<p class="rc-ctamsg" id="ctamsg" role="status"></p></div>'+
      '<p class="rc-disclaim">This preliminary assessment is an independent advisory tool developed by UniMarg using selected indicators and self-declared institutional information. It does not constitute an official accreditation decision, regulatory certification, ranking prediction or guarantee of accreditation, and does not imply affiliation with NAAC, NBA, UGC, AICTE, NIRF or the Ministry of Education. Final decisions remain with the respective authorised bodies.</p>';
    app.innerHTML=''; app.appendChild(host);
    var msg=host.querySelector('#ctamsg');
    host.querySelectorAll('[data-interest]').forEach(function(b){ b.addEventListener('click',async function(){
      var k=b.getAttribute('data-interest'); host.querySelectorAll('[data-interest]').forEach(function(x){x.disabled=true;});
      try{ await fetch('/api/interest',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({interest:k})});
        if(PROD && window.gtag) gtag('event','readiness_interest',{interest:k});
        msg.textContent='Thank you. Our team will contact you shortly about this.'; }
      catch(e){ msg.textContent='Please call 079 3582 1805 or email info@unimarg.in and we will help.'; host.querySelectorAll('[data-interest]').forEach(function(x){x.disabled=false;}); } }); });
    window.scrollTo(0,0);
  }
  function resultCard(r){
    var badge, bcls, dial='';
    if (r.status==='warning'){ badge='Eligibility warning'; bcls='b-warn'; }
    else if (r.status==='review'){ badge='Review pending'; bcls='b-review'; }
    else if (r.status==='insufficient'){ badge='Insufficient data'; bcls='b-obs'; }
    else if (r.status==='observations'){ badge='Observations only'; bcls='b-obs'; }
    else if (r.status==='range'){ badge='Indicative Readiness Range'; bcls='b-obs';
      var rb=(r.rangeBands&&r.rangeBands.length)?r.rangeBands.join(' to '):'two classifications';
      dial='<div class="rc-gauge"><div class="rc-dial held" style="--v:0;--c:var(--grey)"><span>'+esc(Math.round(r.low))+' to '+esc(Math.round(r.high))+'</span></div>'+
        '<div><div class="rc-cov">Coverage '+r.coverage+'%</div><div class="rc-note">On the information provided, the indicative readiness range spans '+esc(rb)+'. A single classification is not stated while the range crosses a boundary.</div></div></div>'; }
    else if (r.status==='uncertain'){ badge='Additional Information Required'; bcls='b-obs';
      dial='<div class="rc-gauge"><div class="rc-dial held" style="--v:0;--c:var(--grey)"><span>Pending</span></div>'+
        '<div><div class="rc-cov">Coverage '+r.coverage+'%</div><div class="rc-note">'+esc(r.potential)+'</div></div></div>'; }
    else { badge=r.band; bcls=BANDCLS[r.band]||'b-good';
      var gnum = (r.showNumber&&r.index!=null) ? '<div class="rc-dial" style="--v:'+r.index+';--c:var(--blue-dark)"><span>'+r.index+'<small>/100</small></span></div>'
        : '<div class="rc-dial held" style="--v:0;--c:var(--grey)"><span>'+esc(r.band)+'</span></div>';
      dial='<div class="rc-gauge">'+gnum+
        '<div><div class="rc-cov">Coverage '+r.coverage+'%'+(r.limitedCoverage?' (limited)':'')+'</div><div class="rc-note">'+esc(r.potential)+'</div></div></div>'; }
    var capped = r.outcomesCapped ? '<div class="rc-warnbox"><b>Moderate Readiness:</b> your documented processes are ahead of the measurable performance you reported, so the classification is held at Moderate Readiness pending independent verification. A score is not shown on documentation alone.</div>' : '';
    var warn = (r.gateWarnings&&r.gateWarnings.length) ? '<div class="rc-warnbox"><b>Critical eligibility note:</b> '+r.gateWarnings.map(esc).join('; ')+'</div>' : '';
    var review = (r.status==='review'&&r.gateUnresolved&&r.gateUnresolved.length) ? '<div class="rc-warnbox"><b>Manual review required:</b> eligibility could not be confirmed from the information given. A specialist should verify: '+r.gateUnresolved.map(esc).join('; ')+'.</div>' : '';
    var adv = r.advisoryEligibility ? '<div class="rc-note">Regulatory eligibility: unverified (advisory pilot).</div>' : '';
    var verNote = r.versionNote ? '<div class="rc-note rc-needinfo"><b>Eligibility: manual verification required.</b> '+esc(r.versionNote)+'</div>' : '';
    var bars = (r.status==='scored'||r.status==='observations'||r.status==='review'||r.status==='range'||r.status==='uncertain') && r.domains && r.domains.length ?
      '<div class="rc-bars">'+r.domains.filter(function(d){return d.answered&&d.judged!==false;}).slice(0,6).map(function(d){
        return '<div class="rc-bar"><div class="bl"><span>'+esc(d.group)+'</span><span>'+Math.round(d.readiness)+'%</span></div><div class="bt"><i style="width:'+d.readiness+'%"></i></div></div>';}).join('')+'</div>' : '';
    var showAreas = (r.status==='scored'||r.status==='range'||r.status==='uncertain'||r.status==='observations');
    var strengths = (r.strengths&&r.strengths.length)?'<div class="rc-note"><b>Key strengths:</b> '+r.strengths.map(esc).join(', ')+'</div>'
      : (showAreas?'<div class="rc-note"><b>Key strengths:</b> no area is yet demonstrated at a strong level on the information provided.</div>':'');
    var prio = (r.priorities&&r.priorities.length)
      ? '<ul class="rc-prio"><li style="border:0;font-weight:600;color:var(--ink)">Priority improvement areas</li>'+r.priorities.map(function(p){return '<li>'+esc(p)+'</li>';}).join('')+'</ul>'
      : (showAreas?'<div class="rc-note"><b>Priority improvement areas:</b> no verified improvement area was identified from the information provided. This is not a guarantee of readiness.</div>':'');
    var needsInfo = (showAreas&&r.needsInfo&&r.needsInfo.length)?'<div class="rc-note rc-needinfo"><b>Areas requiring further information:</b> '+r.needsInfo.map(esc).join(', ')+'. These were answered only in part, so their readiness is not yet assessed.</div>':'';
    var obsNote = r.status==='observations'?'<div class="rc-note">Coverage is below 80%, so this is a preliminary view rather than a classification. Complete more fields for a classified result.</div>':'';
    var insuffNote = r.status==='insufficient'?'<div class="rc-note">Not enough information was provided for a reliable indication (coverage below 60%).</div>':'';
    var uncNote = r.status==='uncertain'?'<div class="rc-warnbox"><b>Additional information required:</b> your documentation and process readiness are strong, but the measurable information provided does not yet confirm a higher classification. This is an uncertainty, not a weakness.</div>':'';
    var hasReadingDash=(r.status==='scored'||r.status==='range'||r.status==='uncertain');
    var prepRows=[];
    if(hasReadingDash){
      var qcov=(r.quantCoverage!=null)?(' (coverage '+r.quantCoverage+'%)'):'';
      if(r.quantReadiness!=null) prepRows.push(['Quantitative preparedness'+qcov, r.quantReadiness, false]);
      else if(r.quantCoverage!=null) prepRows.push(['Quantitative preparedness'+qcov, null, true]); // could not be determined
      if(r.processReadiness!=null) prepRows.push(['Process and evidence preparedness', r.processReadiness, false]);
    }
    var prep = prepRows.length?'<div class="rc-bars rc-prep">'+prepRows.map(function(p){
        if(p[2]) return '<div class="rc-bar"><div class="bl"><span>'+esc(p[0])+'</span><span class="rc-undet">could not be determined</span></div><div class="bt"><i style="width:0"></i></div></div>';
        return '<div class="rc-bar"><div class="bl"><span>'+esc(p[0])+'</span><span>'+Math.round(p[1])+'%</span></div><div class="bt"><i style="width:'+p[1]+'%"></i></div></div>';}).join('')+'</div>':'';
    var obsv = r.observation?'<div class="rc-note rc-obsv"><b>Observation:</b> '+esc(r.observation)+'</div>':'';
    return '<div class="rc-res"><h3>'+esc(r.framework)+' \u2014 '+esc(r.category)+' <span class="rc-badge '+bcls+'">'+esc(badge)+'</span></h3>'+
      warn+review+capped+uncNote+dial+obsNote+insuffNote+prep+bars+strengths+prio+needsInfo+obsv+verNote+adv+
      '<div class="rc-note">Indicative outlook: '+esc(r.potential)+'</div></div>';
  }

  window.addEventListener('beforeunload', function (e) { if (state.dirty && !state.done) { e.preventDefault(); e.returnValue = ''; } });
  renderSelect();
})();
