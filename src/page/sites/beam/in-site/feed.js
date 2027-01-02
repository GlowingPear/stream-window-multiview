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
  const heard = (text, name, url) => {
    if (url && !/\/rooms\/[^/]+\/stream/.test(String(url))) return;   // (its own notifications' connection)
    let d; try { d = JSON.parse(text); } catch (e) { return; }
    if (!d || typeof d !== 'object') return;
    const t = name && name !== 'message' ? String(name) : nameOf(d);
    if (!t) return;
    // (a message relayed from the streamer's chat on another site says where from; a whisper is a private message)
    const kind = t === 'messages' ? 'messages:' + (d.whisper ? 'whisper' : !d.senderType || d.senderType === 'beam' ? 'beam' : 'relay')
      : t === 'events' ? 'events:' + String(d.eventType || '') : (t === 'moderation' || t === 'dynamic_pins' || t === 'polls') && d.type ? t + ':' + d.type : t;
    sample(kind, text);
    // (all but its housekeeping, your own standing, who's watching, polls, held messages' counts and the lines relayed from
    // the streamer's other sites: ALL has no use for them)
    if (!/^(init|presence|standing|cosmetics|polls|held|held_outcome|app_delivery_failed|keepalive|reconnect)$/.test(t) && kind !== 'messages:whisper' && kind !== 'messages:relay') push({ t, d });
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

export { beamModes, beamPins, beamShown, beamSignedOut, beamTap };
