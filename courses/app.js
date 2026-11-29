(function () {
'use strict';

/* ───────────── Constantes ───────────── */
var C = window.CONFIG, SEED = window.SEED;
var KEY = { state: 'courses.state.v1', dirty: 'courses.dirty', token: 'courses.token', name: 'courses.name' };
var ST = {
  achat:   ['🛒', 'À acheter'],
  pris:    ['✅', 'Pris'],
  placard: ['🗄️', 'Placard'],
  frigo:   ['🧊', 'Frigo'],
  congel:  ['❄️', 'Congelé']
};
var STK = Object.keys(ST);
var API = 'https://api.github.com/repos/' + C.owner + '/' + C.repo + '/contents/' + C.path;

function $(s) { return document.querySelector(s); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function norm(s) { return String(s || '').toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[̀-ͯ]/g, ''); }
function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

/* Jeton transmis par lien d'invitation (#t=...) */
(function () {
  var m = location.hash.match(/[#&]t=([^&]+)/);
  if (m) {
    lsSet(KEY.token, decodeURIComponent(m[1]));
    history.replaceState(null, '', location.pathname + location.search);
  }
})();

/* ───────────── Fusion / état ───────────── */
function mergeArr(a, b) {
  var m = new Map(), i, x, y;
  a = a || []; b = b || [];
  for (i = 0; i < a.length; i++) m.set(a[i].id, a[i]);
  for (i = 0; i < b.length; i++) {
    y = b[i]; x = m.get(y.id);
    if (!x || (y.ts || 0) > (x.ts || 0)) m.set(y.id, y);
  }
  return Array.from(m.values());
}
function mergeState(a, b) { return { v: 1, items: mergeArr(a.items, b.items), lists: mergeArr(a.lists, b.lists) }; }

function stable(o) {
  if (Array.isArray(o)) return '[' + o.map(stable).join(',') + ']';
  if (o && typeof o === 'object') {
    return '{' + Object.keys(o).sort().filter(function (k) { return o[k] !== undefined; })
      .map(function (k) { return JSON.stringify(k) + ':' + stable(o[k]); }).join(',') + '}';
  }
  return JSON.stringify(o);
}
function byId(a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; }
function canon(s) {
  return stable({ items: (s.items || []).slice().sort(byId), lists: (s.lists || []).slice().sort(byId) });
}

var S;
try { S = JSON.parse(lsGet(KEY.state)); } catch (e) { S = null; }
S = (S && S.items) ? mergeState(S, SEED) : mergeState(SEED, { items: [], lists: [] });
S.lists = S.lists || [];

var token = lsGet(KEY.token) || '';
var dirty = lsGet(KEY.dirty) === '1';
var sha = null, etag = null, busy = false, queued = false, timer = null;
var badge = token ? 'wait' : 'ro';
var lastError = '';
var lastSync = null;

function save() { lsSet(KEY.state, JSON.stringify(S)); lsSet(KEY.dirty, dirty ? '1' : '0'); }
function myName() { return lsGet(KEY.name) || ''; }

/* ───────────── Synchro GitHub ───────────── */
function hdr(extra) {
  var h = { 'Accept': 'application/vnd.github+json' };
  if (token) h['Authorization'] = 'Bearer ' + token;
  for (var k in extra) h[k] = extra[k];
  return h;
}
function b64enc(str) {
  var bytes = new TextEncoder().encode(str), bin = '';
  for (var i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  return btoa(bin);
}
function b64dec(b) {
  var bin = atob(b.replace(/\s/g, '')), arr = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(arr);
}

async function fetchRemote(conditional) {
  var h = hdr({});
  if (conditional && etag) h['If-None-Match'] = etag;
  var r = await fetch(API + '?ref=' + encodeURIComponent(C.branch) + '&t=' + (conditional ? '' : Date.now()), { headers: h, cache: 'no-store' });
  if (r.status === 304) return { same: true };
  if (r.status === 404) return { missing: true };
  if (r.status === 401) throw new Error('auth');
  if (!r.ok) throw new Error('HTTP ' + r.status);
  var j = await r.json();
  var data = JSON.parse(b64dec(j.content || ''));
  return { data: { items: data.items || [], lists: data.lists || [] }, sha: j.sha, etag: r.headers.get('ETag') };
}

async function putRemote() {
  var doc = JSON.stringify({ v: 1, items: S.items, lists: S.lists }, null, 1);
  var body = { message: 'Mise à jour' + (myName() ? ' (' + myName() + ')' : ''), content: b64enc(doc), branch: C.branch };
  if (sha) body.sha = sha;
  var r = await fetch(API, { method: 'PUT', headers: hdr({ 'Content-Type': 'application/json' }), body: JSON.stringify(body) });
  if (r.ok) { var j = await r.json(); sha = j.content.sha; etag = null; return 'ok'; }
  if (r.status === 409 || r.status === 422) return 'conflict';
  if (r.status === 401 || r.status === 403 || r.status === 404) throw new Error('auth');
  throw new Error('HTTP ' + r.status);
}

async function cycle() {
  if (busy) { queued = true; return; }
  busy = true; setBadge('sync');
  var before = canon(S);
  try {
    for (var k = 0; k < 4; k++) {
      var rem = await fetchRemote(!dirty);
      var needPush = false;
      if (rem.data) {
        S = mergeState(rem.data, S); sha = rem.sha; etag = rem.etag;
        needPush = canon(S) !== canon(rem.data);
      } else if (rem.missing) {
        sha = null; etag = null; needPush = true;
      }
      if (dirty && token && needPush) {
        var res = await putRemote();
        if (res === 'ok') { dirty = false; break; }
        continue;                       // conflit : on relit et on refusionne
      }
      if (dirty && !needPush) dirty = false;
      break;
    }
    lastError = ''; lastSync = new Date();
    setBadge(dirty ? 'wait' : (token ? 'ok' : 'ro'));
  } catch (e) {
    lastError = e.message || String(e);
    setBadge(e.message === 'auth' ? 'auth' : 'off');
  }
  save();
  busy = false;
  if (canon(S) !== before) render();
  else refreshSettingsInfo();
  if (queued) { queued = false; schedule(300); }
}
function schedule(ms) { clearTimeout(timer); timer = setTimeout(cycle, ms == null ? 700 : ms); }

setInterval(function () { if (!document.hidden && !busy) cycle(); }, (C.pollSeconds || 30) * 1000);
document.addEventListener('visibilitychange', function () { if (!document.hidden) cycle(); });
window.addEventListener('online', function () { cycle(); });

var BADGES = {
  ok: 'Synchronisé', sync: 'Synchro…', wait: 'En attente…', off: 'Hors ligne', ro: 'Lecture seule', auth: 'Jeton refusé'
};
function setBadge(b) { badge = b; var el = $('#badge'); if (el) { el.className = 'badge ' + b; el.textContent = BADGES[b]; } }

/* ───────────── Modifications ───────────── */
function canEdit() {
  if (!token) { toast('Ajoute le jeton GitHub dans Réglages pour modifier'); return false; }
  return true;
}
function commit() { dirty = true; save(); setBadge('wait'); render(); schedule(); }
function item(id) { return S.items.find(function (i) { return i.id === id && !i.del; }); }
function listObj(id) { return S.lists.find(function (l) { return l.id === id && !l.del; }); }

function setStatus(id, st) {
  var it = item(id); if (!it || !canEdit()) return;
  it.status = st; it.by = st === 'achat' ? '' : myName(); it.ts = Date.now();
  commit();
}
function toggle(id) {
  var it = item(id); if (!it) return;
  setStatus(id, it.status === 'achat' ? 'pris' : 'achat');
}

/* ───────────── Vues ───────────── */
var view = 'reveillon', openList = null, shown = '';
var FILTER = { reveillon: 'tous', courses: 'tous' };
var lastCat = {};
var q = '';
var listsOf = {};

function active(key) { return S.items.filter(function (i) { return !i.del && i.list === key; }); }
function cats(key) { return key === 'reveillon' ? C.sectionsReveillon : C.rayons; }
function orderedCats(key, items) {
  var out = cats(key).slice();
  items.forEach(function (i) { if (out.indexOf(i.cat) < 0) out.push(i.cat); });
  return out;
}
function buildListsOf() {
  listsOf = {};
  S.lists.forEach(function (l) {
    if (l.del) return;
    (l.ids || []).forEach(function (id) { (listsOf[id] = listsOf[id] || []).push(l.name); });
  });
}
function matchQ(i) { return !q || norm(i.name + ' ' + i.qty + ' ' + i.cat).indexOf(norm(q)) >= 0; }

function rowHTML(it) {
  var done = it.status !== 'achat', st = ST[it.status] || ST.achat, h = '';
  var meta = [];
  if (it.qty) meta.push(esc(it.qty));
  if (done && it.by) meta.push('par ' + esc(it.by));
  h += '<div class="row s-' + it.status + (done ? ' done' : '') + '" data-id="' + it.id + '">';
  h += '<button class="chk" type="button" data-act="toggle" data-id="' + it.id + '" aria-label="Pris"></button>';
  h += '<div class="txt" data-act="open" data-id="' + it.id + '"><span class="nm">' + esc(it.name) + '</span>';
  if (meta.length) h += '<span class="qt">' + meta.join(' · ') + '</span>';
  if (!done && listsOf[it.id]) listsOf[it.id].forEach(function (n) { h += '<span class="tag">📋 ' + esc(n) + '</span>'; });
  h += '</div>';
  if (done) h += '<button class="pill" type="button" data-act="open" data-id="' + it.id + '">' + st[0] + ' ' + st[1] + '</button>';
  else h += '<span></span>';
  if (it.status === 'pris') {
    h += '<div class="store"><span>Ranger :</span>';
    ['placard', 'frigo', 'congel'].forEach(function (k) {
      h += '<button type="button" data-act="setst" data-id="' + it.id + '" data-st="' + k + '">' + ST[k][0] + ' ' + ST[k][1] + '</button>';
    });
    h += '</div>';
  }
  return h + '</div>';
}

function summaryHTML(items) {
  var n = items.length, a = 0, p = 0, r = 0;
  items.forEach(function (i) { if (i.status === 'achat') a++; else if (i.status === 'pris') p++; else r++; });
  var pc = n ? (p / n * 100) : 0, rc = n ? (r / n * 100) : 0;
  return '<div class="t"><b>' + a + ' à acheter</b><span>' + p + ' pris · ' + r + ' rangés · ' + n + ' au total</span></div>' +
    '<div class="bar"><i class="r" style="width:' + rc + '%"></i><i class="p" style="width:' + pc + '%"></i></div>';
}

function renderItems() {
  var key = view, items = active(key), f = FILTER[key];
  $('#sum').innerHTML = summaryHTML(items);
  var counts = { tous: items.length };
  STK.forEach(function (k) { counts[k] = items.filter(function (i) { return i.status === k; }).length; });
  var chips = '<button type="button" data-act="filt" data-f="tous" class="' + (f === 'tous' ? 'on' : '') + '">Tous<em>' + counts.tous + '</em></button>';
  STK.forEach(function (k) {
    chips += '<button type="button" data-act="filt" data-f="' + k + '" class="' + (f === k ? 'on' : '') + '">' + ST[k][0] + ' ' + ST[k][1] + '<em>' + counts[k] + '</em></button>';
  });
  $('#flt').innerHTML = chips;

  var shownItems = items.filter(function (i) { return (f === 'tous' || i.status === f) && matchQ(i); });
  var html = '';
  orderedCats(key, items).forEach(function (c) {
    var g = shownItems.filter(function (i) { return i.cat === c; });
    if (!g.length) return;
    var left = g.filter(function (i) { return i.status === 'achat'; }).length;
    html += '<div class="grp"><div class="gh">' + esc(c) + '<small>' + left + ' à acheter / ' + g.length + '</small></div>' + g.map(rowHTML).join('') + '</div>';
  });
  if (!html) {
    html = '<div class="empty">' + (items.length ? 'Aucun article pour ce filtre.' :
      (key === 'courses' ? 'Ta liste de courses est vide.<br>Ajoute un premier article ci-dessus.' : 'Rien ici.')) + '</div>';
  }
  $('#items').innerHTML = html;
}

function shellItems() {
  var key = view;
  var opts = cats(key).map(function (c) {
    var sel = (lastCat[key] || cats(key)[0]) === c ? ' selected' : '';
    return '<option' + sel + '>' + esc(c) + '</option>';
  }).join('');
  $('#main').innerHTML =
    '<div id="sum" class="sum"></div>' +
    '<form id="addf" class="addf" autocomplete="off">' +
      '<input name="n" placeholder="Ajouter un article…" required>' +
      '<div class="r2"><input name="q" placeholder="Qté"><select name="c">' + opts + '</select><button type="submit" aria-label="Ajouter">＋</button></div>' +
    '</form>' +
    '<input id="q" type="search" placeholder="Rechercher…" value="' + esc(q) + '">' +
    '<div id="flt" class="flt"></div>' +
    '<div id="items"></div>';
}

/* Listes partagées */
function listProgress(l) {
  var its = (l.ids || []).map(item).filter(Boolean);
  var done = its.filter(function (i) { return i.status !== 'achat'; }).length;
  return { n: its.length, done: done, items: its };
}
function renderListes() {
  var h = '';
  if (openList && !listObj(openList)) openList = null;
  if (openList) {
    var l = listObj(openList), p = listProgress(l);
    h += '<div class="dh"><button class="back" type="button" data-act="back" aria-label="Retour">←</button><div><h2>' + esc(l.name) + '</h2><small>' +
      (l.who ? 'Pour ' + esc(l.who) + ' · ' : '') + p.done + ' / ' + p.n + ' pris</small></div></div>';
    h += '<div class="sum">' + summaryHTML(p.items) + '</div>';
    h += p.items.length ? p.items.map(rowHTML).join('') : '<div class="empty">Liste vide.</div>';
    h += '<div class="btns"><button class="btn" type="button" data-act="editlist" data-id="' + l.id + '">Modifier</button>' +
      '<button class="btn sec" type="button" data-act="sharelist" data-id="' + l.id + '">Partager</button>' +
      '<button class="btn red" type="button" data-act="dellist" data-id="' + l.id + '">Supprimer</button></div>';
  } else {
    var ls = S.lists.filter(function (x) { return !x.del; });
    h += '<button class="btn block" type="button" data-act="newlist">＋ Nouvelle liste de courses</button><p style="color:var(--mut);font-size:14px;margin:8px 2px 14px">Choisis des articles à acheter, donne un nom à la liste (ex : « Boucher »). Tout le monde la voit ; celui qui fait les courses coche au fur et à mesure.</p>';
    if (!ls.length) h += '<div class="empty">Aucune liste pour le moment.</div>';
    ls.sort(function (a, b) {
      var fa = isFinished(a) ? 1 : 0, fb = isFinished(b) ? 1 : 0;
      return fa - fb || (b.ts || 0) - (a.ts || 0);
    }).forEach(function (l) {
      var p = listProgress(l), pc = p.n ? p.done / p.n * 100 : 0;
      h += '<div class="card' + (isFinished(l) ? ' fin' : '') + '" data-act="openlist" data-id="' + l.id + '"><h3>' + esc(l.name) + '</h3><small>' +
        (l.who ? 'Pour ' + esc(l.who) + ' · ' : '') + p.done + ' / ' + p.n + ' pris</small><div class="bar"><i class="p" style="width:' + pc + '%"></i></div></div>';
    });
  }
  $('#main').innerHTML = h;
}
function isFinished(l) { var p = listProgress(l); return p.n > 0 && p.done === p.n; }

/* Réglages */
function renderReglages() {
  $('#main').innerHTML =
    '<div class="set"><h3>👤 Qui es-tu ?</h3><label for="sname">Prénom (affiché sur ce que tu coches)</label>' +
    '<input id="sname" value="' + esc(myName()) + '" autocomplete="off"></div>' +
    '<div class="set"><h3>🔑 Jeton GitHub</h3>' +
    '<p>Nécessaire pour modifier (cocher, ajouter…). Sans jeton, tu peux seulement consulter.</p>' +
    '<label for="stoken">Jeton d’accès</label><input id="stoken" type="password" value="' + esc(token) + '" autocomplete="off" placeholder="github_pat_…">' +
    '<button class="btn block" type="button" data-act="savesettings">Enregistrer</button>' +
    '<button class="btn sec block" type="button" data-act="invite">Copier un lien d’invitation</button>' +
    '<p>Le lien contient le jeton : envoie-le uniquement aux personnes du réveillon (message privé).</p></div>' +
    '<div class="set"><h3>🔄 Synchronisation</h3><p id="syncinfo"></p>' +
    '<button class="btn sec block" type="button" data-act="syncnow">Synchroniser maintenant</button></div>' +
    '<div class="set"><h3>🧹 Nettoyage</h3><p>Supprime de l’onglet Courses les articles déjà pris ou rangés.</p>' +
    '<button class="btn red block" type="button" data-act="cleanup">Nettoyer les courses terminées</button></div>';
  refreshSettingsInfo();
}
function refreshSettingsInfo() {
  var el = $('#syncinfo'); if (!el) return;
  var t = 'Dépôt : <code>' + esc(C.owner + '/' + C.repo) + '</code> · fichier <code>' + esc(C.path) + '</code><br>État : <b>' + BADGES[badge] + '</b>';
  if (lastSync) t += ' · dernière synchro ' + lastSync.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  if (lastError === 'auth') t += '<br>Le jeton est refusé ou n’a pas accès au dépôt.';
  else if (lastError) t += '<br>Erreur : ' + esc(lastError);
  el.innerHTML = t;
}

function render() {
  buildListsOf();
  var nl = S.lists.filter(function (l) { return !l.del && !isFinished(l); }).length;
  $('#nl').textContent = nl || '';
  Array.prototype.forEach.call(document.querySelectorAll('#nav button'), function (b) {
    b.classList.toggle('on', b.dataset.v === view);
  });
  if (view === 'listes') { renderListes(); shown = 'listes'; return; }
  if (view === 'reglages') { if (shown !== 'reglages') renderReglages(); shown = 'reglages'; return; }
  if (shown !== view) { shellItems(); shown = view; }
  renderItems();
}

/* ───────────── Feuilles (modales) ───────────── */
function openModal(html, cls) {
  var m = $('#modal');
  m.innerHTML = '<div class="ov" data-act="closeov"></div><div class="sheet ' + (cls || '') + '">' + html + '</div>';
  m.classList.add('on');
}
function closeModal() { var m = $('#modal'); m.classList.remove('on'); m.innerHTML = ''; }

var toastT;
function toast(msg) {
  var t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(function () { t.classList.remove('on'); }, 2600);
}

function itemSheet(id) {
  var it = item(id); if (!it) return;
  var opts = orderedCats(it.list, [it]).map(function (c) { return '<option' + (c === it.cat ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('');
  var g = STK.map(function (k) {
    return '<button type="button" data-act="setst" data-id="' + id + '" data-st="' + k + '" class="' + (it.status === k ? 'on' : '') + '"><span>' + ST[k][0] + '</span>' + ST[k][1] + '</button>';
  }).join('');
  openModal('<h3>' + esc(it.name) + '</h3><div class="stgrid">' + g + '</div>' +
    '<label class="l" for="en">Nom</label><input id="en" value="' + esc(it.name) + '">' +
    '<label class="l" for="eq">Quantité</label><input id="eq" value="' + esc(it.qty) + '">' +
    '<label class="l" for="ec">' + (it.list === 'reveillon' ? 'Section' : 'Rayon') + '</label><select id="ec">' + opts + '</select>' +
    '<div class="btns"><button class="btn" type="button" data-act="saveitem" data-id="' + id + '">Enregistrer</button>' +
    '<button class="btn red" type="button" data-act="delitem" data-id="' + id + '">Supprimer</button></div>');
}

function picker(listId) {
  if (!canEdit()) return;
  var L = listId ? listObj(listId) : null, inList = {};
  if (L) (L.ids || []).forEach(function (i) { inList[i] = 1; });
  var cand = S.items.filter(function (i) { return !i.del && (i.status === 'achat' || inList[i.id]); });
  var h = '<h3>' + (L ? 'Modifier la liste' : 'Nouvelle liste de courses') + '</h3>' +
    '<input id="pn" placeholder="Nom (ex : Boucher, Supermarché…)" value="' + esc(L ? L.name : '') + '" style="margin-top:8px">' +
    '<input id="pw" placeholder="Pour qui ? (facultatif)" value="' + esc(L ? L.who : '') + '" style="margin-top:8px">' +
    '<input id="ps" type="search" placeholder="Filtrer les articles…" style="margin-top:8px">' +
    '<div class="tl"><button type="button" data-act="pall">Tout cocher</button><button type="button" data-act="pnone">Tout décocher</button></div>' +
    '<div class="plist" id="plist">';
  ['reveillon', 'courses'].forEach(function (key) {
    var mine = cand.filter(function (i) { return i.list === key; });
    orderedCats(key, mine).forEach(function (c) {
      var g = mine.filter(function (i) { return i.cat === c; });
      if (!g.length) return;
      h += '<div class="pg"><div class="pgh">' + (key === 'reveillon' ? 'Réveillon' : 'Courses') + ' · ' + esc(c) + '</div>';
      g.forEach(function (i) {
        var others = (listsOf[i.id] || []).filter(function (n) { return !L || n !== L.name; });
        h += '<label class="prow" data-s="' + esc(norm(i.name + ' ' + i.qty)) + '"><input type="checkbox" value="' + i.id + '"' + (inList[i.id] ? ' checked' : '') + '><span>' + esc(i.name) +
          (i.qty ? '<small>' + esc(i.qty) + '</small>' : '') + (others.length ? '<em>déjà dans : ' + esc(others.join(', ')) + '</em>' : '') + '</span></label>';
      });
      h += '</div>';
    });
  });
  if (!cand.length) h += '<div class="empty">Plus rien à acheter 🎉</div>';
  h += '</div><div class="pbar"><button class="btn sec" type="button" data-act="closeov">Annuler</button>' +
    '<button class="btn" type="button" data-act="createlist" data-id="' + (L ? L.id : '') + '">' + (L ? 'Enregistrer' : 'Créer la liste') + '</button></div>';
  openModal(h, 'tall');
}

function listText(l) {
  var p = listProgress(l);
  return '🛒 ' + l.name + (l.who ? ' (pour ' + l.who + ')' : '') + '\n' +
    p.items.map(function (i) { return (i.status === 'achat' ? '☐ ' : '☑ ') + i.name + (i.qty ? ' — ' + i.qty : ''); }).join('\n') +
    '\n\n' + location.href.split('#')[0];
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; }
  catch (e) {
    var ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select();
    var ok = false; try { ok = document.execCommand('copy'); } catch (e2) {}
    ta.remove(); return ok;
  }
}

/* ───────────── Événements ───────────── */
document.addEventListener('click', function (e) {
  var el = e.target.closest('[data-act]'); if (!el) return;
  var a = el.dataset.act, id = el.dataset.id;
  if (a === 'closeov' && !(el.classList.contains('ov') ? e.target === el : true)) return;

  switch (a) {
    case 'nav': view = el.dataset.v; openList = null; shown = ''; render(); window.scrollTo(0, 0); break;
    case 'badge': if (!token) { view = 'reglages'; shown = ''; render(); toast('Ajoute un jeton pour pouvoir modifier'); } else cycle(); break;
    case 'toggle': toggle(id); break;
    case 'open': itemSheet(id); break;
    case 'setst': setStatus(id, el.dataset.st); closeModal(); break;
    case 'filt': FILTER[view] = el.dataset.f; renderItems(); break;
    case 'closeov': closeModal(); break;
    case 'saveitem': {
      var it = item(id); if (!it || !canEdit()) break;
      var nm = $('#en').value.trim(); if (!nm) { toast('Le nom est vide'); break; }
      it.name = nm; it.qty = $('#eq').value.trim(); it.cat = $('#ec').value; it.ts = Date.now();
      closeModal(); commit(); break;
    }
    case 'delitem': {
      var d = item(id); if (!d || !canEdit()) break;
      if (!confirm('Supprimer « ' + d.name + ' » ?')) break;
      d.del = true; d.ts = Date.now(); closeModal(); commit(); break;
    }
    case 'newlist': picker(null); break;
    case 'editlist': picker(id); break;
    case 'openlist': openList = id; render(); window.scrollTo(0, 0); break;
    case 'back': openList = null; render(); break;
    case 'dellist': {
      var l = listObj(id); if (!l || !canEdit()) break;
      if (!confirm('Supprimer la liste « ' + l.name + ' » ? (les articles restent dans l’appli)')) break;
      l.del = true; l.ts = Date.now(); openList = null; commit(); break;
    }
    case 'sharelist': {
      var sl = listObj(id); if (!sl) break;
      var txt = listText(sl);
      if (navigator.share) navigator.share({ text: txt }).catch(function () {});
      else copyText(txt).then(function (ok) { toast(ok ? 'Liste copiée' : 'Copie impossible'); });
      break;
    }
    case 'pall': case 'pnone':
      Array.prototype.forEach.call(document.querySelectorAll('#plist .prow'), function (r) {
        if (r.style.display !== 'none') r.querySelector('input').checked = (a === 'pall');
      });
      break;
    case 'createlist': {
      if (!canEdit()) break;
      var ids = Array.prototype.map.call(document.querySelectorAll('#plist input:checked'), function (i) { return i.value; });
      if (!ids.length) { toast('Coche au moins un article'); break; }
      var name = $('#pn').value.trim() || 'Courses', who = $('#pw').value.trim();
      var L2 = id ? listObj(id) : null;
      if (L2) { L2.name = name; L2.who = who; L2.ids = ids; L2.ts = Date.now(); }
      else { var nl = { id: 'l' + uid(), name: name, who: who, ids: ids, by: myName(), ts: Date.now() }; S.lists.push(nl); openList = nl.id; }
      closeModal(); view = 'listes'; shown = ''; commit(); break;
    }
    case 'savesettings':
      lsSet(KEY.name, $('#sname').value.trim());
      token = $('#stoken').value.trim(); lsSet(KEY.token, token);
      sha = null; etag = null; setBadge(token ? (dirty ? 'wait' : 'sync') : 'ro');
      toast('Enregistré'); cycle(); break;
    case 'invite':
      if (!token) { toast('Enregistre d’abord un jeton'); break; }
      copyText(location.href.split('#')[0] + '#t=' + encodeURIComponent(token)).then(function (ok) { toast(ok ? 'Lien copié' : 'Copie impossible'); });
      break;
    case 'syncnow': cycle(); break;
    case 'cleanup': {
      if (!canEdit()) break;
      var del = active('courses').filter(function (i) { return i.status !== 'achat'; });
      if (!del.length) { toast('Rien à nettoyer'); break; }
      if (!confirm('Supprimer ' + del.length + ' article(s) de la liste Courses ?')) break;
      var now = Date.now(); del.forEach(function (i) { i.del = true; i.ts = now; });
      commit(); toast('Nettoyé'); break;
    }
  }
});

document.addEventListener('submit', function (e) {
  if (e.target.id !== 'addf') return;
  e.preventDefault();
  if (!canEdit()) return;
  var f = e.target, nm = f.n.value.trim(); if (!nm) return;
  lastCat[view] = f.c.value;
  S.items.push({ id: view.slice(0, 2) + uid(), name: nm, qty: f.q.value.trim(), list: view, cat: f.c.value, status: 'achat', by: '', ts: Date.now() });
  f.n.value = ''; f.q.value = '';
  commit();
  var n = $('#addf input[name=n]'); if (n) n.focus();
});

document.addEventListener('input', function (e) {
  if (e.target.id === 'q') { q = e.target.value; renderItems(); }
  if (e.target.id === 'ps') {
    var v = norm(e.target.value);
    Array.prototype.forEach.call(document.querySelectorAll('#plist .prow'), function (r) { r.style.display = r.dataset.s.indexOf(v) >= 0 ? '' : 'none'; });
    Array.prototype.forEach.call(document.querySelectorAll('#plist .pg'), function (g) {
      g.style.display = Array.prototype.some.call(g.querySelectorAll('.prow'), function (r) { return r.style.display !== 'none'; }) ? '' : 'none';
    });
  }
});

/* ───────────── Démarrage ───────────── */
$('#title').textContent = C.titre || 'Courses';
document.title = C.titre || 'Courses';
setBadge(badge);
render();
cycle();
})();
