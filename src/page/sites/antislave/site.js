import { Site } from '../adapter.js';
import { antislaveFeed } from './feed.js';
import { antislaveConsent, antislaveHeldDecide, antislaveModAction, antislavePins, antislaveShown,
  antislaveSignedOut, antislaveTap } from './in-site/feed.js';

// Antislave, as the rest of the page sees it (the same shape as kick/site.js, which says more). Its channel ids are
// "as:name" (www.antislave.com/<name>, the name in lower case; the site shows it in its own capitals, CashMeow style).
// Its chat has a page of its own (/popout/<name>/chat); its player hasn't, so the stream window is the channel's page
// trimmed to its player, as YouTube's watch page is (playerCss, playerFitJs).

const AS = 'https://www.antislave.com';
// A name there (letters, numbers and _), or null
const asName = s => (/^[A-Za-z0-9_]{1,32}$/.test(s || '') ? s.toLowerCase() : null);
// Its own pages' first words (not channels): its app's views and its fixed pages
const AS_PAGES = new Set(['app', 'auth', 'api', 'assets', 'storage', 'browse', 'following', 'settings', 'dashboard', 'search', 'lounge', 'lounges', 'rooms', 'room',
  'games', 'market', 'shop', 'music', 'films', 'events', 'event', 'community', 'forum', 'privacy', 'terms', 'support', 'help', 'contact', 'golive', 'overlay',
  'popout', 'clips', 'clip', 'shorts', 'post', 'posts', 'premium', 'apps', 'developers', 'careers', 'sports', 'pit', 'movienight', 'movienights',
  'delete-account', 'delete-my-account', 'account-deletion', 'data-deletion', 'child-safety', 'child-safety-standards', 'modview', 'deck', 'recaps',
  'space', 'signup', 'login', 'logout', 'watch', 'live', 'category', 'categories', 'feed', 'earn', 'about', 'drops', 'unchained', 'home', 'notfound']);
const handleOf = ch => ch.slice(3);

// The stream window: its channel page with only its player showing, filling the window (its own controls stay, over the
// video). Everything else on the page is hidden; the parts around the player lose what would hold a fixed player inside
// them (their container sizing, transforms). Its player is moved by a transform of its own (its mini player): taken off.
// Offline, its "isn't live" card shows instead; its cookie question shows over it all (cookieJs answers it).
const AS_CSS = `
html, body { overflow: hidden !important; background: #000 !important; }
body { visibility: hidden !important; }
.app, .main, .watch-layout, .w-main, .w-player, .stage-slot, .stage-root {
  contain: none !important; container-type: normal !important; transform: none !important; filter: none !important; will-change: auto !important; }
.w-player .live-player, .w-player .w-embed > iframe, .w-player .w-offair {
  visibility: visible !important; position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important;
  max-width: none !important; max-height: none !important; margin: 0 !important; border-radius: 0 !important; transform: none !important; translate: none !important;
  z-index: 2147483646 !important; background: #000 !important; }
.w-player .live-player video { width: 100% !important; height: 100% !important; object-fit: contain !important; }
.w-player .w-offair { display: flex !important; flex-direction: column !important; align-items: center !important; justify-content: center !important; }
.cookie-banner { visibility: visible !important; z-index: 2147483647 !important; }
`;
// Its player measures itself on a resize: nudged after the CSS above resizes it. Its intro (a welcome that plays over a
// first visit) is marked seen, as its own "nointro" in the address only keeps it away from that page.
const AS_FIT_JS = `(function(){
  try { if (!localStorage.getItem('as_intro_seen')) localStorage.setItem('as_intro_seen', new Date().toISOString()); } catch (e) {}
  const kick = () => window.dispatchEvent(new Event('resize'));
  [0, 300, 1000, 2500, 5000].forEach(t => setTimeout(kick, t));
})()`;

const antislave = new Site({   // (what each slot is for, and its default: sites/adapter.js)
  id: 'antislave',
  mentions: true,        // mention alerts read its chat's connection (your name, Settings › Mentions)
  screenMentions: false, // (only from its connection)
  mentionEnd: '\\b',     // its names are letters, numbers and _
  threadedReplies: false,   // (ALL replies with an @: its own reply is its line's menu)
  timeoutCmd: null, banCmd: null, modRequest: null,   // (ALL's mod actions are its chat page's own requests: inSite.modAction)
  deleteMods: false,
  spamAlerts: true,      // spam alerts read its chat
  isHost: (ch, name) => !!name && String(name).replace(/^@/, '').toLowerCase() === handleOf(ch),
  flagged: true,         // Settings › Flagged: messages its AutoMod holds for the channel's moderators (alerts/flagged.js)
  feedReaders: true,     // the alerts, chat over the stream and counts read its chat's connection (chat/chat-feed.js)
  emoteLists: false,
  pageCommands: false,
  // its AutoMod's holds (its automod_pending, asked by the tap), allowed or denied by its own request (inSite's
  // heldDecide); one allowed comes into its chat as a new line
  held: { by: 'AutoMod', expires: false, yours: false, reposts: true, allow: 'Allow', deny: 'Deny', denied: 'denied' },
  pasteHints: ['<code>antislave.com/nightowl</code> or <code>as:nightowl</code>: an Antislave channel'],
  following: false,
  roundsFollowers: false,
  offlineChat: true,     // (its chat is open whether it's live or not)
  liveVideo: false,
  chatMax: 200,          // (its box takes 200; 400 for some of its paying members)
  emotes: { none: null, paste: null },
  feed: antislaveFeed,   // its chat's data as ALL's messages (feed.js; chat/feed-parse.js)
  chat: { ownIcons: false, globalBadges: false, look: false, shared: false, modByLater: false, hypeTrains: false, modesAgain: false },
  // The scripts that run inside its chat page, its parts of them (see kick/site.js's inSite): in-site/feed.js
  inSite: {
    tap: antislaveTap, pins: antislavePins, shown: antislaveShown, badges: null, modes: null,   // (its badges are ALL's own: no pictures to ask for)
    icons: null, look: null, room: null, hypeTrain: null, channels: null, commands: null,
    reply: null, replyAt: null, replyPress: null, heldCard: null, heldDecide: antislaveHeldDecide, signedOut: antislaveSignedOut, modAction: antislaveModAction,
    // its emotes in its chat's lines: Kick's, 7TV's and its own pictures
    emote: { look: ['#e8112d', '#ffffff', 'Antislave emote'],
      find: (img, u) => (img.classList && (img.classList.contains('cht-emote') || /^(cdn\.7tv\.app|www\.antislave\.com|api\.antislave\.com)$/.test(u.hostname)) && img.closest && img.closest('.chat-scroll') ? { big: u.href } : null),
      host: null, path: null, pics: 'files\\.kick\\.com\\/emotes\\/|cdn\\.7tv\\.app\\/emote\\/|www\\.antislave\\.com\\/assets\\/|api\\.antislave\\.com\\/storage\\/' }
  },
  // Its cookie question, answered "Decline" in its stream and chat pages (in-site/feed.js antislaveConsent)
  cookieJs: `(${antislaveConsent})()`,
  // How in-site/send.js sends in its chat (see kick/site.js's send): its send button, off until it has seen the text
  send: { button: '.chat-bottom .cb-send', inner: null, waitEnabled: true, realPress: false },
  likes: null,
  settingWords: {},
  chatCommands: [],
  liveCommands: null,
  // A name in ALL (see kick/site.js): its chat shows the colour each person picked (a relayed line, theirs there)
  nameStyle: m => (/^#[0-9a-f]{6}$/i.test(m.color || '') ? { color: m.color } : null),
  quality: null,   // (its player is hls.js inside its own script, out of windows/quality.js's reach)
  // your username: its chat names people "@name"; its login says whose (the main process reads it)
  me: { setting: 'myAntislave', valid: /^[A-Za-z0-9_]{1,32}$/, at: true, named: true, word: 'username' },
  login: { fromPages: false, firefox: false, unfollow: false },
  colors: { dot: '#e8112d', brand: '#e8112d' },
  shoutouts: null,
  idFor: name => 'as:' + name.replace(/^@/, '').toLowerCase(),
  // "as:name", "antislave:name"
  fromText(raw){ const m = raw.match(/^(?:as|antislave)\s*:\s*@?([A-Za-z0-9_]{1,32})$/i); return m ? { channel: 'as:' + m[1].toLowerCase(), only: null } : undefined; },
  handle: handleOf,
  label: handleOf,
  // www.antislave.com/<name> (and its tabs: /<name>/videos, /<name>/post/…), its chat (/popout/<name>/chat) and its chat
  // for a stream's overlay (/overlay/chat/<name>); its other pages aren't channels
  fromUrl(host, parts){
    if (host !== 'antislave.com' && !host.endsWith('.antislave.com')) return undefined;
    const to = n => (asName(n) ? { channel: 'as:' + asName(n), only: null } : null);
    if (parts[0] === 'popout' && parts[2] === 'chat' && parts.length === 3) return to(parts[1]);
    if (parts[0] === 'overlay' && parts[1] === 'chat' && parts.length === 3) return to(parts[2]);
    if (!parts[0] || AS_PAGES.has(parts[0].toLowerCase())) return null;
    return to(parts[0]);
  },
  // (nointro: its first-visit intro doesn't play over the stream)
  streamUrl: ch => `${AS}/${handleOf(ch)}?nointro`,
  chatUrl: ch => `${AS}/popout/${handleOf(ch)}/chat`,
  pageUrl: (ch, kind) => (kind === 'chat' ? antislave.chatUrl(ch) : `${AS}/${handleOf(ch)}`),
  profileUrl: ch => `${AS}/${handleOf(ch)}`,
  modUrl: () => null,
  chatCss: null,
  // its chat's message list (in-site/stick-bottom.js)
  chatScroll: { list: '.chat-scroll', resume: null },
  support: null,
  // its box (a text box of its own, its words in data-placeholder): "Message <name>'s chat" ("… Kick chat" where your
  // line goes to the streamer's Kick chat)
  chatBox: { box: '.chat-field .cbx', hint: '.chat-field .cbx', attrs: ['data-placeholder', 'aria-label'], says: '^(message .+\'s (kick )?chat|send a message)$' },
  stuckJs: null,   // (its player picks the stream up again by itself)
  startJs: null,   // (it starts by itself)
  playerCss: AS_CSS,
  playerFitJs: AS_FIT_JS,
  // A raid: its page sends you on to the raided channel's page (www.antislave.com/<name>)
  raidTarget(kind, u){
    if (!/(^|\.)antislave\.com$/.test(u.hostname)) return null;
    const r = antislave.fromUrl(u.hostname.replace(/^www\./, ''), u.pathname.split('/').filter(Boolean));
    return r && r.channel ? r.channel : null;
  }
});

export { antislave };
