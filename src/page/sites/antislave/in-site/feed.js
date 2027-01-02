/* ---- Antislave's parts of the scripts that read its chat page for ALL (in-site/feed.js has the shared part of each),
   and the ones that answer its cookie question and get its intro out of the way ----
   Each one runs inside an Antislave page, as text (see "Scripts that run inside the sites" in src/page/README.md): it
   can't use anything outside itself, only what it's given. site.js plugs them in (its inSite slot, cookieJs and
   playerFitJs), and the page passes them to in-site/feed.js's agents as it builds the script (sites/in-site.js).

   Its chat page (www.antislave.com/popout/<name>/chat) has two connections: Supabase's realtime websocket
   (api.antislave.com/realtime/v1/websocket), which brings every line of its chat as a new row of its chat_messages
   table, and, for a streamer with a Kick channel, Kick's own chat (Pusher), which the page draws Kick's lines from.
   chat_messages has them all, each with where it was said (source: 'antislave', or 'kick', 'twitch', 'x' for a line
   its relay copied in from the streamer's chat there), so ALL reads that one; from Kick's it only takes deletions and
   bans (the relayed lines' own). Its REST answers (api.antislave.com/rest/v1) need the site's public key (apikey: the
   "anon" key in its own script, the same for everyone; src/main/sites/antislave/site.js reads it afresh if it
   changes). */

// feedAgent's tap: each text its connections bring. Supabase's realtime frames are JSON arrays,
// [join_ref, ref, topic, event, payload] (its newer form; the older one is an object { topic, event, payload }), and a
// new row is event "postgres_changes" with payload.data { table, type, record }. Passed on (push), a thing at a time:
// { t: 'message', r: <its chat_messages row>, emotes } (emotes: the pictures its page has for the "[emote:name]" words
// in it, asked of the page a moment later, once it has drawn them), { t: 'clear', r } (channel_chat_clears: someone's
// lines cleared, or the whole chat's), { t: 'hide', id } (a line taken down: its Kick id), { t: 'pin', p } | { t: 'unpin' }
// (its pin asked again when pinned_messages changes: that table's changes come for every channel), and Kick's
// { t: 'kick', ev, d } (a Kick line deleted, someone banned there, its chat cleared). Every kind counted for Settings ›
// Developer › Chat events (a row: its table, a line with where it was said, 'chat_messages:kick'; Kick's: 'kick:<event>').
// Its AutoMod's holds, for the channel's moderators: while you're signed in, its automod_pending (with your login, as its
// own moderators' view asks it) every 20 s, each new hold passed on as { t: 'held_item', r } and one gone from it since
// as { t: 'held_gone', id } (allowed or denied: it doesn't say which, nor by whom). Refused (not a moderator), it
// isn't asked again. heard.stopHeld stops asking.
// -> heard(text)
function antislaveTap({ push, sample }){
  const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzg3MjcwODExLCJleHAiOjE5NDQ5NTA4MTF9.uEDtPP3BPNLvVzwhmVyRbfjz6H6YRLbmFfB2sDJrkJ4';
  const name = ((location.pathname.match(/^\/popout\/([^/]+)\/chat/i) || [])[1] || '').toLowerCase();
  // the pictures its page shows for its own emotes' names (its emote bar, picker and lines)
  const pics = names => {
    const out = {};
    if (!names.length) return out;
    document.querySelectorAll('img[alt]').forEach(i => { const a = i.getAttribute('alt'); if (names.includes(a) && !out[a] && /^https:\/\//.test(i.src || '')) out[a] = i.src; });
    return out;
  };
  const words = r => [...new Set((String(r.content || '').match(/\[emote:[A-Za-z0-9_]{1,64}\]/g) || []).map(x => x.slice(7, -1)))];
  // where each person last said something (its line's source), for ALL's mod actions (antislaveModAction)
  const sources = window.__kmvAsSources = window.__kmvAsSources || {};
  const message = r => {
    if (r.username) sources[String(r.username).toLowerCase()] = String(r.source || 'antislave');
    const w = words(r), now = pics(w);
    if (Object.keys(now).length === w.length) return push({ t: 'message', r, emotes: now });
    setTimeout(() => push({ t: 'message', r, emotes: pics(w) }), 400);   // (its line drawn first, with them)
  };
  // its pin, asked again (one question however many changes come at once); only a change is passed on
  let pinWas = null, pinTimer = 0;
  const pin = () => { clearTimeout(pinTimer); pinTimer = setTimeout(() => {
    if (!name) return;
    fetch('https://api.antislave.com/rest/v1/channel_pin?select=author,author_source,author_badges,author_color,content,pinned_at&channel=ilike.' + encodeURIComponent(name), { headers: { apikey: KEY } })
      .then(r => r.json()).then(rows => {
        const p = Array.isArray(rows) && rows[0] && rows[0].content ? rows[0] : null, key = p ? p.pinned_at + '|' + p.content : '';
        if (pinWas !== null && key === pinWas) return;
        const first = pinWas === null;
        pinWas = key;
        if (first) return;   // (the pin as ALL starts is pinAgent's)
        push(p ? { t: 'pin', p } : { t: 'unpin' });
      }).catch(() => {});
  }, 500); };
  const supabase = d => {
    const [topic, event, payload] = Array.isArray(d) ? [d[2], d[3], d[4]] : [d.topic, d.event, d.payload];
    if (typeof topic !== 'string' || typeof event !== 'string') return false;
    const data = payload && payload.data;
    if (event === 'postgres_changes' && data && typeof data.table === 'string'){
      const r = data.record || {};
      sample(data.table + (data.table === 'chat_messages' ? ':' + (r.source || '?') : ''), JSON.stringify(d));
      if (data.table === 'chat_messages' && data.type === 'INSERT' && r.id) message(r);
      else if (data.table === 'channel_chat_clears' && data.type === 'INSERT') push({ t: 'clear', r });
      else if (data.table === 'hidden_messages'){ const h = data.type === 'DELETE' ? null : r; if (h && h.kick_id) push({ t: 'hide', id: String(h.kick_id) }); }
      else if (data.table === 'pinned_messages') pin();
      return true;
    }
    sample(event === 'broadcast' && payload && payload.event ? 'broadcast:' + payload.event : event, JSON.stringify(d));
    return true;
  };
  // Kick's chat (Pusher: { event, data (JSON text), channel })
  const KICK = { MessageDeletedEvent: 1, UserBannedEvent: 1, ChatroomClearEvent: 1 };
  const kick = d => {
    if (typeof d.event !== 'string') return;
    const ev = d.event.replace(/^App\\Events\\/, '');
    sample('kick:' + ev, JSON.stringify(d));
    if (!KICK[ev]) return;
    let data = d.data; try { if (typeof data === 'string') data = JSON.parse(data); } catch (e) { return; }
    push({ t: 'kick', ev, d: data || {} });
  };
  const heard = text => {
    let d; try { d = JSON.parse(text); } catch (e) { return; }
    if (!d || typeof d !== 'object') return;
    if (!supabase(d) && !Array.isArray(d)) kick(d);
  };
  let heldWas = null, heldTimer = 0;
  const stopHeld = () => { clearInterval(heldTimer); heldTimer = 0; };
  const held = async () => {
    let tok = '';
    try { tok = (JSON.parse(localStorage.getItem('sb-api-auth-token') || 'null') || {}).access_token || ''; } catch (e) {}
    if (!name || !tok) return;
    try {
      const r = await fetch('https://api.antislave.com/rest/v1/rpc/automod_pending', { method: 'POST',
        headers: { apikey: KEY, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_channel: name }) });
      const rows = r.ok ? await r.json() : null;
      if (!Array.isArray(rows)){ if (!r.ok && r.status < 500) stopHeld(); return; }   // (refused: not a moderator here)
      const now = new Set();
      rows.forEach(x => { if (!x || x.id === undefined || x.id === null) return; const id = String(x.id); now.add(id); if (!heldWas || !heldWas.has(id)) push({ t: 'held_item', r: x }); });
      if (heldWas) heldWas.forEach(id => { if (!now.has(id)) push({ t: 'held_gone', id }); });
      heldWas = now;
    } catch (e) {}
  };
  pin();   // (its pin as ALL starts: only a change after that is news)
  if (typeof localStorage !== 'undefined'){ held(); heldTimer = setInterval(held, 20000); }
  heard.stopHeld = stopHeld;
  return heard;
}

// pinAgent's part: the pin up as ALL starts (its channel_pin row). -> [{ t: 'pin', p }] or null
async function antislavePins(name){
  const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzg3MjcwODExLCJleHAiOjE5NDQ5NTA4MTF9.uEDtPP3BPNLvVzwhmVyRbfjz6H6YRLbmFfB2sDJrkJ4';
  if (!name) return null;
  const rows = await (await fetch('https://api.antislave.com/rest/v1/channel_pin?select=author,author_source,author_badges,author_color,content,pinned_at&channel=ilike.' + encodeURIComponent(String(name).toLowerCase()), { headers: { apikey: KEY } })).json();
  return Array.isArray(rows) && rows[0] && rows[0].content ? [{ t: 'pin', p: rows[0] }] : null;
}

// shownAgent's part: the lines its chat already shows, as its connection would have brought them: its own history
// (its chat_history, the rows its page loads with, oldest first). -> [{ t: 'message', r, emotes }] (none: [])
async function antislaveShown({ name }){
  const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzg3MjcwODExLCJleHAiOjE5NDQ5NTA4MTF9.uEDtPP3BPNLvVzwhmVyRbfjz6H6YRLbmFfB2sDJrkJ4';
  if (!name) return [];
  const r = await fetch('https://api.antislave.com/rest/v1/rpc/chat_history', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_channel: String(name).toLowerCase(), p_limit: 100 }) });
  const rows = r.ok ? await r.json() : [];
  const pics = {};
  document.querySelectorAll('img[alt]').forEach(i => { const a = i.getAttribute('alt'); if (a && !pics[a] && /^https:\/\//.test(i.src || '')) pics[a] = i.src; });
  return (Array.isArray(rows) ? rows : []).filter(x => x && x.id).map(x => {
    const emotes = {};
    (String(x.content || '').match(/\[emote:[A-Za-z0-9_]{1,64}\]/g) || []).forEach(w => { const n = w.slice(7, -1); if (pics[n]) emotes[n] = pics[n]; });
    return { t: 'message', r: x, emotes };
  });
}

// signedOut's part (toolbar/login-lost.js): whether its chat shows you signed out. Its box says "Sign in to chat"
// signed out (true); any other words there: signed in (false); no box yet: null
const antislaveSignedOut = () => {
  const box = document.querySelector('.chat-field .cbx');
  if (!box) return null;
  return /^sign in to chat$/i.test((box.getAttribute('data-placeholder') || '').trim());
};

// ALL's mod actions (inSite.modAction), as its own chat does them: its requests, with your login (its page keeps it
// in its storage, sb-api-auth-token). timeout and ban: its chat-moderate function (where the person said it: its
// line's source, which the tap's rows say; Kick's are done on Kick, with the Kick moderation its streamer linked);
// delete: hide_message, for a line with a Kick id (a relayed Kick line: its own lines can't be taken down one at a time
// from here). Pinning isn't one of them. -> 'done', 'failed', 'no-line' or 'no-button'
async function antislaveModAction(action, { id, name, secs }){
  const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzg3MjcwODExLCJleHAiOjE5NDQ5NTA4MTF9.uEDtPP3BPNLvVzwhmVyRbfjz6H6YRLbmFfB2sDJrkJ4';
  const channel = ((location.pathname.match(/^\/popout\/([^/]+)\/chat/i) || [])[1] || '').toLowerCase();
  let tok = '';
  try { tok = (JSON.parse(localStorage.getItem('sb-api-auth-token') || 'null') || {}).access_token || ''; } catch (e) {}
  if (!channel || !tok) return 'failed';
  if (action === 'pin') return 'no-button';
  const h = { apikey: KEY, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' };
  try {
    if (action === 'delete'){
      if (!/^[0-9a-f-]{20,}$/i.test(String(id || ''))) return 'no-button';   // (its own lines' ids are numbers)
      const r = await fetch('https://api.antislave.com/rest/v1/rpc/hide_message', { method: 'POST', headers: h, body: JSON.stringify({ p_channel: channel, p_kick_id: String(id) }) });
      const j = await r.json().catch(() => null);
      return r.ok && j && j.ok ? 'done' : 'failed';
    }
    if (action !== 'timeout' && action !== 'ban') return 'no-button';
    const seen = (window.__kmvAsSources || {})[String(name || '').toLowerCase()] || 'antislave';
    const body = { channel, target: String(name || '').replace(/^@/, ''), action, minutes: action === 'timeout' ? Math.max(1, Math.ceil((+secs || 600) / 60)) : null, source: seen, reason: null };
    const r = await fetch('https://api.antislave.com/functions/v1/chat-moderate', { method: 'POST', headers: h, body: JSON.stringify(body) });
    const j = await r.json().catch(() => null);
    return r.ok && j && j.ok ? 'done' : 'failed';
  } catch (e) { return 'failed'; }
}

// heldDecide's part (chat/all-chat.js's held cards): one of its AutoMod's holds allowed or denied, as its own
// moderators' view does it (its automod_decide, with your login). id: ALL's card's (held-<its id>).
// -> 'done', 'gone' (handled already) or 'failed'
async function antislaveHeldDecide(action, id){
  const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzg3MjcwODExLCJleHAiOjE5NDQ5NTA4MTF9.uEDtPP3BPNLvVzwhmVyRbfjz6H6YRLbmFfB2sDJrkJ4';
  const hid = String(id || '').replace(/^held-/, '');
  let tok = '';
  try { tok = (JSON.parse(localStorage.getItem('sb-api-auth-token') || 'null') || {}).access_token || ''; } catch (e) {}
  if (!tok || !hid || (action !== 'allow' && action !== 'deny')) return 'failed';
  try {
    const r = await fetch('https://api.antislave.com/rest/v1/rpc/automod_decide', { method: 'POST',
      headers: { apikey: KEY, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_id: /^\d+$/.test(hid) ? +hid : hid, p_allow: action === 'allow' }) });
    const j = r.ok ? await r.json().catch(() => null) : null;
    return j && j.ok ? 'done' : j && /already|not found|no such|handled|decided|gone/i.test(String(j.reason || '')) ? 'gone' : 'failed';
  } catch (e) { return 'failed'; }
}

// Its cookie question ("Some things on this site set cookies, like the Kick, Twitch, YouTube and X players … Decline /
// Accept", on every page): answered Decline as it shows, by its own button, which keeps the answer. (Its own player,
// the stream window's, needs no cookies: it plays a streamer's Kick or Twitch stream through its own relay.) Run in its
// stream and chat pages as they load (cookieJs); it watches for a minute, as the banner comes a moment after the page.
function antislaveConsent(){
  if (window.__kmvConsent) return true;
  window.__kmvConsent = true;
  const press = () => {
    const b = [...document.querySelectorAll('.cookie-banner button')].find(x => /^decline$/i.test(x.innerText.trim()));
    if (b){ b.click(); obs.disconnect(); }
  };
  const obs = new MutationObserver(press);
  obs.observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(() => obs.disconnect(), 60000);
  press();
  return true;
}

export { antislaveConsent, antislaveHeldDecide, antislaveModAction, antislavePins, antislaveShown,
  antislaveSignedOut, antislaveTap };
