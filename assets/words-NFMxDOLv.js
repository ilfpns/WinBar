import{n as e}from"./icons-DWnT2_gj.js";import{t}from"./modal-OmBr3h-u.js";import{r as n}from"./history-DBiI2XcN.js";import{o as r,r as i}from"./router-Cwxp5UOH.js";import{t as a}from"./list-store-njc-1YeS.js";var o=20,s=[0,1,2,4,8,16],c=s.length-1,l=[{id:`tsl`,label:`TOEIC`},{id:`mine`,label:`My words`}],u=`haru:words-decks`,d=a(`words`,e=>{let t=e;return!!t&&typeof t.id==`string`&&typeof t.word==`string`&&typeof t.meaning==`string`}),f=e=>e.deck??`mine`,p=()=>d.all().filter(e=>f(e)!==`ngsl`),m=null,h=null;function ee(){return h??=fetch(`/WinBar/data/words.json?v=mx8mp64t`).then(e=>e.ok?e.json():null).then(e=>m=e).catch(()=>null),h}var te=e=>{let t=new Date;return t.setDate(t.getDate()+e),n(t)},g=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7),ne=e=>{for(let t=e.length-1;t>0;t--){let n=Math.floor(Math.random()*(t+1));[e[t],e[n]]=[e[n],e[t]]}return e},re=()=>new Date(`${n()}T00:00`).getTime();function ie(e){let t=e.match(/^\s*(.+?)\s*(?:\t|\s[-–—=]\s|:|,)\s*(.+?)\s*$/);return t?{word:t[1],meaning:t[2]}:null}function _(a,h){let _=`speechSynthesis`in window;a.innerHTML=`
    <section class="w-study glass-card" aria-label="Study">
      <div class="w-study-head">
        <div class="seg w-mode" role="group" aria-label="Cards">
          <button type="button" data-mode="due" aria-pressed="true">Today</button>
          <button type="button" data-mode="all" aria-pressed="false">All</button>
        </div>
        <div class="w-decks" role="group" aria-label="Decks"></div>
        <span class="meta w-left"></span>
      </div>
      <div class="w-stage">
        <button type="button" class="w-card" aria-live="polite">
          <span class="w-front">
            <span class="w-tag meta"></span>
            <span class="w-word"></span>
            <span class="meta w-hint">Space to flip</span>
          </span>
          <span class="w-back">
            <span class="w-word-sm"></span>
            <span class="w-def"></span>
            <span class="w-ko"></span>
            <span class="w-example"></span>
          </span>
        </button>
        <div class="w-card-tools">
          <button type="button" class="icon-btn w-say" aria-label="Pronounce (p)" title="Pronounce  p"></button>
          <button type="button" class="w-ko-btn" aria-pressed="false" title="English definition  e">EN</button>
        </div>
        <div class="w-done" hidden>
          <strong>All caught up</strong>
          <span class="meta w-done-sub"></span>
          <button type="button" class="btn-sm w-again-all">Review all words</button>
        </div>
      </div>
      <div class="w-actions">
        <button type="button" class="w-btn w-miss"><span>Again</span><kbd>←</kbd></button>
        <button type="button" class="w-btn w-flip"><span>Flip</span><kbd>Space</kbd></button>
        <button type="button" class="w-btn w-know"><span>Got it</span><kbd>→</kbd></button>
      </div>
      <div class="w-bar"><i></i></div>
      <button type="button" class="w-easy" hidden>I already know this word</button>
    </section>
    <div class="w-side">
      <form class="w-add glass-card" autocomplete="off">
        <span class="card-title">Add your word</span>
        <input name="word" placeholder="Word" maxlength="60" aria-label="Word" required>
        <input name="meaning" placeholder="Meaning (Korean is fine)" maxlength="160" aria-label="Meaning" required>
        <input name="example" placeholder="Example sentence (optional)" maxlength="240" aria-label="Example">
        <button type="submit" class="btn-solid">Add</button>
        <details class="w-paste">
          <summary>Paste a list</summary>
          <textarea rows="5" placeholder="one per line&#10;resilient - 회복력 있는&#10;ubiquitous: 어디에나 있는" aria-label="Word list"></textarea>
          <button type="button" class="btn-sm w-paste-add">Add all</button>
        </details>
        <span class="meta w-add-status" aria-live="polite"></span>
      </form>
      <section class="w-list-card glass-card" aria-label="Your cards">
        <div class="w-list-head">
          <span class="card-title">Cards</span>
          <input type="search" class="w-search" placeholder="Search" aria-label="Search cards">
        </div>
        <ul class="w-list"></ul>
        <p class="w-credit">TOEIC list: <a href="https://www.newgeneralservicelist.com/toeic-service-list" target="_blank" rel="noopener noreferrer">TSL 1.2</a> by Browne &amp; Culligan, CC BY-SA 4.0. Korean meanings added for Haru.</p>
      </section>
    </div>`;let v=e=>a.querySelector(e),y=v(`.w-card`),b=v(`.w-say`);b.append(e(`volume-2`)),b.hidden=!_;let x=v(`.w-ko-btn`),ae=v(`.w-card-tools`),oe=v(`.w-done`),se=v(`.w-left`),ce=v(`.w-bar i`),S=v(`.w-list`),C=v(`.w-search`),w=v(`.w-add`),T=v(`.w-add-status`),E=v(`.w-easy`),D=[...a.querySelectorAll(`.w-actions button`)],O=new Set([`tsl`,`mine`]);try{let e=JSON.parse(localStorage.getItem(u)??`null`);Array.isArray(e)&&(O=new Set(e.filter(e=>l.some(t=>t.id===e))))}catch{}let k=v(`.w-decks`),A=l.map(e=>{let t=document.createElement(`button`);return t.type=`button`,t.className=`chip`,t.textContent=e.label,t.setAttribute(`aria-pressed`,String(O.has(e.id))),t.addEventListener(`click`,()=>{O.has(e.id)?O.delete(e.id):O.add(e.id),t.setAttribute(`aria-pressed`,String(O.has(e.id)));try{localStorage.setItem(u,JSON.stringify([...O]))}catch{}B()}),t});k.append(...A);let j=`due`,M=[],N=0,P=!1,F=!1,I=p,L=e=>O.has(f(e)),R=()=>I().filter(e=>L(e)&&e.due<=n()),z=()=>I().filter(e=>f(e)===`tsl`&&e.added>=re()).length;async function le(){let e=o-z();if(e<=0||!O.has(`tsl`))return;let t=m??await ee();if(!t)return;let r=new Set(d.all().map(e=>e.word.toLowerCase())),i=Date.now(),a=t.decks.tsl.filter(([e])=>!r.has(e.toLowerCase())).slice(0,e).map((e,t)=>({id:g(),word:e[0],def:e[1],meaning:e[2],example:``,deck:`tsl`,box:0,due:n(),added:i+t,right:0,wrong:0}));a.length&&d.set([...d.all(),...a])}async function B(){j===`due`&&await le(),M=ne((j===`due`?R():I().filter(L)).map(e=>e.id)),N=M.length,P=!1,V(),$()}function V(){let e=I().find(e=>e.id===M[0]);if(M.length&&!e){M.shift(),V();return}if(y.hidden=!e,ae.hidden=!e,oe.hidden=!!e,E.hidden=!e||e.right+e.wrong>0||e.box>0,D.forEach(t=>t.disabled=!e),ce.style.transform=`scaleX(${N?(N-M.length)/N:1})`,se.textContent=e?`${M.length} left`:``,!e){let e=I().filter(L).length;v(`.w-done-sub`).textContent=e?`${z()} new today · come back tomorrow for the next ${o}`:`Turn on a deck or add your own words`,v(`.w-again-all`).hidden=!e;return}let t=f(e)===`mine`?`My word`:`TOEIC${e.right+e.wrong?``:` · new`}`;y.classList.toggle(`flipped`,P),v(`.w-tag`).textContent=t;let n=v(`.w-word`);n.textContent=e.word,n.style.setProperty(`--n`,String(Math.max(6,...e.word.split(/\s+/).map(e=>e.length)))),v(`.w-word-sm`).textContent=e.word;let r=e.def?.trim()??``;v(`.w-def`).textContent=e.meaning;let i=v(`.w-ko`);i.textContent=r,i.hidden=!r||!F,x.hidden=!r,x.setAttribute(`aria-pressed`,String(F)),v(`.w-example`).textContent=e.example,y.setAttribute(`aria-label`,P?`${e.word}: ${e.meaning}`:`${e.word}. Flip to see the meaning`)}function H(){M.length&&(P=!P,V())}function U(){F=!F,F&&(P=!0),V()}function W(e){let t=M[0];if(!t)return;let n=e!==`again`;d.set(d.all().map(r=>{if(r.id!==t)return r;let i=e===`easy`?c:n?Math.min(c,r.box+1):0;return{...r,box:i,due:te(s[i]),right:r.right+ +!!n,wrong:r.wrong+ +!n}})),M.shift(),n||M.push(t),P=!1,y.classList.remove(`flipped`,`out-l`,`out-r`),y.offsetWidth,y.classList.add(n?`out-r`:`out-l`),V()}function G(){let e=I().find(e=>e.id===M[0]);if(!e||!_)return;speechSynthesis.cancel();let t=new SpeechSynthesisUtterance(e.word);t.lang=`en-US`,speechSynthesis.speak(t)}y.addEventListener(`click`,H),b.addEventListener(`click`,G),x.addEventListener(`click`,U),E.addEventListener(`click`,()=>W(`easy`)),v(`.w-flip`).addEventListener(`click`,H),v(`.w-miss`).addEventListener(`click`,()=>W(`again`)),v(`.w-know`).addEventListener(`click`,()=>W(`got`)),v(`.w-again-all`).addEventListener(`click`,()=>q(`all`));let K=[...a.querySelectorAll(`.w-mode button`)];function q(e){j=e,K.forEach(e=>e.setAttribute(`aria-pressed`,String(e.dataset.mode===j))),B()}K.forEach(e=>e.addEventListener(`click`,()=>q(e.dataset.mode))),document.addEventListener(`keydown`,e=>{i()!==`words`||e.metaKey||e.ctrlKey||e.altKey||e.target.closest(`input, textarea, select, dialog, md-editor`)||(e.key===` `?(e.preventDefault(),H()):e.key===`ArrowLeft`||e.key===`1`?W(`again`):e.key===`ArrowRight`||e.key===`2`?W(`got`):e.key===`e`?U():e.key===`p`&&G())});function J(e){let t=new Set(d.all().map(e=>e.word.toLowerCase())),r=[];for(let i of e){let e=i.word.trim(),a=i.meaning.trim();e&&a&&!t.has(e.toLowerCase())&&(t.add(e.toLowerCase()),r.push({id:g(),word:e,meaning:a,example:(i.example??``).trim(),deck:`mine`,box:0,due:n(),added:Date.now(),right:0,wrong:0}))}return r.length&&(d.set([...r,...d.all()]),O.has(`mine`)&&(j===`due`||M.length)&&(M.push(...r.map(e=>e.id)),N+=r.length,V())),{added:r.length,skipped:e.length-r.length}}let Y=0,X=e=>{T.textContent=e,clearTimeout(Y),Y=window.setTimeout(()=>T.textContent=``,3500)};w.addEventListener(`submit`,e=>{e.preventDefault();let t=new FormData(w);J([{word:String(t.get(`word`)),meaning:String(t.get(`meaning`)),example:String(t.get(`example`)??``)}]).added?(w.reset(),w.querySelector(`input[name="word"]`).focus(),X(O.has(`mine`)?`Added`:`Added · turn on My words to study it`)):X(`Already in your cards`)});let Z=v(`.w-paste textarea`);v(`.w-paste-add`).addEventListener(`click`,()=>{let e=Z.value.split(/\r?\n/).map(e=>e.trim()).filter(Boolean),t=e.map(ie).filter(e=>!!e),n=J(t),r=e.length-t.length;X(`Added ${n.added}${n.skipped?` · ${n.skipped} already there`:``}${r?` · ${r} unreadable`:``}`),n.added&&(Z.value=``)});function Q(){let r=C.value.trim().toLowerCase(),i=I().filter(e=>!r||e.word.toLowerCase().includes(r)||e.meaning.toLowerCase().includes(r)||(e.def??``).toLowerCase().includes(r)).sort((e,t)=>t.added-e.added).slice(0,300);if(i.length)S.replaceChildren(...i.map(r=>{let i=document.createElement(`li`);i.innerHTML=`<span class="w-l-word"></span><span class="w-l-mean"></span><span class="w-level" aria-hidden="true"></span>`,i.querySelector(`.w-l-word`).textContent=r.word,i.querySelector(`.w-l-mean`).textContent=r.meaning;let a=i.querySelector(`.w-level`);for(let e=1;e<=c;e++)a.append(Object.assign(document.createElement(`i`),{className:e<=r.box?`on`:``}));i.title=`${l.find(e=>e.id===f(r)).label} · box ${r.box} of ${c} · next ${r.due<=n()?`today`:r.due} · right ${r.right} · missed ${r.wrong}`;let o=document.createElement(`button`);return o.type=`button`,o.className=`tpl-del`,o.setAttribute(`aria-label`,`Delete ${r.word}`),o.append(e(`x`)),o.addEventListener(`click`,async()=>{(r.right+r.wrong>0||r.box>0)&&!await t({title:`Delete “${r.word}”?`,body:`Its progress goes with it.`,danger:!0})||d.set(d.all().filter(e=>e.id!==r.id))}),i.append(o),i}));else{let e=document.createElement(`li`);e.className=`w-empty`,e.textContent=I().length?`No match`:`Your cards will show up here`,S.replaceChildren(e)}}C.addEventListener(`input`,Q);function $(){let e=I(),t=e.filter(e=>e.box<c).length,n=e.length-t;h.textContent=e.length?`${R().length} due · ${z()} / ${o} new today · ${t} learning · ${n} mastered`:``}d.onChange(()=>{Q(),$()}),r(e=>{e===`words`&&!M.length&&B()}),Q(),$(),i()===`words`?B():V()}export{d as n,_ as t};