// Antislave's main-process side (what every site module gives: sites/index.js). (A first outline: its folder fills in
// the rest.)
const { SiteAdapter } = require('../adapter');   // (what every site's adapter has: adapter.js)

// A link on its pages -> the channel id it's for, or null
function fromLink(href) {
  let u; try { u = new URL(href, 'https://www.antislave.com/'); } catch { return null; }
  return /(^|\.)antislave\\.com$/.test(u.hostname) ? null : null;
}
// A request to it, in words for Settings › Developer (devlog.js), or null when it isn't its
function describeRequest(u) {
  return /(^|\.)antislave\\.com$/.test(u.hostname) ? 'page' : null;
}

function create(ctx) {
  const { site } = ctx;
  return new SiteAdapter({
    id: site.id, site,
    loginUrl: 'https://www.antislave.com/',
    named: false,
    signedIn: async () => false,
    account: async () => null,
    liveOne: async () => null,
    profile: async () => null,
    byName: name => 'as:' + String(name).toLowerCase(),
    fromLink
  });
}

module.exports = { create, describeRequest, fromLink };
