/* ---- Beam's parts of the scripts that read its chat page for ALL (in-site/feed.js has the shared part of each) ----
   Each one runs inside a Beam page, as text (see "Scripts that run inside the sites" in src/page/README.md): it can't
   use anything outside itself, only what it's given. site.js plugs them in (its inSite slot), and the page passes them
   to in-site/feed.js's agents as it builds the script (sites/in-site.js). Its chat page is beamstream.gg/<channel>/chat
   (<channel>: its name, its uuid, or beamstreamgg%2F<uuid>), and its chat's room is the channel's number (its API's id). */

// feedAgent's tap: what Beam's chat connection brings. It's an EventSource (/api/chat/api/v1/rooms/<room>/stream) whose
// events each have a name (messages, deletions, bulk_deletion, clear, moderation, events, the chat's modes, dynamic_pins,
// polls, held, presence, standing, cosmetics, init) and a JSON text. Each one ALL reads is passed on as { t: <its name>, d:
// <its data> } (push); every kind counted for Settings › Developer › Chat events (sample: its name, with its own kind after
// a ':' where it has one: messages:beam or messages:relay, events:follow, moderation:ban). heard(text, name, url) is
// given the event's name and its connection's address when feedAgent has them; without them it tells the kind by the
// data's shape (a message has its sender and content, an event its eventType, …). The page's other EventSource (its
// own notifications, /api/main/api/v1/sse/…) isn't the chat's: left out.
// Its held messages, for moderators: as the connection opens (init) and at each new hold (held's message_held, which
// says only how many wait), its held list (/api/chat/api/v1/rooms/<room>/held?status=pending, which only a moderator
// may read) is asked again, one question at a time, each hold passed on as { t: 'held_item', d }; a hold handled is the
// connection's own held event (message_approved, message_rejected), passed on as it is.
// -> heard(text, name, url), for each text the connection brings (heard.events: from an EventSource, not a websocket)
function beamTap({ push, sample }){
  const MOD = /^(ban|mute|unban|timeout|vip_add|vip_remove|mod_add|mod_remove)$/;
  // its name, from the data's shape (when the connection's event name isn't given)
  const nameOf = d => {
    if (d.senderType !== undefined && d.content !== undefined) return 'messages';
    if (d.eventType) return 'events';
    if (d.senderFullSenderId) return 'bulk_deletion';
    if (d.messageId && (d.reason !== undefined || d.audience !== undefined || d.deletedBy !== undefined)) return 'deletions';
    if (d.source !== undefined && 'historyVisibleFromId' in d) return 'clear';
    if (typeof d.type === 'string' && (MOD.test(d.type) || d.bannedFullSenderId || d.mutedFullSenderId)) return 'moderation';
    if (typeof d.type === 'string' && /^dynamic_/.test(d.type)) return 'dynamic_pins';
    if (typeof d.type === 'string' && /^poll_/.test(d.type)) return 'polls';
    if (typeof d.type === 'string' && /^message_(held|approved|rejected)$/.test(d.type)) return 'held';
    if (d.connectionId !== undefined || d.cosmetics !== undefined) return 'init';
    // (the chat's modes: named room_settings here, as the connection's own name for it is a word these scripts' test keeps out)
    if (d.payload && typeof d.payload === 'object' && (d.payload.restrictions || 'slowModeSeconds' in d.payload)) return 'room_settings';
    return '';
  };
  // its room: the connection's address says it; else its channel's number (its chat page's address names the channel)
  let room = '', asking = false, again = false;
  const roomOf = async () => {
    if (room) return room;
    const m = /^\/((?:beamstreamgg%2F)?[^/]+)\/(?:obs-)?chat\/?$/i.exec(location.pathname);
    if (!m) return '';
    const c = await (await fetch('/api/main/api/v1/channel/' + m[1], { credentials: 'include' })).json();
    return (room = c && c.id ? String(c.id) : '');
  };
  const heldList = async () => {
    if (typeof fetch !== 'function' || typeof location === 'undefined') return;
    if (asking){ again = true; return; }
    asking = true;
    try {
      const id = await roomOf();
      const r = id ? await fetch(`/api/chat/api/v1/rooms/${id}/held?status=pending`, { credentials: 'include' }) : null;
      const j = r && r.ok ? await r.json() : null;   // (not a moderator: refused)
      (j && Array.isArray(j.messages) ? j.messages : []).forEach(d => { if (d && d.id) push({ t: 'held_item', d }); });
    } catch (e) {}
    asking = false;
    if (again){ again = false; heldList(); }
  };
  const heard = (text, name, url) => {
    if (url && !/\/rooms\/[^/]+\/stream/.test(String(url))) return;   // (its own notifications' connection)
    if (url && !room) room = (/\/rooms\/([^/?]+)\/stream/.exec(String(url)) || [])[1] || '';
    let d; try { d = JSON.parse(text); } catch (e) { return; }
    if (!d || typeof d !== 'object') return;
    const t = name && name !== 'message' ? String(name) : nameOf(d);
    if (!t) return;
    // (a message relayed from the streamer's chat on another site says where from; a whisper is a private message)
    const kind = t === 'messages' ? 'messages:' + (d.whisper ? 'whisper' : !d.senderType || d.senderType === 'beam' ? 'beam' : 'relay')
      : t === 'events' ? 'events:' + String(d.eventType || '') : (t === 'moderation' || t === 'dynamic_pins' || t === 'polls' || t === 'held') && d.type ? t + ':' + d.type : t;
    sample(kind, text);
    if (t === 'init' || kind === 'held:message_held') heldList();   // (its held list, asked again: see above)
    // (all but its housekeeping, your own standing, who's watching, polls, a new hold's count and the lines relayed from the
    // streamer's other sites: ALL has no use for them)
    if (!/^(init|presence|standing|cosmetics|polls|held_outcome|app_delivery_failed|keepalive|reconnect)$/.test(t) && kind !== 'messages:whisper' && kind !== 'messages:relay' && kind !== 'held:message_held') push({ t, d });
  };
  heard.events = true;
  return heard;
}

// shownAgent's part: the messages the chat already shows, as its own history has them (the same request its chat makes
// as it opens: the newest 50, messages and events), oldest first. -> [raw] (none: [])
async function beamShown(){
  const m = /^\/((?:beamstreamgg%2F)?[^/]+)\/(?:obs-)?chat\/?$/i.exec(location.pathname);
  if (!m) return [];
  const c = await (await fetch('/api/main/api/v1/channel/' + m[1], { credentials: 'include' })).json();
  if (!c || !c.id) return [];
  const h = await (await fetch(`/api/chat/api/v1/rooms/${c.id}/history?limit=50`, { credentials: 'include' })).json();
  return (h && Array.isArray(h.items) ? h.items : []).filter(x => x && x.id && !x.whisper).slice().sort((a, b) => (+a.createdAtMs || 0) - (+b.createdAtMs || 0))
    .map(d => ({ t: 'shown', d }));
}

// pinsAgent's part: the chat's pins as it opens (each as its live pin event would bring it). -> [raw] or null
async function beamPins(){
  const m = /^\/((?:beamstreamgg%2F)?[^/]+)\/(?:obs-)?chat\/?$/i.exec(location.pathname);
  if (!m) return null;
  const c = await (await fetch('/api/main/api/v1/channel/' + m[1], { credentials: 'include' })).json();
  if (!c || !c.id) return null;
  const p = await (await fetch(`/api/chat/api/v1/rooms/${c.id}/pins`, { credentials: 'include' })).json();
  const list = p && Array.isArray(p.pins) ? p.pins : [];
  return list.map(x => ({ t: 'dynamic_pins', d: { type: 'dynamic_pin', payload: x } })).slice(-1);
}

// modesAgent's part: the chat's modes (its room's restrictions) and where you stand in it (its /me: owner, moderator, VIP,
// subscriber), signed in or not (its /auth/user answers only with a login). -> { modes, me } or null
async function beamModes(){
  const m = /^\/((?:beamstreamgg%2F)?[^/]+)\/(?:obs-)?chat\/?$/i.exec(location.pathname);
  if (!m) return null;
  const j = async u => { const r = await fetch(u, { credentials: 'include' }); return r.ok ? r.json() : null; };
  const c = await j('/api/main/api/v1/channel/' + m[1]);
  if (!c || !c.id) return null;
  const room = await j('/api/chat/api/v1/rooms/' + c.id);
  const x = (room && room.restrictions) || {};
  const modes = { slow: +x.slowModeSeconds || 0, followers: x.followerOnly ? +x.followerMinDuration || 0 : null, subs: !!x.subscriberOnly,
    emotes: !!(x.emoteOnlyBeam || x.emoteOnlyUnichat), verified: !!x.verifiedEmailRequired };
  const who = await j('/api/main/api/v1/auth/user');
  if (!who || !who.userId) return { modes, me: { signedIn: false } };
  const me = (await j(`/api/chat/api/v1/rooms/${c.id}/me`)) || {};
  return { modes, me: { signedIn: true, follower: false, followedAt: 0, sub: !!me.isSubscriber, mod: !!(me.isModerator || me.isStaff), vip: !!me.isVip, host: !!me.isOwner, banned: !!me.isBanned } };
}

// signedOut's part (toolbar/login-lost.js): whether its chat shows you signed out. Its chat box (a contenteditable
// textbox): signed in (false); instead a way to log in or join where the box would be: signed out (true); neither
// yet: null
const beamSignedOut = () => {
  const shown = el => !!(el && el.offsetParent);
  if (shown(document.querySelector('[role="textbox"][contenteditable="true"][data-placeholder]'))) return false;
  const signIn = [...document.querySelectorAll('a[href^="/login"], a[href^="/join"], button')].find(b => shown(b) && (/^\/(login|join)/.test(b.getAttribute('href') || '') || /^\s*(log ?in|sign ?in|join)\b/i.test(b.innerText || '')));
  return signIn ? true : null;
};

// heldDecide's part (chat/all-chat.js's held cards): a held message approved or rejected, as its own moderators' list
// does it (its room's held/<id>/resolve, with your login: its page's own cookies), never banning its sender.
// -> 'done', 'gone' (handled already: its 409) or 'failed'
async function beamHeldDecide(action, id){
  const m = /^\/((?:beamstreamgg%2F)?[^/]+)\/(?:obs-)?chat\/?$/i.exec(location.pathname);
  if (!m || !id || (action !== 'allow' && action !== 'deny')) return 'failed';
  try {
    const c = await (await fetch('/api/main/api/v1/channel/' + m[1], { credentials: 'include' })).json();
    if (!c || !c.id) return 'failed';
    const r = await fetch(`/api/chat/api/v1/rooms/${c.id}/held/${encodeURIComponent(String(id))}/resolve`, { method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action === 'allow' ? { action: 'approve', acknowledgedShadowban: false } : { action: 'reject', banUser: false }) });
    return r.ok ? 'done' : r.status === 409 ? 'gone' : 'failed';
  } catch (e) { return 'failed'; }
}

export { beamHeldDecide, beamModes, beamPins, beamShown, beamSignedOut, beamTap };
