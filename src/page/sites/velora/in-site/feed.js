/* ---- Velora's parts of the scripts that read its chat page for ALL (in-site/feed.js has the shared part of each),
   its mod actions, and the one that answers its cookie question ----
   Each one runs inside a Velora page, as text (see "Scripts that run inside the sites" in src/page/README.md): it
   can't use anything outside itself, only what it's given. site.js plugs them in (its inSite slot and cookieJs), and the
   page passes them to in-site/feed.js's agents as it builds the script (sites/in-site.js). Its chat page is
   www.velora.tv/dashboard/stream/popout?…&channel=<name> (read 2027-01-01). */

// feedAgent's tap: what Velora's chat connection brings (Socket.IO on one websocket: its chat's events are frames
// '42/chat,["<event>",{…}]'; other namespaces on the same socket, your own dashboard's, are left alone). Messages
// (newMessage, chat-message, systemMessage, with their cards: a sub, a gift, Volts, a clip), deletions, timeouts and
// bans, the chat cleared and the celebrations it sends on their own are passed on (push) a thing at a time, each
// message with the pictures of the chat's emotes in its words (its emotes are words: the channel's and Velora's,
// asked once); every kind counted for Settings › Developer › Chat events (sample: its event; a message with a card or
// a variant, 'newMessage:<it>'). -> heard(text), for each websocket text
function veloraTap({ push, sample }){
  const chan = new URLSearchParams(location.search).get('channel') || '';
  const emotes = {};
  // its emote list, a word each (Velora matches them without regard to case): the picture its chat draws
  const picOf = e => { const a = (e && e.assetVariants) || {}; return String((e && e.isAnimated ? a.animated2x || a.animated1x : '') || a.static2x || a.static1x || a.animated2x || ''); };
  if (chan) fetch('/api/emotes?channel=' + encodeURIComponent(chan), { credentials: 'include' }).then(r => r.json())
    .then(j => ((j && j.collections) || []).forEach(c => (c.emotes || []).forEach(e => { const u = picOf(e); if (e && e.code && /^https:\/\//.test(u)) emotes[String(e.code).toLowerCase()] = u; })))
    .catch(() => {});
  // a message's words that are emotes -> { word: picture } (the words as its chat reads them: punctuation around them
  // left out, as ":word:" too)
  const emotesIn = text => {
    const out = {};
    String(text || '').split(/\s+/).forEach(w => { const k = w.replace(/^[:.,!?;()[\]{}"'`]+|[:.,!?;()[\]{}"'`]+$/g, ''); if (k && emotes[k.toLowerCase()]) out[k] = emotes[k.toLowerCase()]; });
    return out;
  };
  // what ALL needs of a thing, the rest left out (a clip's card has dozens of fields)
  const slim = (o, depth = 0) => {
    if (o === null || typeof o !== 'object') return typeof o === 'string' ? o.slice(0, 2000) : o;
    if (depth > 3) return null;
    if (Array.isArray(o)) return o.slice(0, 50).map(x => slim(x, depth + 1));
    const out = {};
    Object.keys(o).forEach(k => { if (!/^(metadata|variants|render|profileTheme|botAttribution|canvasStudioData|assetKeys)$/.test(k)) out[k] = slim(o[k], depth + 1); });
    return out;
  };
  const MESSAGES = ['newMessage', 'chat-message', 'systemMessage', 'moderationNotice'];
  const CELEBRATIONS = ['voltsCelebration', 'pointsCelebration', 'subscriptionCelebration', 'giftCelebration'];
  const heard = text => {
    const m = /^42(\/[^,[]*,)?\d*(\[[\s\S]*\])$/.exec(text);
    if (!m || (m[1] && m[1] !== '/chat,')) return;
    let a; try { a = JSON.parse(m[2]); } catch (e) { return; }
    if (!Array.isArray(a) || typeof a[0] !== 'string') return;
    const ev = a[0], d = a[1] && typeof a[1] === 'object' ? a[1] : {};
    const sub = MESSAGES.includes(ev) ? (d.card && d.card.type) || d.variant || (d.metadata && d.metadata.variant) || '' : '';
    sample(ev + (sub ? ':' + sub : ''), text);
    if (ev === 'moderationNotice') push({ t: 'message', m: { ...slim(d), id: String(d.id || 'mod-' + Date.now()), isSystem: true }, emotes: {} });   // (its note: its words, as its chat shows it)
    else if (MESSAGES.includes(ev)){ if (d.id) push({ t: 'message', m: slim(d), emotes: emotesIn(d.message || d.text || d.content) }); }
    else if (ev === 'messageDeleted' || (ev === 'messageModerated' && d.action === 'delete')){ if (d.messageId) push({ t: 'delete', id: String(d.messageId) }); }
    else if (ev === 'userTimedOut' || ev === 'userBanned'){
      if (d.userId) push({ t: ev === 'userBanned' ? 'ban' : 'timeout', userId: String(d.userId), login: String(d.username || ''), secs: +d.durationSeconds || 0, by: String(d.moderatorUsername || d.bannedBy || d.timedOutBy || '') });
    }
    else if (ev === 'chatCleared') push({ t: 'clearall', by: String(d.clearedBy || '') });
    else if (CELEBRATIONS.includes(ev)) push({ t: 'celebration', kind: ev, d: slim(d) });
  };
  return heard;
}

// shownAgent's part: the messages the chat already shows (its rows carry the message they were drawn from in their
// React props, as its chat reads it), in the tap's shape, with the emotes' pictures its rows draw. -> [raw] (none: [])
async function veloraShown({ wait, propsOf }){
  const rows = () => [...document.querySelectorAll('[data-chat-font-scope] > div > *')];
  for (const end = Date.now() + wait; !rows().some(el => propsOf(el, 'message')) && Date.now() < end; ) await new Promise(r => setTimeout(r, 250));
  const slim = o => { const out = {}; Object.keys(o).forEach(k => { const v = o[k]; if (typeof v !== 'function' && k !== 'sharedChat') out[k] = v; }); return out; };
  return rows().slice(-300).map(el => {
    const m = propsOf(el, 'message');
    if (!m) return null;
    const emotes = {};
    el.querySelectorAll('img').forEach(i => { if (/^https:\/\/assets\.velora\.tv\/emotes\//.test(i.src || '') && i.alt) emotes[i.alt.replace(/^:|:$/g, '')] = i.src; });
    let card = null;
    try { card = m.card ? JSON.parse(JSON.stringify(m.card)) : null; } catch (e) {}
    return { t: 'shown', m: { ...slim(m), card }, emotes };
  }).filter(Boolean);
}

// signedOut's part (toolbar/login-lost.js): whether its chat shows you signed out. Its chat page sends you to its
// sign-in page when you are (true); its box: signed in (false); neither yet: null
const veloraSignedOut = () => {
  if (/^\/login\b/.test(location.pathname)) return true;
  return document.querySelector('[aria-label="Chat message input"]') ? false : null;
};

// ALL's mod actions (inSite.modAction), as its own chat does them, with your login. delete: its own request (its
// chat's /moderate, with the login its page keeps), else the message's own Delete; pin: the message's "Pin message";
// timeout and ban: its commands (/timeout <name> <seconds>, /ban <name>), which its own mod menu sends as chat
// messages, typed in its box and sent with its button. -> 'done', 'failed', 'no-line' (it's gone) or 'no-button'
async function veloraModAction(action, { id, name, secs }){
  const chan = new URLSearchParams(location.search).get('channel');
  if (!chan) return 'failed';
  const rowOf = () => [...document.querySelectorAll('[data-chat-font-scope] > div > *')].reverse().find(el => {
    const k = Object.keys(el).find(x => x.startsWith('__reactFiber'));
    for (let f = k && el[k], i = 0; f && i < 6; f = f.return, i++){ const m = (f.memoizedProps || {}).message; if (m && m.id) return m.id === id; }
    return false;
  });
  const press = async title => {
    const row = rowOf();
    if (!row) return 'no-line';
    ['mouseover', 'mouseenter'].forEach(t => row.dispatchEvent(new MouseEvent(t, { bubbles: true })));
    await new Promise(r => setTimeout(r, 150));
    const b = [...row.querySelectorAll('button')].find(x => (x.getAttribute('title') || x.getAttribute('aria-label') || '').trim() === title);
    if (!b) return 'no-button';
    b.click();
    return 'done';
  };
  try {
    if (action === 'delete'){
      const u = await fetch('https://api.velora.tv/api/users/' + encodeURIComponent(chan)).then(r => (r.ok ? r.json() : null));
      const token = localStorage.getItem('auth_token');
      if (u && u.id && token){
        const r = await fetch(`https://api.velora.tv/api/chat/channels/${encodeURIComponent(u.id)}/moderate`, { method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify({ messageId: id, action: 'delete' }) });
        if (r.ok) return 'done';
        if (r.status === 404) return 'no-line';
      }
      return press('Delete');   // (its login there had run out: the message's own button, which refreshes it)
    }
    if (action === 'pin') return press('Pin message');
    if (action !== 'timeout' && action !== 'ban') return 'no-button';
    const box = document.querySelector('[aria-label="Chat message input"]');
    if (!box || !name) return 'failed';
    const cmd = action === 'ban' ? `/ban ${name}` : `/timeout ${name} ${Math.max(1, Math.round(+secs || 600))}`;
    box.focus();
    document.execCommand('selectAll', false);
    document.execCommand('insertText', false, cmd);
    await new Promise(r => setTimeout(r, 200));
    const btn = document.querySelector('button[aria-label="Send message"]');
    for (let t = 0; t < 15 && btn && btn.disabled; t++) await new Promise(r => setTimeout(r, 100));
    if (!btn || btn.disabled) return 'failed';
    btn.click();
    for (let t = 0; t < 20; t++){ await new Promise(r => setTimeout(r, 100)); if (!box.innerText.trim()) return 'done'; }
    return 'failed';
  } catch (e) { return 'failed'; }
}

// Its cookie question (a small "Cookie preferences" card at the bottom of every velora.tv page: "Allow" or "No
// tracking"): answered "No tracking" as it shows, by its own button, which keeps the answer. Run in its stream and chat
// pages as they load (cookieJs); it watches for a minute, as the card comes a moment after the page.
function veloraConsent(){
  if (window.__kmvConsent) return true;
  window.__kmvConsent = true;
  const press = () => {
    const card = document.querySelector('[role="dialog"][aria-label="Cookie preferences"]');
    const b = card && [...card.querySelectorAll('button')].find(x => /^no tracking$/i.test((x.innerText || x.textContent || '').trim()));
    if (b){ b.click(); obs.disconnect(); }
  };
  const obs = new MutationObserver(press);
  obs.observe(document.documentElement, { childList: true, subtree: true });
  setTimeout(() => obs.disconnect(), 60000);
  press();
  return true;
}

export { veloraConsent, veloraModAction, veloraShown, veloraSignedOut, veloraTap };
