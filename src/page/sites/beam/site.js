import { Site } from '../adapter.js';

// Beam, as the rest of the page sees it (the same shape as kick/site.js, which says more). Its channel ids are
// "bm:name". (A first outline: its folder fills in the rest.)
// its address's part: a name or uuid, or beamstreamgg%2F<uuid> for "bm:g:<uuid>"
const slugOf = ch => (ch.startsWith('bm:g:') ? 'beamstreamgg%2F' + ch.slice(5) : ch.slice(3));

const beam = new Site({   // (what each slot is for, and its default: sites/adapter.js)
  id: 'beam',
  idFor: name => 'bm:' + name.replace(/^@/, '').toLowerCase(),
  handle: ch => ch.slice(3),
  label: ch => ch.slice(3),
  fromUrl(host, parts){
    if (host !== 'beamstream.gg' && !host.endsWith('.beamstream.gg')) return undefined;
    return null;
  },
  streamUrl: ch => `https://beamstream.gg/${slugOf(ch)}/embed`,
  chatUrl: ch => `https://beamstream.gg/${slugOf(ch)}/chat`,
  pageUrl: ch => `https://beamstream.gg/${slugOf(ch)}`,
  profileUrl: ch => `https://beamstream.gg/${slugOf(ch)}`,
  me: { setting: 'myBeam', valid: /^[A-Za-z0-9_]{2,40}$/, at: true, named: true, word: 'username' },
  colors: { dot: '#2f8cff', brand: '#2f8cff' }
});

export { beam };
