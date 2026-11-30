import { emoteHosts, inSiteCall } from '../sites/in-site.js';

// Runs inside each chat: spots new messages that @mention you or reply to you, and (with spam alerts
// on) hands the app every new message so it can check them, then tags the ones it flags.
// It reads the chat's visible text. While the site's own connection brings the chat's messages to the app
// (chat/chat-feed.js), it sleeps (setScreen(false)): it only tags flagged lines and notes your clicks. It wakes when
// that stops working, or before it has started. hosts: where the sites keep their emotes' pictures
// (sites/in-site.js emoteHosts: [{ host, path }], regular expressions' text; path: what a picture's path there starts
// with to be an emote), for the emotes in a message (the add-ons' are here).
function mentionAgent(hosts){
  if (window.__kmvMention) return true;
  const seen = new Set(), marks = new Map(), known = new Set(), said = new Map(), rowSaid = new WeakMap();
  let me = '', words = [], wordRe = null, watch = false, armed = false, queue = [], lines = [], armT = 0, seenAt = 0, screen = true;
  let feed = false, feedQ = [];                              // new messages for the chat over the stream (setFeed)
  let fresh = 0, counting = false;                           // new messages from others since the app last asked (count())
  let sup = null, supQueue = [], supMe = '';                          // support (Settings > Support): the site's wording, and what was found
  const supSeen = new Map(), giftsBy = new Map(), raidsBy = new Map(), recentSup = new Map();
  // what was decided about each line (Why didn't this alert?, Developer tools): line -> { v: why, t }
  const decided = new Map();
  const decide = (l, v, extra) => { decided.set(l, { v, t: Date.now(), ...extra }); if (decided.size > 1500) decided.delete(decided.keys().next().value); };
  // Clicks and typing in the chat: the window may already have focus, so the app sees no new focus to mark it seen.
  // Every kind of click counts, on the window before the page's own handlers: Kick's mod shortcuts on a
  // name (Shift, Cmd/Ctrl, Cmd/Ctrl + Shift + Click: delete, timeout, ban) may stop some of them.
  // What's on screen is read first, so messages you could see are timed before the click.
  const looked = () => { if (Date.now() - seenAt > 300) scan(); seenAt = Date.now(); };
  ['pointerdown', 'mousedown', 'mouseup', 'click', 'auxclick', 'contextmenu', 'keydown'].forEach(t => window.addEventListener(t, looked, true));
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const LINE_RE = /^(?:\d{1,2}:\d{2}(?:\s?[AP]M)?\s+)?([A-Za-z0-9_]{2,30})\s?:\s*([\s\S]*)$/i;
  const NAME_RE = /^(?:\d{1,2}:\d{2}(?:\s?[AP]M)?\s+)?[A-Za-z0-9_]{2,30}$/i;
  // A message a moderator removed: the chat shows a notice in its place, or the old text with a note added.
  const MOD_RE = /^[(<[]?\s*(?:message\s+)?(?:deleted|removed)\b|\b(?:deleted|removed)\s+by\s+(?:a\s+)?mod/i;
  // Or a note after it once its sender is banned or timed out ("ur a whore (Banned)"): only with the same message before it.
  const NOTE_RE = /\s*\((?:banned|timed\s*out|deleted|removed)\)\s*$/i;
  function modChange(sender, body){
    const k = sender.toLowerCase(), before = said.get(k) || [];
    const noted = NOTE_RE.test(body) && before.includes(body.replace(NOTE_RE, ''));
    const mod = noted || MOD_RE.test(body) || before.some(b => b !== body && b.length >= 12 && (body.includes(b) || (body.length >= 12 && b.includes(body))));
    if (!mod){ before.push(body); if (before.length > 20) before.shift(); said.set(k, before); }
    if (said.size > 2000) said.delete(said.keys().next().value);
    return mod;
  }
  // "name: message", but not a clock with no name after it ("09:23 PMhello" would read as "09" saying "23 PMhello")
  const lineOf = l => { const m = l.match(LINE_RE); return m && !(/^\d+$/.test(m[1]) && /^\d{1,2}:\d{2}/.test(l)) ? m : null; };
  // What you sent in this chat lately: never an alert, even when the chat shows it without your name.
  let sent = [];
  const box = () => { const a = document.activeElement; return a && (a.isContentEditable || /^(TEXTAREA|INPUT)$/.test(a.tagName)) ? a
    : document.querySelector('[contenteditable="true"], textarea'); };
  const noteSent = () => {
    const b = box(), t = b ? flat(b.isContentEditable ? b.innerText : b.value) : '';
    if (t.length < 2) return;
    sent = sent.filter(x => Date.now() - x.t < 120000 && x.text !== t).slice(-9); sent.push({ text: t, t: Date.now() });
  };
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) noteSent(); }, true);
  document.addEventListener('pointerdown', e => { if (e.target.closest && e.target.closest('button')) noteSent(); }, true);
  // (each one only once: someone else writing the same thing later is still theirs)
  const mine = l => { const f = flat(l), i = sent.findIndex(x => Date.now() - x.t < 120000 && f.endsWith(x.text)); if (i >= 0) sent.splice(i, 1); return i >= 0; };
  // The text's lines, with each message on one line: Kick shows the name on a line of its own, then ":" and
  // the message, either together (": message") or on lines of their own (":" then "message"), so those are joined
  // (with a space, as flat() below would). Not when the message is only emotes (no text): the next line is then
  // the next name (followed by its ":"), or a reply's "Replying to …".
  function textLines(text){
    const raw = String(text || '').split('\n').map(s => s.trim()).filter(Boolean), out = [];
    for (let i = 0; i < raw.length; i++){
      const l = raw[i], n = out.length - 1, prev = n >= 0 ? out[n] : '';
      if (n >= 0 && l[0] === ':' && NAME_RE.test(prev)) out[n] += ' ' + l;
      else if (n >= 0 && /\s:$/.test(prev) && NAME_RE.test(prev.slice(0, -2)) && !/^Replying to\s/i.test(l)
        && !(NAME_RE.test(l) && (raw[i + 1] || '')[0] === ':')) out[n] += ' ' + l;
      else out.push(l);
    }
    return out;
  }
  // A Kick message's actions (Reply, Pin), which only show while the pointer is over it. Kick's own are icons, but
  // an extension can add one with text ("SO"): never part of the message.
  const BAR = '[class*="group-hover:flex"], [class*="group-hover/message:flex"]';   // (group-hover/message: Kick since November 2026)
  // A row's text without its actions: they're hidden for a moment while it's read (nothing is drawn in between).
  function rowText(row){
    const bars = [...row.querySelectorAll(BAR)].filter(b => b.querySelector('button') && (!b.checkVisibility || b.checkVisibility()));
    if (!bars.length) return row.innerText;
    const was = bars.map(b => b.getAttribute('style'));
    bars.forEach(b => b.style.setProperty('display', 'none', 'important'));
    try { return row.innerText; }
    finally { bars.forEach((b, i) => was[i] == null ? b.removeAttribute('style') : b.setAttribute('style', was[i])); }
  }
  // A Kick row, read by its parts rather than its text: the name (the last button before the ":" box), the message
  // (the box after the name's), and a reply's quote (in the "Replying to" button above them), each with its emotes.
  // { name, text, parts, reply: { name, text, parts } }, or null for a row that isn't built like that.
  const KICK_NAME = /^[A-Za-z0-9_]{2,30}$/;
  function readRow(row){
    const colon = [...row.querySelectorAll('span[aria-hidden="true"]')].find(s => /^:\s*$/.test(s.textContent) && !s.closest('button'));
    const by = colon && colon.previousElementSibling, msg = colon && colon.parentElement.nextElementSibling;
    const names = by ? by.querySelectorAll('button') : [], name = names.length ? names[names.length - 1].textContent.trim() : '';
    if (!msg || !KICK_NAME.test(name)) return null;
    const out = { name, ...piecesOf(msg) };
    const rb = [...row.querySelectorAll('button')].find(b => /^\s*Replying to\s/i.test(b.textContent));
    const q = rb && rb.querySelector('span') ? [...rb.querySelector('span').children] : [];
    if (q.length >= 2 && KICK_NAME.test(q[0].textContent.trim())) out.reply = { name: q[0].textContent.trim(), ...piecesOf(q[q.length - 1]) };
    return out;
  }
  // An element's text and emotes, in order: { text (without the emotes), parts (null when it has no emotes) }.
  function piecesOf(el){
    const parts = tidy(pieces(el));
    return { text: flat(parts.map(x => x.t || ' ').join('')), parts: parts.some(x => x.e) && parts.filter(x => x.e).length <= 20 ? parts : null };
  }
  // The chat's lines: [{ l: line, row, parts }]. Kick puts each message in a row of its own (div[data-index]), so
  // each row is read on its own, by its parts (its line reads as Kick's text does: "name : message"). Other chats,
  // and a row that isn't built as Kick's: the text, a row at a time or the whole page's, with no parts.
  function chatLines(){
    const rows = [...document.querySelectorAll('[data-index]')].filter(r => !r.parentElement || !r.parentElement.closest('[data-index]'));
    const out = [];
    for (const row of rows){
      const k = readRow(row);
      if (!k){ for (const l of textLines(rowText(row))) out.push({ l, row }); continue; }
      if (k.reply) out.push({ l: `Replying to ${k.reply.name}: ${k.reply.text}`, row, parts: k.reply.parts });
      out.push({ l: `${k.name} : ${k.text}`.trim(), row, parts: k.parts });
    }
    return out.some(x => lineOf(x.l)) ? out : textLines(document.body.innerText).map(l => ({ l }));
  }
  function scan(){
    if (!screen){ if (document.body) marks.forEach(tag); return; }   // (asleep: the app reads the site's connection)
    if ((!me && !wordRe && !watch && !counting && !sup && !feed) || !document.body) return;
    if (sup) supScan();
    const all = chatLines();
    const replyRe = me && new RegExp('^Replying to\\s+@?' + esc(me) + '(?![A-Za-z0-9_])', 'i');
    const atRe = me && new RegExp('(^|[^A-Za-z0-9_])@' + esc(me) + '(?![A-Za-z0-9_])', 'i');
    let reply = '', replyParts;
    for (const { l, row, parts: read } of all){
      if (/^Replying to\s/i.test(l)){ reply = l; replyParts = read; continue; }
      const m = lineOf(l);
      const r = reply, rparts = replyParts; reply = ''; replyParts = undefined;
      if (!m) continue;
      const nameRe = () => new RegExp('(^|[^A-Za-z0-9_])' + esc(m[1]) + '\\s?:\\s*', 'i');
      // In a row, its emotes are read from the row (a message that's only emotes has no text to find it by),
      // and they're part of the message: two messages with the same text but other emotes aren't the same line.
      let rowParts = read === undefined ? null : read;
      if (read === undefined && row && row.querySelector('img')) try { rowParts = partsFor(l, nameRe(), m[2], row); } catch {}
      const id = rowParts ? l + '\u0002' + rowParts.filter(x => x.e).map(x => x.e).join(' ') : l;
      if (window.__kmvTr && window.__kmvTr.has(m[2])){ seen.add(id); decide(l, 'translated'); continue; }   // shown translated: its original was read already
      // A message line is only ever judged once, even if its "Replying to" line later scrolls away or re-draws.
      const lineNew = !seen.has(id), key = r ? r + '\u0001' + id : '';
      const replyNew = key && !seen.has(key);
      if (!lineNew && !replyNew) continue;
      // A row already read, now with more text after its message, or its emotes no longer read (an extension added
      // something): the same message. Kick re-uses rows for other messages, so its data-index has to match too.
      const was = row && rowSaid.get(row), idx = row && row.getAttribute('data-index');
      if (lineNew && was && was.i === idx && was.s === m[1].toLowerCase() && flat(m[2]).startsWith(was.b)){ seen.add(id); if (key) seen.add(key); decide(l, 'redrawn'); continue; }
      seen.add(id); if (key) seen.add(key);
      if (row && lineNew) rowSaid.set(row, { i: idx, s: m[1].toLowerCase(), b: flat(m[2]) });
      const mod = watch && lineNew && modChange(m[1], m[2]);
      if (!armed){ if (watch && known.size < 2000) known.add(m[1].toLowerCase()); decide(l, 'before'); continue; }   // people already chatting before we started
      const sender = m[1], body = m[2];
      // Chat over the stream (chat/chat-overlay.js): every new message, yours too, with its emotes
      if (feed && lineNew && feedQ.length < 40){
        let fparts = rowParts;
        if (!fparts && !row) try { fparts = partsFor(l, nameRe(), body); } catch {}
        feedQ.push(fparts ? { sender, body, parts: fparts } : { sender, body });
      }
      if ((me && sender.toLowerCase() === me) || mine(l)){ decide(l, 'own'); continue; }      // your own messages
      if (lineNew) fresh++;
      if (watch && lineNew && lines.length < 300) lines.push({ sender, body, line: l, t: Date.now(), mod });
      if (!me && !wordRe){ decide(l, 'off'); continue; }
      const toMe = !!me && replyNew && replyRe.test(r), at = !!me && lineNew && atRe.test(body);
      const word = !toMe && !at && lineNew && wordRe ? body.match(wordRe) : null;
      if (queue.length >= 100){ decide(l, 'busy'); continue; }   // the app takes them every few seconds; more means it isn't asking
      if (!toMe && !at && !word){ decide(l, 'nomatch'); continue; }
      decide(l, 'alerted', { kind: toMe ? 'reply' : at ? 'mention' : 'word' });
      let parts = rowParts, qparts = null;
      if (!row) try { parts = partsFor(l, nameRe(), body); } catch {}
      const quoted = toMe ? r.replace(/^Replying to\s+@?[A-Za-z0-9_]+:?\s*/i, '') : '';
      if (toMe && quoted && rparts !== undefined) qparts = rparts;
      else if (toMe && quoted) try { qparts = partsFor(r, /^\s*Replying to\s+@?[A-Za-z0-9_]+:?\s*/i, quoted); } catch {}
      const item = toMe || at ? { sender, body, kind: toMe ? 'reply' : 'mention', quoted, t: Date.now() }
        : { sender, body, kind: 'word', word: word[2], quoted: '', t: Date.now() };
      if (parts) item.parts = parts;
      if (qparts) item.qparts = qparts;
      queue.push(item);
    }
    if (seen.size > 6000){ const keep = [...seen].slice(-3000); seen.clear(); keep.forEach(k => seen.add(k)); }
    marks.forEach(tag);                                      // the chat re-draws messages as it scrolls
  }
  /* Support: someone sent KICKs or bits, gifted subs, subscribed, or sent a Super Chat. The site shows it in a row of
     its own (not "name: message"), read by its text with the site's wording (sup.finds, from its site module):
     { kind, re } for such a row's text, { kind, row, who, n } for an element the site draws for it (its name and
     amount inside), { kind, re, msg: true, from? } for words in a normal message (Twitch's cheer100; from: only one
     sender's, naming who gave, as Kick's KickBot does), { kind, re, page: true }
     for a banner over the chat, outside its rows (Kick's raids). Each one once; what
     was there before it started is old. A community gift is followed by a row for each sub it gave: those are
     part of it. */
  // a number as the site writes it: "1,000", "$5.00", "€10,50"
  const num = t => { const c = String(t || '').replace(/[^\d.,]/g, ''); return +(/,\d{2}$/.test(c) ? c.replace(/\./g, '').replace(',', '.') : c.replace(/,/g, '')) || 0; };
  // key: what it says. Kick numbers its rows by their place (data-index), and the numbers shift as old messages drop
  // off the top, so a row's number can't tell one apart. While the same notice is still in the chat it stays seen;
  // the same words count again only after 10 minutes without them.
  function supFound(f, key, who, n, extra){
    const last = supSeen.get(key);
    supSeen.set(key, Date.now());
    if (last && Date.now() - last < 600000) return;
    if (!who) return;
    who = flat(who);
    // a raid banner keeps counting its viewers ("with 120 viewers", then 125): the same raider is one raid for 30 minutes
    if (f.kind === 'raid'){
      const r = raidsBy.get(who.toLowerCase());
      raidsBy.set(who.toLowerCase(), Date.now());
      if (r && Date.now() - r < 1800000) return;
    }
    if (!armed) return;
    if (supMe && who.toLowerCase() === supMe) return;        // your own
    const k = who.toLowerCase();
    // the same gift shown twice (Kick's "sent 100" box and KickBot's "just gifted 100 KICKs!"): once
    if (f.kind === 'kicks'){
      const same = k + ' ' + n;
      if (Date.now() - (recentSup.get(same) || 0) < 60000) return;
      recentSup.set(same, Date.now());
      if (recentSup.size > 200) recentSup.delete(recentSup.keys().next().value);
    }
    if (f.kind === 'gifts') giftsBy.set(k, Date.now());
    if (f.kind === 'gift' && Date.now() - (giftsBy.get(k) || 0) < 60000) return;   // one of a community gift's
    if (supQueue.length < 50) supQueue.push({ kind: f.kind, who, n, unit: f.unit || '', t: Date.now(), ...extra });
  }
  function supScan(){
    const finds = sup.finds || [];
    const rows = [...document.querySelectorAll('[data-index]')].filter(r => !r.parentElement || !r.parentElement.closest('[data-index]'));
    // the site's own rows: a Kick row that isn't someone's message, or a line of the page's text that isn't. A row that
    // also holds a message (Kick's sub celebration carries the person's words) is kept for wordings marked anyRow.
    const texts = rows.length ? rows.map(r => ({ t: flat(rowText(r)), msg: !!readRow(r) }))
      : textLines(document.body.innerText).filter(l => !lineOf(l)).map(l => ({ t: flat(l) }));
    for (const f of finds) {
      if (f.row) {
        document.querySelectorAll(f.row).forEach(el => {
          const t = flat(el.innerText), m = f.re ? t.match(new RegExp(f.re, 'i')) : null;
          if (f.re && !m) return;
          const w = f.who && el.querySelector(f.who), a = f.n && el.querySelector(f.n);
          const amt = a ? flat(a.innerText) : m && m.groups && m.groups.n || '';
          supFound(f, 'r' + t, w ? w.innerText : m && m.groups && m.groups.who, num(amt) || 1, amt && /\D/.test(amt) ? { amt } : {});   // money keeps its currency
        });
      } else if (f.msg) {
        // from: only that sender's messages (Kick's own KickBot saying "@name just gifted 100 KICKs!"), naming who gave
        const re = new RegExp(f.re, 'gi'), from = f.from && new RegExp('^(?:' + f.from + ')$', 'i');
        for (const { l } of chatLines()) {
          const m = lineOf(l); if (!m || (from && !from.test(m[1]))) continue;
          const all = [...m[2].matchAll(re)], n = all.reduce((s, x) => s + num(x.groups && x.groups.n), 0);
          const who = (all[0] && all[0].groups && all[0].groups.who) || m[1];
          if (n) supFound(f, 'm' + l, who, n);
        }
      }
    }
    // a banner the site shows over its chat (Kick's raids): a line of the page's text that isn't in a row or a message
    const onPage = finds.filter(f => f.page).map(f => [f, new RegExp(f.re, 'i')]);
    if (onPage.length) {
      for (const l of textLines(document.body.innerText)) {
        if (lineOf(l)) continue;
        const t = flat(l);
        for (const [f, re] of onPage) {
          const m = t.match(re); if (!m) continue;
          const g = m.groups || {};
          supFound(f, 'p' + t, g.who, g.n ? num(g.n) : 1, {});
          break;
        }
      }
    }
    // the site's own rows, in the chat's order: each by the first wording it matches
    const byText = finds.filter(f => !f.row && !f.msg && !f.page).map(f => [f, new RegExp(f.re, 'i')]);
    for (const x of texts) {
      for (const [f, re] of byText) {
        if (x.msg && !f.anyRow) continue;
        const m = x.t.match(re); if (!m) continue;
        const g = m.groups || {};
        supFound(f, 't' + x.t, g.who, g.n ? num(g.n) : 1, g.to ? { to: g.to } : {});
        break;
      }
    }
    if (supSeen.size > 3000) supSeen.forEach((t, k) => { if (Date.now() - t > 600000) supSeen.delete(k); });
  }
  function arm(){
    seen.clear(); said.clear(); armed = false; queue = []; lines = [];
    clearTimeout(armT); scan();                              // everything already in the chat counts as old
    armT = setTimeout(() => { scan(); armed = true; }, 2500);
  }
  // The element showing a message: the biggest one around its text that's still just that message.
  const flat = s => String(s || '').replace(/\s+/g, ' ').trim();
  function rowFor(line){
    const m = lineOf(line); if (!m) return null;
    return elFor(line, m[2]);
  }
  // A message's text and emotes in order, after "name:" (or "Replying to @name:"): [{ t: text } | { e: name, src }].
  // null when it can't be told apart exactly (then the plain text is used, as before).
  const EMOTE_HOST = /^((\w+\.)?7tv\.app|cdn\.betterttv\.net|cdn\.frankerfacez\.com)$/;
  const OWN_HOSTS = (hosts || []).map(h => ({ host: new RegExp('^(' + h.host + ')$'), path: h.path ? new RegExp(h.path) : null }));
  function emoteIn(img){
    let u; try { u = new URL(img.currentSrc || img.src); } catch { return null; }
    const name = String(img.getAttribute('data-emote-name') || img.alt || img.title || '').replace(/^:|:$/g, '').trim();
    const r = img.getBoundingClientRect();
    const own = OWN_HOSTS.find(h => h.host.test(u.hostname));
    if (u.protocol !== 'https:' || !(own || EMOTE_HOST.test(u.hostname)) || !name || name.length > 60 || r.width > 96 || r.height > 96) return null;
    if (own && own.path && !own.path.test(u.pathname)) return null;
    return { e: name, src: u.href.slice(0, 300) };
  }
  // An element's shown text and emotes, in order, as they are: [{ t: text } | { e: name, src }]
  function pieces(el){
    const all = [], walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()){
      if (n.nodeType === 3){
        const p = n.parentElement;
        if (p && ((p.checkVisibility && !p.checkVisibility()) || p.closest(BAR))) continue;
        if (n.nodeValue) all.push({ t: n.nodeValue.replace(/\s+/g, ' ') });
      } else if (n.tagName === 'IMG' && !n.closest(BAR)){ const e = emoteIn(n); if (e) all.push(e); }
    }
    return all;
  }
  // Text next to text joined, the spaces at either end left out, and nothing empty.
  function tidy(list){
    const out = [];
    for (const x of list){ const last = out[out.length - 1]; if (x.t && last && last.t != null) last.t += x.t; else out.push({ ...x }); }
    if (out.length && out[0].t != null) out[0].t = out[0].t.replace(/^\s+/, '');
    const lastT = out[out.length - 1]; if (lastT && lastT.t != null) lastT.t = lastT.t.replace(/\s+$/, '');
    return out.filter(x => x.e || x.t);
  }
  function partsFor(line, prefix, text, row){
    const el = row || elFor(line, text, true); if (!el) return null;
    const all = pieces(el);
    // cut off what comes before the message: the time, badges, the name and its colon
    const full = all.map(x => x.t || '').join(''), cut = full.match(prefix);
    if (!cut) return null;
    let skip = cut.index + cut[0].length;
    const out = [];
    for (const x of all){
      if (skip > 0){ if (x.t){ if (x.t.length <= skip){ skip -= x.t.length; continue; } out.push({ t: x.t.slice(skip) }); skip = 0; } continue; }
      out.push(x);
    }
    const parts = tidy(out);
    if (!parts.some(x => x.e) || parts.filter(x => x.e).length > 20) return null;
    if (flat(parts.map(x => x.t || ' ').join('')) !== flat(text)) return null;   // not the same message after all
    return parts;
  }
  // smallest: the innermost element holding the whole line (for reading it), else the biggest (for marking it)
  function elFor(line, text, smallest){
    // (the first word: an emote can split the text right after it; the whole line is checked below)
    const probe = flat(text).split(' ')[0], want = flat(line);
    if (!probe) return null;
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()){
      if (!n.nodeValue.includes(probe)) continue;
      let best = null;
      for (let el = n.parentElement; el && el !== document.body; el = el.parentElement){
        const t = flat(el.innerText);
        const more = textLines(el.innerText).filter(x => !/^Replying to\s/i.test(x)).length > 1;
        if (more || t.length > want.length + 60) break;   // that's more than this one message
        if (t.includes(want)){ best = el; if (smallest) break; }
      }
      if (best) return best;
    }
    return null;
  }
  // A message's line by the site's id for it (as the feed brings it): Kick's and Twitch's in the line's React props,
  // YouTube's as the element's id. The biggest element that's still only that message.
  const LINE_SEL = '.chat-line__message, .chat-line__status, [class*="user-notice-line"], [data-index], yt-live-chat-text-message-renderer, yt-live-chat-paid-message-renderer, yt-live-chat-membership-item-renderer';
  // (Kick's row has props of its own too: the message is in its .group's: group/message since November 2026)
  function idOf(el){
    if (el.id) return el.id;
    for (const node of [el, el.querySelector('.group, [class~="group/message"]')].filter(Boolean)){
      const k = Object.keys(node).find(x => x.startsWith('__reactFiber'));
      for (let f = k && node[k], i = 0; f && i < 8; f = f.return, i++){ const p = f.memoizedProps || {}, m = p.message || p.notice || p.msg; if (m && m.id) return String(m.id); }
    }
    return '';
  }
  const rowById = id => (id && [...document.querySelectorAll(LINE_SEL)].reverse().find(el => idOf(el) === id)) || null;
  function tag(m, line){
    if (m.row && m.row.isConnected && m.row.querySelector(':scope > [data-kmv-spam]')) return;   // still there
    const row = m.row = rowById(m.id) || rowFor(line);
    if (!row || row.querySelector(':scope > [data-kmv-spam]')) return;
    if (!document.getElementById('kmv-spam-css')){
      const st = document.createElement('style'); st.id = 'kmv-spam-css';
      // The tag's words come from CSS, so they never become part of the message's text.
      st.textContent = '[data-kmv-spam]::after{content:"LIKELY SPAM";display:inline-block;margin-left:6px;padding:0 4px;border-radius:3px;font:700 9.5px/1.6 system-ui,sans-serif;letter-spacing:.03em;color:#fff;background:var(--kmv-spam);vertical-align:1px;cursor:help}' +
        '[data-kmv-spam="abuse"]::after{content:"ABUSIVE"}';
      document.head.appendChild(st);
    }
    row.style.setProperty('--kmv-spam', m.color);
    row.style.boxShadow = `inset 3px 0 0 ${m.color}`;
    row.style.background = m.color + '24';
    const t = document.createElement('span');
    t.setAttribute('data-kmv-spam', m.kind === 'abuse' ? 'abuse' : ''); t.title = m.why;
    row.appendChild(t);
  }
  window.__kmvMention = {
    // u: your username in this chat; w: other words or phrases that count as mentioning you (whole words, any case)
    setMe(u, w){
      const n = String(u || '').trim().replace(/^@/, '').toLowerCase();
      const list = [...new Set((Array.isArray(w) ? w : []).map(x => String(x || '').trim().replace(/^@/, '').toLowerCase()).filter(x => x.length >= 2))];
      if (n === me && list.join('\n') === words.join('\n')) return;
      me = n; words = list;
      // a word on its own: not next to other letters, digits or _ (so "pear" isn't found in "pears" or "appearance")
      wordRe = words.length ? new RegExp('(^|[^\\p{L}\\p{N}_])(' + [...words].sort((a, b) => b.length - a.length).map(esc).join('|') + ')(?![\\p{L}\\p{N}_])', 'iu') : null;
      arm();
    },
    // support: the site's wording (its module's support), or null when Settings > Support is off
    setSupport(cfg, you){
      sup = cfg && Array.isArray(cfg.finds) ? cfg : null; supQueue = [];
      supMe = String(you || '').trim().replace(/^@/, '').toLowerCase();
      if (!sup || !document.body) return;
      const was = armed; armed = false; supScan(); armed = was;   // what's there already is old
      if (!armed) arm();
    },
    // new messages from others, handed over with take() (Settings > Chat > Show new chat messages over the stream)
    setFeed(on){
      on = !!on; if (on === feed) return;
      feed = on; feedQ = [];
      if (on && !armed) arm();
    },
    setWatch(on){
      on = !!on; if (on === watch) return;
      watch = on; lines = [];
      if (on && !armed) arm();
      else if (on && document.body) chatLines().forEach(({ l }) => { const m = lineOf(l); if (m && known.size < 2000) known.add(m[1].toLowerCase()); });
    },
    // kind: 'abuse' tags it "ABUSIVE" rather than "LIKELY SPAM"; id: the site's id for it (one the feed brought),
    // found by that before its text. One not drawn yet is tagged once it is.
    mark(line, why, color, kind, id){
      if (marks.has(line)) return;
      marks.set(line, { why, color, kind, id: id || '' }); if (document.body) tag(marks.get(line), line);
      if (marks.size > 200) marks.delete(marks.keys().next().value);
    },
    look(){ scan(); },
    // Off: the app reads the site's connection, so this reads nothing (tags and clicks still). On again: what the chat
    // shows by then is old.
    setScreen(on){
      on = !!on; if (on === screen) return;
      screen = on; queue = []; lines = []; supQueue = []; feedQ = []; fresh = 0;
      if (on && (me || wordRe || watch || counting || sup || feed)) arm();
    },
    screen(){ return screen; },                              // (for the tests)
    // How a message line was read (Why didn't this alert?): el is the message's element (messageAgent's last()).
    // { found, line, sender, body, me, words, armed, watch, decided: { v, kind?, t } | null, at, word, own }
    explain(el){
      if (!el || !document.body) return { found: false };
      scan();
      const text = flat(el.innerText), lines = chatLines().filter(x => lineOf(x.l));
      const hit = [...lines].reverse().find(x => x.row && (x.row === el || x.row.contains(el) || el.contains(x.row)))
        || [...lines].reverse().find(x => { const f = flat(x.l); return f === text || text.endsWith(f) || f.endsWith(text); });
      const id = idOf(el) || (hit && hit.row ? idOf(hit.row) : '');   // (the app's answer for it, when the feed read it)
      if (!hit) return { found: false, text: text.slice(0, 300), me, words, armed, id, screen };
      const m = lineOf(hit.l), body = m[2];
      const atRe = me && new RegExp('(^|[^A-Za-z0-9_])@' + esc(me) + '(?![A-Za-z0-9_])', 'i'), w = wordRe ? body.match(wordRe) : null;
      return { found: true, line: hit.l, sender: m[1], body, me, words, armed, watch, decided: decided.get(hit.l) || null, id, screen,
        at: !!(atRe && atRe.test(body)), word: w ? w[2] : '', own: !!me && m[1].toLowerCase() === me };
    },
    // how many new messages others wrote since it was last asked (Chat Stage counts them for the chats out of sight).
    // The first time, what's there is old. With mentions and spam alerts off nothing has armed it yet, and
    // messages only count once it's armed, so the first ask arms it.
    count(){
      const first = !counting; counting = true;
      if (first && !armed) arm(); else scan();
      const n = first ? 0 : fresh; fresh = 0; return n;
    },
    ready(){ return armed; },                                // for the tests: new messages count from now on
    take(){ scan(); const q = { m: queue, l: lines, k: [...known], c: seenAt, s: supQueue, f: feedQ }; queue = []; lines = []; supQueue = []; feedQ = []; known.clear(); seenAt = 0; return q; }
  };
  return true;
}
let MENTION_JS;

// What this part does as the page starts (app.js runs each part's init(), in the order it lists).
function init(){
  MENTION_JS = inSiteCall(mentionAgent, emoteHosts());
  window.chatAgentJs = MENTION_JS; window.mentionAgent = () => mentionAgent(emoteHosts());   // for the tests
}

export { init, MENTION_JS };
