import { badgeKinds } from '../../chat/feed-badges.js';

/* ---- Antislave's chat data (its in-site/feed tap) as ALL's messages (chat/feed-parse.js says what a message is) ----
   Its tap passes on each thing on its own: { t: 'message' | 'shown', r: <a chat_messages row>, emotes } (a row: id,
   source, username, badges (its names: moderator, vip, og, verified, broadcaster, subscriber, founder), color, content,
   kick_id, sent_at, emotes (a relayed Twitch line's: { name: id }), reply ({ id, to, text })), { t: 'clear', r } (a
   channel_chat_clears row), { t: 'hide', id } (a Kick id), { t: 'pin', p } (a channel_pin row), { t: 'unpin' }, and
   Kick's { t: 'kick', ev, d } for its relayed Kick lines, and its AutoMod's holds ({ t: 'held_item', r }, { t: 'held_gone', id }). Nothing here touches the page (the unit tests load it on its
   own).

   Many of its streamers stream to Kick and Twitch at the same time, and its chat relays their chat there: a relayed
   line says where it was said (source 'kick', 'twitch' or 'x'; its own lines 'antislave'), kept on ALL's message as
   relay ('kick' | 'twitch' | 'x'; none for its own). A relayed Kick line's id is its Kick id (the one Kick's own chat
   gives it, so Kick's deletions find it), any other line's its row's number. */

const KICK_EMOTE = id => `https://files.kick.com/emotes/${id}/fullsize`;
const TWITCH_EMOTE = id => `https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/2.0`;
const RELAYS = { kick: 'kick', twitch: 'twitch', x: 'x' };
const https = u => (/^https:\/\/[^\s"'<>]+$/.test(String(u || '')) ? String(u) : '');

// A line's words as parts: Kick's emotes ("[emote:123:name]"), its own ("[emote:name]": the pictures its page has for
// them, pics { name: url }; one it hasn't got is its name), and a relayed Twitch line's (its row's emotes { name: id },
// whole words)
function antislaveParts(text, pics = {}, twitch = null){
  const parts = [], add = x => { if (!x) return; const l = parts[parts.length - 1]; if (l && l.text !== undefined) l.text += x; else parts.push({ text: x }); };
  const tw = twitch && typeof twitch === 'object' ? twitch : {};
  String(text || '').split(/(\[emote:\d+:[^\]\s]{1,64}\]|\[emote:[A-Za-z0-9_]{1,64}\])/).forEach(x => {
    let m = /^\[emote:(\d+):([^\]\s]+)\]$/.exec(x);
    if (m) return parts.push({ emote: KICK_EMOTE(m[1]), name: m[2] });
    m = /^\[emote:([A-Za-z0-9_]+)\]$/.exec(x);
    if (m) return https(pics[m[1]]) ? parts.push({ emote: pics[m[1]], name: m[1] }) : add(m[1]);
    if (!Object.keys(tw).length) return add(x);
    x.split(/(\s+)/).forEach(w => (tw[w] && /^[\w-]{1,80}$/.test(String(tw[w])) ? parts.push({ emote: TWITCH_EMOTE(tw[w]), name: w }) : add(w)));
  });
  return parts;
}
const idOf = r => (r.kick_id ? String(r.kick_id) : String(r.id));
function antislaveMsg(r, pics){
  if (!r || r.id === undefined || r.id === null || !r.username) return null;
  const sender = String(r.username), relay = RELAYS[r.source] || '';
  const reply = r.reply && typeof r.reply === 'object' && r.reply.to ? { id: r.reply.id ? String(r.reply.id) : '', sender: String(r.reply.to).replace(/^@/, ''),
    login: String(r.reply.to).replace(/^@/, '').toLowerCase(), body: String(r.reply.text || '') } : null;
  return { site: 'antislave', kind: 'message', id: idOf(r), t: Date.parse(r.sent_at) || Date.now(), sender, login: sender.toLowerCase(),
    color: /^#[0-9a-f]{6}$/i.test(r.color || '') ? r.color : '', userId: '', badges: badgeKinds(Array.isArray(r.badges) ? r.badges : []),
    parts: antislaveParts(r.content, pics || {}, r.source === 'twitch' ? r.emotes : null), ...(reply ? { reply } : {}), ...(relay ? { relay } : {}) };
}
// Its pin (a channel_pin row: who said it, where, their badges and colour, the words, when it was pinned) as ALL's
function pinOf(p){
  const msg = antislaveMsg({ id: 'pin-' + (p.pinned_at || ''), username: p.author, source: p.author_source || 'antislave', badges: p.author_badges,
    color: p.author_color, content: p.content, sent_at: p.pinned_at }, {});
  return msg ? { site: 'antislave', kind: 'pin', id: msg.id, msg, t: Date.now() } : null;
}
// Someone's lines cleared (a channel_chat_clears row: by their name here, on Kick or on Twitch), or the whole chat's
function clearOf(r){
  const t = Date.parse(r.cleared_at) || Date.now(), who = r.target_handle || r.target_kick || r.target_twitch;
  return who ? { site: 'antislave', kind: 'clear', login: String(who).toLowerCase(), t } : { site: 'antislave', kind: 'clearall', t };
}
// Kick's own news about its relayed lines: one deleted, someone banned or timed out there, its chat cleared
function kickNews(ev, d){
  const t = Date.now();
  if (ev === 'MessageDeletedEvent') return d.message && d.message.id ? { site: 'antislave', kind: 'delete', target: String(d.message.id), t } : null;
  if (ev === 'UserBannedEvent'){
    const u = d.user && (d.user.username || d.user.slug); if (!u) return null;
    const mins = +d.duration || 0;
    return { site: 'antislave', kind: 'clear', login: String(u).toLowerCase(), t, until: d.permanent === false || mins ? t + mins * 60000 : 0 };
  }
  return ev === 'ChatroomClearEvent' ? { site: 'antislave', kind: 'clearall', t } : null;
}
// One of its AutoMod's holds (an automod_pending row: id, author, author_avatar, content, reason, score, created_at) as
// ALL's held card, by its own id (held-<id>: not a line's), with the reason its moderators' view gives; one gone from
// the list (allowed or denied, it doesn't say which)
const HOLD_WHY = { hate: 'Hate', harassment: 'Harassment', sexual: 'Sexual', violence: 'Violence', 'self-harm': 'Self-harm', illicit: 'Drugs or weapons', held: '' };
function heldOf(r){
  if (!r || r.id === undefined || r.id === null || !r.author) return null;
  const msg = antislaveMsg({ id: 'held-' + r.id, username: r.author, source: 'antislave', content: r.content, sent_at: r.created_at }, {});
  if (!msg) return null;
  const why = HOLD_WHY[r.reason] !== undefined ? HOLD_WHY[r.reason] : typeof r.reason === 'string' ? r.reason.slice(0, 40) : '';
  return { site: 'antislave', kind: 'held', id: msg.id, msg, status: 'PENDING', why, by: '', t: msg.t };
}
function parseAntislave(x){
  if (!x || typeof x !== 'object') return null;
  if (x.t === 'message' || x.t === 'shown') return antislaveMsg(x.r, x.emotes);
  if (x.t === 'pin') return x.p && x.p.content ? pinOf(x.p) : null;
  if (x.t === 'unpin') return { site: 'antislave', kind: 'unpin', t: Date.now() };
  if (x.t === 'clear') return x.r ? clearOf(x.r) : null;
  if (x.t === 'hide') return x.id ? { site: 'antislave', kind: 'delete', target: String(x.id), t: Date.now() } : null;
  if (x.t === 'kick') return kickNews(x.ev, x.d || {});
  if (x.t === 'held_item') return heldOf(x.r);
  if (x.t === 'held_gone') return x.id !== undefined && x.id !== null && x.id !== '' ? { site: 'antislave', kind: 'held', id: 'held-' + x.id, msg: null, status: 'HANDLED', why: '', by: '', t: Date.now() } : null;
  return null;
}

// What chat/feed-parse.js asks a site's reader (sites/twitch/feed.js says what each is). Its tap's kinds: a table's new
// row (a chat line with where it was said: 'chat_messages:kick'), a Supabase event, Kick's events ('kick:<event>')
const antislaveFeed = {
  parse: parseAntislave,
  known: { 'chat_messages:antislave': 'a message', 'chat_messages:kick': 'a message relayed from the streamer’s Kick chat',
    'chat_messages:twitch': 'a message relayed from the streamer’s Twitch chat', 'chat_messages:x': 'a message relayed from the streamer’s X',
    channel_chat_clears: 'someone’s messages cleared, or the whole chat', hidden_messages: 'a message taken down', pinned_messages: 'a pin or one taken down (asked again)',
    'kick:MessageDeletedEvent': 'a relayed Kick message deleted', 'kick:UserBannedEvent': 'someone banned or timed out on Kick', 'kick:ChatroomClearEvent': 'the Kick chat cleared' },
  ignored: { phx_reply: 'the connection’s own answers', phx_close: 'the connection’s own housekeeping', phx_error: 'the connection’s own housekeeping',
    system: 'the connection’s own housekeeping', presence_state: 'who’s here (not read)', presence_diff: 'who’s here (not read)', 'broadcast:typed': 'someone typing' },
  // Kick's other events: its lines come relayed (chat_messages), and the rest is Kick's own (ALL reads it from Kick)
  ignoredMore: k => (/^kick:/.test(k) ? 'the streamer’s Kick chat (its messages come relayed; the rest, Kick’s own)' : ''),
  kindOf: null,
  antislaveParts
};

export { antislaveFeed };
