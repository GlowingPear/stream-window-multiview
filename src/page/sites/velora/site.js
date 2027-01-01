import { Site } from '../adapter.js';

// Velora, as the rest of the page sees it (the same shape as kick/site.js, which says more). Its channel ids are
// "ve:name". (A first outline: its folder fills in the rest.)

const velora = new Site({   // (what each slot is for, and its default: sites/adapter.js)
  id: 'velora',
  idFor: name => 've:' + name.replace(/^@/, '').toLowerCase(),
  handle: ch => ch.slice(3),
  label: ch => ch.slice(3),
  fromUrl(host, parts){
    if (host !== 'velora.tv' && !host.endsWith('.velora.tv')) return undefined;
    return null;
  },
  streamUrl: ch => `https://www.velora.tv/embed/${velora.handle(ch)}`,
  chatUrl: ch => `https://www.velora.tv/dashboard/stream/popout?panels=chat&channel=${velora.handle(ch)}`,
  pageUrl: ch => `https://www.velora.tv/${velora.handle(ch)}`,
  profileUrl: ch => `https://www.velora.tv/${velora.handle(ch)}`,
  me: { setting: 'myVelora', valid: /^[A-Za-z0-9_]{2,40}$/, at: true, named: true, word: 'username' },
  colors: { dot: '#f5b82e', brand: '#f5b82e' }
});

export { velora };
