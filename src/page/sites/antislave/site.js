import { Site } from '../adapter.js';

// Antislave, as the rest of the page sees it (the same shape as kick/site.js, which says more). Its channel ids are
// "as:name". (A first outline: its folder fills in the rest.)

const antislave = new Site({   // (what each slot is for, and its default: sites/adapter.js)
  id: 'antislave',
  idFor: name => 'as:' + name.replace(/^@/, '').toLowerCase(),
  handle: ch => ch.slice(3),
  label: ch => ch.slice(3),
  fromUrl(host, parts){
    if (host !== 'antislave.com' && !host.endsWith('.antislave.com')) return undefined;
    return null;
  },
  streamUrl: ch => `https://www.antislave.com/${antislave.handle(ch)}`,
  chatUrl: ch => `https://www.antislave.com/popout/${antislave.handle(ch)}/chat`,
  pageUrl: ch => `https://www.antislave.com/${antislave.handle(ch)}`,
  profileUrl: ch => `https://www.antislave.com/${antislave.handle(ch)}`,
  me: { setting: 'myAntislave', valid: /^[A-Za-z0-9_]{2,40}$/, at: true, named: true, word: 'username' },
  colors: { dot: '#e5202e', brand: '#e5202e' }
});

export { antislave };
