import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';

// Public settings: this anon key is meant to be in website code.
// Row level security in the database decides what each person can read and change.
const SUPABASE_URL = 'https://jaryqvpyaaidqsjjdsox.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImphcnlxdnB5YWFpZHFzampkc294Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc1OTUzNTksImV4cCI6MjExMzE3MTM1OX0.ZzZv8eOTN2729agxl80ZlnY6DqufdnHN41u6Hbcvs3o';
const sb = createClient(SUPABASE_URL, SUPABASE_KEY);
const BUCKET = 'card-photos';

/* ---------- Helpers ---------- */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const num = v => Number(v) || 0;
const money = v => '$' + num(v).toLocaleString(undefined, {minimumFractionDigits: num(v) % 1 ? 2 : 0, maximumFractionDigits: 2});
const COLORS = ['#1f4e9c', '#c8102e', '#0b6b4f', '#6a3d9a', '#d2691e', '#0e7c86', '#8a1538', '#2f3e46', '#b5651d', '#00539f', '#4b5320', '#b8336a'];
const colorFor = t => { let h = 0; for (const ch of String(t || '?').toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; };
const BALL = '<svg class="ball" viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="12" fill="#fff"/><path d="M6 5q4 8 0 16M20 5q-4 8 0 16" stroke="#d0202f" stroke-width="1.4" fill="none" stroke-dasharray="1.8 1.4"/></svg>';
const ICON_CARDS = '<svg viewBox="0 0 64 64" aria-hidden="true"><rect x="9" y="9" width="32" height="44" rx="6" fill="none" stroke="currentColor" stroke-width="2.5" transform="rotate(-12 25 31)"/><rect x="22" y="10" width="32" height="44" rx="6" fill="none" stroke="currentColor" stroke-width="2.5" transform="rotate(8 38 32)"/></svg>';
const photoOk = p => typeof p === 'string' && /^[0-9a-f-]{36}\/[\w-]{1,80}\.(jpe?g|png|webp)$/i.test(p);
const photoUrl = p => `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${p}`;
const initials = p => String(p || '?').split(/\s+/).filter(w => /^[a-z]/i.test(w)).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
const label = c => [c.year, c.set_name ?? c.set, c.num ? '#' + c.num : ''].filter(Boolean).join(' ');
const hay = c => [c.year, c.set_name, c.player, c.team, c.num].join(' ').toLowerCase();
const listed = c => c.trade || c.sale;
const ask = c => num(c.price) || num(c.value);
const total = cs => (cs || []).reduce((a, c) => a + num(c.value), 0);
const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 3000); };
const errMsg = e => e?.message || String(e);

/* ---------- State ---------- */
const S = {
  user: null, profiles: {}, cards: [], wants: [], offers: [],
  tab: 'binder', friend: null, mine: new Set(), theirs: new Set(), note: '', cash: '',
  q: '', cf: 'all', cs: 'value', mq: '', mf: 'all', ms: 'want', authMode: 'in', editing: null,
};
const me = () => S.user?.id;
const myCards = () => S.cards.filter(c => c.owner === me());
const myWants = () => S.wants.filter(w => w.owner === me());
const cardsOf = id => S.cards.filter(c => c.owner === id);
const nameOf = id => id === me() ? 'You' : (S.profiles[id]?.username || 'A collector');
const sellers = () => [...new Set(S.cards.filter(c => c.owner !== me() && listed(c)).map(c => c.owner))];
const wantHits = (w, cs) => { const toks = String(w.text || '').toLowerCase().split(/[^a-z0-9]+/).filter(t => t.length > 1); return toks.length ? cs.filter(c => listed(c) && toks.every(t => hay(c).includes(t))) : []; };

/* ---------- Data ---------- */
async function loadAll() {
  const [p, c, w, o] = await Promise.all([
    sb.from('profiles').select('id, username'),
    sb.from('cards').select('*').order('created_at', {ascending: false}),
    sb.from('wants').select('*').order('created_at'),
    sb.from('offers').select('*').order('created_at', {ascending: false}),
  ]);
  const err = p.error || c.error || w.error || o.error;
  if (err) { $('#banner').textContent = 'Could not load: ' + errMsg(err); return; }
  S.profiles = Object.fromEntries(p.data.map(x => [x.id, x]));
  S.cards = c.data; S.wants = w.data; S.offers = o.data;
  $('#banner').textContent = '';
  render();
}
let reloadT;
const reloadSoon = () => { clearTimeout(reloadT); reloadT = setTimeout(loadAll, 250); };
let channel;
function subscribe() {
  channel?.unsubscribe();
  channel = sb.channel('card-swap')
    .on('postgres_changes', {event: '*', schema: 'public', table: 'cards'}, reloadSoon)
    .on('postgres_changes', {event: '*', schema: 'public', table: 'offers'}, reloadSoon)
    .on('postgres_changes', {event: '*', schema: 'public', table: 'wants'}, reloadSoon)
    .subscribe();
}

/* ---------- Pieces ---------- */
function tcard(c, o = {}) {
  const chip = o.chip !== undefined ? o.chip : c.sale ? money(ask(c)) : c.trade ? 'Trade' : '';
  const photo = c.photo_path ?? c.photo;
  const tag = o.static ? 'div' : 'button';
  return `<${tag} class="tc${o.static ? ' static' : ''}" style="--c:${colorFor(c.team)}" ${o.attrs || ''}>
    <span class="tc-photo">${photoOk(photo) ? `<img src="${photoUrl(photo)}" alt="" loading="lazy">` : `<span class="ini">${esc(initials(c.player))}</span>${BALL}`}</span>
    <span class="tc-plate"><b>${esc(c.player || 'Unknown player')}</b><small>${esc(c.team || '')}</small></span>
    ${chip ? `<span class="chip${c.sale ? '' : ' trade'}">${esc(chip)}</span>` : ''}
    ${o.pick ? '<span class="tick" aria-hidden="true">✓</span>' : ''}</${tag}>`;
}
const empty = (h, p) => `<div class="empty">${ICON_CARDS}<h3>${h}</h3><div>${p}</div></div>`;
const seg = (key, opts) => `<div class="seg" role="group">${opts.map(([k, l]) => `<button data-seg="${key}" data-v="${k}" aria-pressed="${S[key] === k}">${l}</button>`).join('')}</div>`;
const stats = arr => `<div class="stats">${arr.map(([v, l]) => `<div class="stat"><b>${esc(v)}</b><span>${l}</span></div>`).join('')}</div>`;
const select = (id, cur, opts, lbl) => `<select id="${id}" aria-label="${lbl}">${opts.map(([k, l]) => `<option value="${k}" ${cur === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`;

/* ---------- Sign in ---------- */
function viewAuth() {
  const up = S.authMode === 'up';
  $('#hero').innerHTML = `<div class="auth" style="width:100%">
    <div class="pitch"><img src="logo.svg" alt="" width="96" height="96"><h1>Card Swap</h1><p>Scan your baseball cards, see what your collection is worth, and trade with your friends.</p></div>
    <form class="authcard" id="authForm">
      ${seg('authMode', [['in', 'Sign in'], ['up', 'Create account']])}
      ${up ? '<label>Username<input id="aUser" required minlength="2" maxlength="24" autocomplete="username" placeholder="What friends see"></label>' : ''}
      <label>Email<input id="aEmail" type="email" required autocomplete="email"></label>
      <label>Password<input id="aPass" type="password" required minlength="8" autocomplete="${up ? 'new-password' : 'current-password'}"></label>
      <div class="err" id="aErr" role="alert"></div>
      <button class="btn" id="aGo">${up ? 'Create account' : 'Sign in'}</button>
    </form></div>`;
  $('#view').innerHTML = '';
}
async function doAuth(e) {
  e.preventDefault();
  const email = $('#aEmail').value.trim(), password = $('#aPass').value, btn = $('#aGo');
  btn.disabled = true; $('#aErr').textContent = '';
  try {
    if (S.authMode === 'up') {
      const username = $('#aUser').value.trim();
      const {data, error} = await sb.auth.signUp({email, password, options: {data: {username}}});
      if (error) throw error;
      if (!data.session) $('#aErr').textContent = 'Account created. Check your email to confirm it, then sign in.';
    } else {
      const {error} = await sb.auth.signInWithPassword({email, password});
      if (error) throw error;
    }
  } catch (err) { $('#aErr').textContent = errMsg(err); }
  finally { btn.disabled = false; }
}

/* ---------- Collection ---------- */
function heroBinder() {
  const cs = myCards();
  return `<div><h1>Your collection</h1><p>Every card you own, with what it's worth. Turn on a listing to put a card in the Market.</p></div>
    ${stats([[cs.length, cs.length === 1 ? 'card' : 'cards'], [money(total(cs)), 'total value'], [cs.filter(listed).length, 'listed']])}`;
}
function viewBinder() {
  const q = S.q.toLowerCase(), all = myCards();
  const sorts = {value: (a, b) => num(b.value) - num(a.value), low: (a, b) => num(a.value) - num(b.value), name: (a, b) => String(a.player).localeCompare(b.player)};
  const cs = all.filter(c => (S.cf === 'all' || (S.cf === 'listed' ? listed(c) : !listed(c))) && (!q || hay(c).includes(q))).sort(sorts[S.cs] || sorts.value);
  if (!all.length) return empty('Start your collection', `Scan your first card with your camera, or add it by hand.<br><span style="display:inline-flex;gap:10px;margin-top:12px"><button class="btn scanb" data-act="scan">Scan card</button><button class="btn ghost" data-act="add">Add by hand</button></span>`);
  return `<div class="tools"><input class="search" id="q" type="search" placeholder="Search your cards" value="${esc(S.q)}" aria-label="Search your cards">
    ${seg('cf', [['all', 'All'], ['listed', 'Listed'], ['kept', 'Not listed']])}
    ${select('cs', S.cs, [['value', 'Highest value'], ['low', 'Lowest value'], ['name', 'Name A–Z']], 'Sort')}</div>
    ${cs.length ? `<div class="grid">${cs.map(c => `<div class="item">${tcard(c, {attrs: `data-edit="${esc(c.id)}" aria-label="Edit ${esc(c.player)}"`})}
      <div class="cap"><span class="v"><span>${money(c.value)}</span><span class="note">${esc(c.cond || '')}</span></span><span class="s">${esc(label(c) || '—')}</span>
      ${c.received_from ? `<span class="s">From ${esc(nameOf(c.received_from))}</span>` : ''}</div></div>`).join('')}</div>`
      : empty('No matches', 'Try another search or filter.')}`;
}

/* ---------- Market ---------- */
function heroMarket() {
  const n = S.cards.filter(c => c.owner !== me() && listed(c)).length, s = sellers().length;
  return `<div><h1>Market</h1><p>Cards other collectors are selling or trading. Tap one to make an offer with your cards, cash, or both.</p></div>
    ${stats([[n, 'cards listed'], [s, s === 1 ? 'seller' : 'sellers']])}`;
}
function viewMarket() {
  const q = S.mq.toLowerCase(), others = S.cards.filter(c => c.owner !== me() && listed(c));
  const wanted = new Set(myWants().flatMap(w => wantHits(w, others)).map(c => c.id));
  const items = others.filter(c => (S.mf === 'all' || (S.mf === 'sale' ? c.sale : c.trade)) && (!q || hay(c).includes(q)));
  const sorts = {want: (a, b) => wanted.has(b.id) - wanted.has(a.id) || ask(b) - ask(a), low: (a, b) => ask(a) - ask(b), high: (a, b) => ask(b) - ask(a)};
  items.sort(sorts[S.ms] || sorts.want);
  if (!others.length) return empty('Nothing listed yet', 'Send this website to your friends. When they list cards for sale or trade, they show up here.');
  return `<div class="tools"><input class="search" id="mq" type="search" placeholder="Search players, sets, teams" value="${esc(S.mq)}" aria-label="Search the market">
    ${seg('mf', [['all', 'All'], ['sale', 'For sale'], ['trade', 'For trade']])}
    ${select('ms', S.ms, [['want', 'Best for you'], ['low', 'Price: low to high'], ['high', 'Price: high to low']], 'Sort')}</div>
    ${items.length ? `<div class="grid">${items.map(c => `<div class="item">${tcard(c, {attrs: `data-offer="${esc(c.owner)}" data-card="${esc(c.id)}" aria-label="Make an offer on ${esc(c.player)}"`})}
      <div class="cap"><span class="v"><span>${c.sale ? money(ask(c)) : 'Trade only'}</span></span><span class="s">${esc(label(c) || c.team || '')}</span>
      <span class="s">${wanted.has(c.id) ? '<span class="want">On your want list · </span>' : ''}${esc(nameOf(c.owner))}</span></div></div>`).join('')}</div>`
      : empty('Nothing matches', 'Try another search or filter.')}`;
}

/* ---------- Offer builder ---------- */
function heroOffer() {
  return `<div><button class="back" data-tab="market">← Back to Market</button><h1>Offer to ${esc(nameOf(S.friend))}</h1><p>Pick what you want, then what you'll give. Add cash if you like.</p></div>`;
}
function viewOffer() {
  const theirs = cardsOf(S.friend).filter(listed), mineAll = [...myCards()].sort((a, b) => (listed(b) - listed(a)) || num(b.value) - num(a.value));
  const give = mineAll.filter(c => S.mine.has(c.id)), get = theirs.filter(c => S.theirs.has(c.id));
  const cash = Math.max(0, num(S.cash)), g = total(give) + cash, r = total(get), sum = g + r || 1;
  const asking = get.reduce((a, c) => a + (c.sale ? ask(c) : 0), 0);
  const diff = r - g, fair = Math.abs(diff) <= Math.max(g, r) * 0.15;
  const verdict = !get.length ? 'Pick a card you want.' : !give.length && !cash ? 'Now add your cards or cash.'
    : fair ? 'Looks fair' : diff > 0 ? `You get ${money(diff)} more in value` : `You give ${money(-diff)} more in value`;
  const pick = (c, side) => `<div class="item">${tcard(c, {pick: true, chip: side === 'theirs' && c.sale ? money(ask(c)) : '', attrs: `data-pick="${side}" data-id="${esc(c.id)}" aria-pressed="${(side === 'mine' ? S.mine : S.theirs).has(c.id)}" aria-label="${esc(c.player)}"`})}
    <div class="cap"><span class="v"><span>${money(c.value)}</span></span><span class="s">${esc(label(c))}</span></div></div>`;
  return `<div class="pair">
      <div class="side"><h3><span>You get</span><span class="note">${theirs.length} listed</span></h3>${theirs.length ? `<div class="grid sm">${theirs.map(c => pick(c, 'theirs')).join('')}</div>` : empty('Nothing listed', 'They have no cards for sale or trade right now.')}</div>
      <div class="side"><h3><span>You give</span><span class="note">or just cash</span></h3>${mineAll.length ? `<div class="grid sm">${mineAll.map(c => pick(c, 'mine')).join('')}</div>` : empty('No cards yet', 'You can still offer cash.')}</div>
    </div>
    <div class="dock">
      <div class="tot"><span>You give <b>${money(g)}</b></span><strong>${esc(verdict)}</strong><span>You get <b>${money(r)}</b></span></div>
      <div class="scale" aria-hidden="true"><i style="width:${g / sum * 100}%;background:var(--red)"></i><i style="width:${r / sum * 100}%;background:var(--sel)"></i></div>
      ${asking ? `<div class="note">Their asking price for what you picked: <b>${money(asking)}</b></div>` : ''}
      <div class="fields">
        <label>Cash ($)<input id="tCash" type="number" min="0" step="0.01" inputmode="decimal" value="${esc(S.cash)}" placeholder="0"></label>
        <label>Message<input id="tNote" value="${esc(S.note)}" placeholder="Swap at lunch?" maxlength="200"></label>
        <button class="btn" data-act="propose" ${(give.length || cash) && get.length ? '' : 'disabled'}>Send offer</button>
      </div>
    </div>`;
}

/* ---------- Offers ---------- */
function heroTrades() {
  const os = S.offers;
  return `<div><h1>Offers</h1><p>Offers you've sent and received. When an offer is accepted, the cards move between collections right away.</p></div>
    ${stats([[os.filter(o => o.status === 'pending' && o.to_user === me()).length, 'waiting on you'], [os.filter(o => o.status === 'pending' && o.from_user === me()).length, 'sent'], [os.filter(o => o.status === 'accepted').length, 'completed']])}`;
}
function offerCard(t) {
  const out = t.from_user === me(), other = out ? t.to_user : t.from_user, cash = num(t.cash);
  const youGive = out ? t.give : t.get, youGet = out ? t.get : t.give;
  const lines = (cs, pay) => (cs || []).map(c => `<div class="line" style="--c:${colorFor(c.team)}"><i></i><span>${esc(c.player)} <span class="note">${esc(label(c))}</span></span>${money(c.value)}</div>`).join('')
    + (pay && cash ? `<div class="line" style="--c:var(--ok)"><i></i><span>Cash, paid in person</span>${money(cash)}</div>` : '');
  const [st, cls] = ({pending: out ? ['Waiting for them', ''] : ['Your move', 'act'], accepted: ['Done', 'done'], declined: ['Declined', ''], cancelled: ['Cancelled', ''], failed: ['Cards no longer available', '']})[t.status] || [t.status, ''];
  const acts = t.status !== 'pending' ? '' : out ? `<button class="btn ghost" data-tr="cancel" data-id="${esc(t.id)}">Cancel offer</button>`
    : `<button class="btn ghost" data-tr="decline" data-id="${esc(t.id)}">Decline</button><button class="btn ok" data-tr="accept" data-id="${esc(t.id)}">Accept</button>`;
  return `<article class="offer"><header><b>${out ? 'To' : 'From'} ${esc(nameOf(other))}</b><span class="st ${cls}">${esc(st)}</span></header>
    ${t.note ? `<q>${esc(t.note)}</q>` : ''}
    <div class="swap"><div><h4>You give · ${money(total(youGive) + (out ? cash : 0))}</h4>${lines(youGive, out) || '<span class="note">Nothing</span>'}</div><div class="ar" aria-hidden="true">⇄</div>
    <div><h4>You get · ${money(total(youGet) + (out ? 0 : cash))}</h4>${lines(youGet, !out) || '<span class="note">Nothing</span>'}</div></div>
    ${acts ? `<div class="acts">${acts}</div>` : ''}</article>`;
}
function viewTrades() {
  const open = S.offers.filter(t => t.status === 'pending').sort((a, b) => (b.to_user === me()) - (a.to_user === me())), past = S.offers.filter(t => t.status !== 'pending');
  return `${open.length ? `<div class="list">${open.map(offerCard).join('')}</div>` : empty('No open offers', 'Find a card in the Market to make one.')}
    ${past.length ? `<h2 style="margin:36px 0 14px;font-size:20px">History</h2><div class="list">${past.slice(0, 30).map(offerCard).join('')}</div>` : ''}`;
}

/* ---------- Wants ---------- */
function heroWants() {
  const others = S.cards.filter(c => c.owner !== me()), ws = myWants(), found = ws.filter(w => wantHits(w, others).length).length;
  return `<div><h1>Want list</h1><p>Cards you're hunting for. Card Swap checks everyone's listings and tells you who has them.</p></div>
    ${stats([[ws.length, 'wanted'], [found, 'available now']])}`;
}
function viewWants() {
  const ws = myWants(), others = S.cards.filter(c => c.owner !== me());
  return `<form class="tools" id="wantForm"><input id="wantIn" class="search" style="max-width:520px" placeholder="e.g. 2011 Topps Update Mike Trout" maxlength="120" aria-label="Card you want"><button class="btn">Add to list</button></form>
    ${ws.length ? `<div class="list">${ws.map(w => {
      const hits = wantHits(w, others);
      return `<div class="wrow"><b>${esc(w.text)}</b>
        ${hits.length ? hits.map(c => `<button class="hit" data-offer="${esc(c.owner)}" data-card="${esc(c.id)}">${esc(nameOf(c.owner))} has it · ${c.sale ? money(ask(c)) : 'trade'}</button>`).join('') : '<span class="note">Not listed by anyone yet</span>'}
        <button class="x" data-unwant="${esc(w.id)}" aria-label="Remove ${esc(w.text)}">✕</button></div>`;
    }).join('')}</div>` : empty('Nothing on your list', 'Add a player or a specific card above.')}`;
}

/* ---------- Render ---------- */
const VIEWS = {binder: [heroBinder, viewBinder], market: [heroMarket, viewMarket], offer: [heroOffer, viewOffer], trades: [heroTrades, viewTrades], wants: [heroWants, viewWants]};
function render() {
  const signedIn = !!S.user;
  $('#tabs').hidden = $('#acts').hidden = !signedIn;
  if (!signedIn) return viewAuth();
  if (S.tab === 'offer' && !cardsOf(S.friend).length) S.tab = 'market';
  const open = S.offers.filter(t => t.status === 'pending' && t.to_user === me()).length, cur = S.tab === 'offer' ? 'market' : S.tab;
  $('#tabs').innerHTML = [['binder', 'Collection'], ['market', 'Market'], ['trades', 'Offers', open], ['wants', 'Want list']]
    .map(([k, l, n]) => `<button role="tab" data-tab="${k}" aria-selected="${cur === k}">${l}${n ? `<span class="n">${n}</span>` : ''}</button>`).join('');
  const name = S.profiles[me()]?.username || '';
  $('#whoName').textContent = name; $('#whoIni').textContent = (name[0] || '?').toUpperCase(); $('#menuEmail').textContent = S.user.email || '';
  const [h, v] = VIEWS[S.tab] || VIEWS.binder;
  const f = document.activeElement?.id, pos = f && document.activeElement.selectionStart;
  $('#hero').innerHTML = h();
  $('#view').innerHTML = v();
  if (f && !$('#dlg').open) { const el = document.getElementById(f); if (el && el !== document.activeElement) { el.focus(); try { el.setSelectionRange(pos, pos); } catch {} } }
}

/* ---------- Card form ---------- */
const F = {Player: 'player', Year: 'year', Num: 'num', Set: 'set_name', Team: 'team', Cond: 'cond', Value: 'value', Price: 'price'};
let pending = null; // {blob, url} photo waiting to be saved
const syncPrice = () => { $('#priceRow').hidden = !$('#fSale').checked; };
function setPending(blob, path) {
  if (pending?.url) URL.revokeObjectURL(pending.url);
  pending = blob ? {blob, url: URL.createObjectURL(blob)} : null;
  const src = pending ? pending.url : photoOk(path) ? photoUrl(path) : '';
  $('#pv').hidden = !src; $('#camIco').hidden = !!src; if (src) $('#pv').src = src;
  $('#photoHead').textContent = pending ? 'Photo added' : src ? 'Change the photo' : 'Take a photo of the card';
  $('#photoMsg').textContent = pending ? 'It goes on your card when you save.' : 'The photo goes on your card.';
}
function openCard(id, blob) {
  const c = id ? S.cards.find(x => x.id === id && x.owner === me()) : null;
  S.editing = c ? c.id : 'new';
  $('#dlgTitle').textContent = c ? 'Edit card' : 'Add a card';
  for (const [k, f] of Object.entries(F)) $('#f' + k).value = c ? (f === 'value' || f === 'price' ? (num(c[f]) || '') : (c[f] ?? '')) : (k === 'Cond' ? 'Near mint' : '');
  $('#fTrade').checked = !!c?.trade; $('#fSale').checked = !!c?.sale; syncPrice();
  $('#delBtn').hidden = !c; $('#delBtn').textContent = 'Delete card'; delete $('#delBtn').dataset.armed;
  setPending(blob || null, c?.photo_path);
  if (!$('#dlg').open) $('#dlg').showModal();
  if (blob) $('#fPlayer').focus();
}
function closeCard() { setPending(null); S.editing = null; if ($('#dlg').open) $('#dlg').close(); }

async function saveCard(e) {
  e.preventDefault();
  const btn = $('#saveBtn'); btn.disabled = true;
  try {
    const row = {};
    for (const [k, f] of Object.entries(F)) row[f] = $('#f' + k).value.trim();
    row.value = num(row.value); row.price = num(row.price) || null;
    row.trade = $('#fTrade').checked; row.sale = $('#fSale').checked;
    for (const f of ['year', 'num', 'set_name', 'team']) if (!row[f]) row[f] = null;
    if (pending) {
      btn.textContent = 'Saving photo…';
      const path = `${me()}/${crypto.randomUUID()}.jpg`;
      const {error} = await sb.storage.from(BUCKET).upload(path, pending.blob, {contentType: 'image/jpeg', upsert: false});
      if (error) throw error;
      row.photo_path = path;
    }
    const isNew = S.editing === 'new';
    const {error} = isNew ? await sb.from('cards').insert(row) : await sb.from('cards').update(row).eq('id', S.editing);
    if (error) throw error;
    closeCard(); toast(isNew ? 'Added to your collection' : 'Card updated'); loadAll();
  } catch (err) { toast('Could not save: ' + errMsg(err)); }
  finally { btn.disabled = false; btn.textContent = 'Save card'; }
}
async function deleteCard() {
  const b = $('#delBtn');
  if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Tap again to delete'; return; }
  const c = S.cards.find(x => x.id === S.editing);
  const {error} = await sb.from('cards').delete().eq('id', S.editing);
  if (error) return toast('Could not delete: ' + errMsg(error));
  if (c?.photo_path?.startsWith(me() + '/')) sb.storage.from(BUCKET).remove([c.photo_path]);
  closeCard(); toast('Card removed'); loadAll();
}

/* ---------- Camera ---------- */
let stream = null, facing = 'environment', shotBlob = null, camFor = null;
let camTry = 0;
const camErrors = {
  NotAllowedError: 'Chrome is blocking the camera for this site. Click the camera icon at the right end of the address bar, choose Allow, then Try again.',
  SecurityError: 'Chrome is blocking the camera for this site. Click the camera icon at the right end of the address bar, choose Allow, then Try again.',
  NotFoundError: "No camera was found. Plug in a webcam and Try again, or use Upload a photo.",
  NotReadableError: 'Your camera is busy. Another app is using it (a screen recorder like Radeon ReLive, Zoom, Teams or the Camera app). Close it, then Try again.',
  AbortError: 'Your camera is busy or was turned off. Close other apps using it, then Try again.',
};
async function getStream() {
  // Try smooth (60 fps at 720p) first, then simpler requests, so one picky webcam setting never stops the camera.
  const attempts = [
    {facingMode: {ideal: facing}, width: {ideal: 1280}, height: {ideal: 720}, frameRate: {ideal: 60, min: 30}},
    {facingMode: {ideal: facing}, width: {ideal: 1280}, height: {ideal: 720}, frameRate: {ideal: 60}},
    true,
  ];
  let last;
  for (const video of attempts) {
    try { return await navigator.mediaDevices.getUserMedia({video, audio: false}); }
    catch (err) { last = err; if (['NotAllowedError', 'SecurityError', 'NotFoundError'].includes(err?.name)) break; }
  }
  throw last;
}
async function startCamera() {
  stopCamera();
  const my = ++camTry;
  $('#snap').disabled = true; $('#camRetry').hidden = true; $('#camMsg').textContent = 'Starting camera…';
  if (!navigator.mediaDevices?.getUserMedia) { $('#camMsg').textContent = "This browser can't use a camera here. Use Upload a photo."; return; }
  // If Chrome is waiting for permission, say where to click.
  const nudge = setTimeout(() => { if (my === camTry && !stream) $('#camMsg').textContent = 'Waiting for camera permission. Look for the box at the top-left of Chrome and click Allow.'; }, 2500);
  try {
    const s = await getStream();
    if (my !== camTry || !$('#camDlg').open) { s.getTracks().forEach(t => t.stop()); return; }
    stream = s;
    const v = $('#video'); v.srcObject = stream; await v.play();
    const fps = Math.round(stream.getVideoTracks()[0]?.getSettings?.().frameRate || 0);
    $('#snap').disabled = false; $('#camMsg').textContent = 'Line the card up inside the frame' + (fps ? ` · ${fps} fps` : '');
    const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
    $('#flip').hidden = cams.length < 2;
  } catch (err) {
    if (my !== camTry) return;
    console.warn('Camera error', err);
    $('#camMsg').textContent = (camErrors[err?.name] || "Couldn't start the camera. Try again, or use Upload a photo.") + (err?.name ? ` (${err.name})` : '');
    $('#camRetry').hidden = false;
  } finally { clearTimeout(nudge); }
}
function stopCamera() { stream?.getTracks().forEach(t => t.stop()); stream = null; const v = $('#video'); if (v) v.srcObject = null; }
function openCamera(forId = null) {
  camFor = forId; shotBlob = null;
  $('#shot').hidden = true; $('#video').hidden = false; $('#guide').hidden = false; $('#camLive').hidden = false; $('#camDone').hidden = true;
  const d = $('#camDlg');
  if (!d.open) { try { d.showModal(); } catch { d.show(); } }
  startCamera();
}
function closeCamera() { camTry++; stopCamera(); if ($('#camDlg').open) $('#camDlg').close(); }
function showShot(blob) {
  shotBlob = blob; stopCamera();
  const img = $('#shot'); if (img.src) URL.revokeObjectURL(img.src); img.src = URL.createObjectURL(blob);
  img.hidden = false; $('#video').hidden = true; $('#guide').hidden = true; $('#camLive').hidden = true; $('#camDone').hidden = false;
  $('#camMsg').textContent = '';
}
const toJpeg = cv => new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error('Could not make the photo')), 'image/jpeg', 0.88));
async function snapPhoto() {
  // Crop to the on-screen card frame, then size to 750 × 1050.
  const v = $('#video'), box = v.getBoundingClientRect(), g = $('#guide').getBoundingClientRect();
  const scale = Math.max(box.width / v.videoWidth, box.height / v.videoHeight); // object-fit: cover
  const offX = (v.videoWidth * scale - box.width) / 2, offY = (v.videoHeight * scale - box.height) / 2;
  const sx = (g.left - box.left + offX) / scale, sy = (g.top - box.top + offY) / scale, sw = g.width / scale, sh = g.height / scale;
  const cv = document.createElement('canvas'); cv.width = 750; cv.height = 1050;
  cv.getContext('2d').drawImage(v, sx, sy, sw, sh, 0, 0, 750, 1050);
  showShot(await toJpeg(cv));
}
async function fromFile(file) {
  const img = await createImageBitmap(file, {imageOrientation: 'from-image'}), k = Math.min(1, 1400 / Math.max(img.width, img.height));
  const cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
  cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
  showShot(await toJpeg(cv));
}

/* ---------- Offers ---------- */
async function propose() {
  const give = [...S.mine].filter(id => myCards().some(c => c.id === id)), get = [...S.theirs].filter(id => cardsOf(S.friend).some(c => c.id === id && listed(c)));
  const {error} = await sb.rpc('make_offer', {p_to: S.friend, p_give: give, p_get: get, p_cash: Math.max(0, num(S.cash)), p_note: S.note});
  if (error) return toast(errMsg(error));
  S.mine.clear(); S.theirs.clear(); S.note = ''; S.cash = ''; S.friend = null; S.tab = 'trades';
  toast('Offer sent'); scrollTo(0, 0); loadAll();
}
async function respond(id, action) {
  const {data, error} = await sb.rpc('respond_offer', {p_id: id, p_action: action});
  if (error) return toast(errMsg(error));
  toast({accepted: 'Deal done! The cards have switched collections.', declined: 'Offer declined', cancelled: 'Offer cancelled', failed: 'Some of those cards are no longer available'}[data] || 'Updated');
  loadAll();
}

/* ---------- Events ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (!b.closest('#menu') && b.id !== 'whoBtn') { $('#menu').hidden = true; $('#whoBtn').setAttribute('aria-expanded', 'false'); }
  if (b.closest('dialog')) return;
  if (b.dataset.seg) { e.preventDefault(); S[b.dataset.seg] = b.dataset.v; render(); return; }
  if (!S.user) return;
  if (b.dataset.tab) { S.tab = b.dataset.tab; S.friend = null; render(); scrollTo(0, 0); return; }
  if (b.dataset.edit) return openCard(b.dataset.edit);
  if (b.dataset.offer) { S.friend = b.dataset.offer; S.tab = 'offer'; S.mine.clear(); S.theirs = new Set([b.dataset.card]); S.cash = ''; S.note = ''; render(); scrollTo(0, 0); return; }
  if (b.dataset.pick) { const set = b.dataset.pick === 'mine' ? S.mine : S.theirs; set.has(b.dataset.id) ? set.delete(b.dataset.id) : set.add(b.dataset.id); render(); return; }
  if (b.dataset.unwant) { sb.from('wants').delete().eq('id', b.dataset.unwant).then(({error}) => error ? toast(errMsg(error)) : loadAll()); return; }
  if (b.dataset.tr) return respond(b.dataset.id, b.dataset.tr);
  if (b.dataset.act === 'add') openCard(null);
  else if (b.dataset.act === 'scan') openCamera();
  else if (b.dataset.act === 'propose') propose();
});
$('#whoBtn').addEventListener('click', () => { const m = $('#menu'); m.hidden = !m.hidden; $('#whoBtn').setAttribute('aria-expanded', String(!m.hidden)); });
$('#signOut').addEventListener('click', () => { $('#menu').hidden = true; sb.auth.signOut(); });
document.addEventListener('input', e => {
  const id = e.target.id;
  if (id === 'q' || id === 'mq') { S[id] = e.target.value; render(); }
  else if (id === 'cs' || id === 'ms') { S[id] = e.target.value; render(); }
  else if (id === 'tNote') S.note = e.target.value;
  else if (id === 'tCash') { S.cash = e.target.value; render(); }
});
document.addEventListener('submit', async e => {
  if (e.target.id === 'authForm') return doAuth(e);
  if (e.target.id !== 'wantForm') return;
  e.preventDefault();
  const v = $('#wantIn').value.trim(); if (!v) return;
  const {error} = await sb.from('wants').insert({text: v});
  if (error) return toast(errMsg(error));
  toast('Added to your want list'); loadAll();
});
$('#cardForm').addEventListener('submit', saveCard);
$('#cancelBtn').addEventListener('click', closeCard);
$('#closeX').addEventListener('click', closeCard);
$('#fSale').addEventListener('change', syncPrice);
$('#delBtn').addEventListener('click', deleteCard);
$('#dlg').addEventListener('close', () => { setPending(null); S.editing = null; });
$('#photoBtn').addEventListener('click', () => openCamera(S.editing));
$('#camClose').addEventListener('click', closeCamera);
$('#camDlg').addEventListener('close', stopCamera);
$('#snap').addEventListener('click', () => snapPhoto().catch(err => toast(errMsg(err))));
$('#camRetry').addEventListener('click', startCamera);
$('#flip').addEventListener('click', () => { facing = facing === 'environment' ? 'user' : 'environment'; startCamera(); });
$('#retake').addEventListener('click', () => openCamera(camFor));
$('#fileIn').addEventListener('change', e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) fromFile(f).catch(() => toast("Couldn't open that photo")); });
$('#usePhoto').addEventListener('click', () => {
  const blob = shotBlob; closeCamera();
  if (!blob) return;
  if ($('#dlg').open) setPending(blob); else openCard(camFor && camFor !== 'new' ? camFor : null, blob);
});

/* ---------- Start ---------- */
sb.auth.onAuthStateChange((_event, session) => {
  const was = S.user?.id; S.user = session?.user || null;
  if (S.user && S.user.id !== was) { $('#banner').textContent = 'Loading your collection…'; subscribe(); loadAll(); }
  if (!S.user) { channel?.unsubscribe(); Object.assign(S, {cards: [], wants: [], offers: [], profiles: {}, tab: 'binder'}); }
  render();
});
render();
