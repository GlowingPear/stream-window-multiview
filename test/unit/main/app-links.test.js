// Links that open the app on a page (src/main/app-links.js): Grapevine's streammultiview://settings/connected-apps/pear-drops,
// from macOS' open-url or the arguments, waiting until the page can show it; anything else is ignored.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createAppLinks } = require('../../../src/main/app-links');
const HAVE = (() => { try { require.resolve('@streamorchard/grapevine'); return true; } catch { return false; } })();
const NEEDS = { skip: !HAVE && 'needs @streamorchard/grapevine (npm install)' };

test('a link waits for the page, then opens Connected apps about the app it names; others are ignored', NEEDS, () => {
  const shown = [];
  const links = createAppLinks({ show: l => shown.push([l.link, l.from && l.from.slug]) });
  assert.equal(links.scheme, 'streammultiview');
  assert.equal(links.argv(['/Applications/Stream Multiview', '--flag']), false, 'no link: nothing');
  assert.equal(links.url('streammultiview://settings/connected-apps/pear-drops'), true);
  assert.deepEqual(shown, [], 'the page isn\'t ready yet');
  links.ready();
  assert.deepEqual(shown, [['connected-apps', 'pear-drops']]);
  links.ready();
  assert.equal(shown.length, 1, 'shown once');
  assert.equal(links.argv(['C:\\Stream Multiview.exe', 'streammultiview://settings/connected-apps']), true);
  assert.deepEqual(shown.at(-1), ['connected-apps', null]);
  for (const bad of ['peardrops://settings/connected-apps/stream-multiview', 'streammultiview://settings/sync', 'https://example.com', 42]) assert.equal(links.url(bad), false, String(bad));
  assert.equal(shown.length, 2);
});

test('the links package.json declares are the ones Grapevine\'s list says this app has, so other apps open them', NEEDS, () => {
  const { grapevine } = require('../../../package.json');
  const known = require('@streamorchard/grapevine').KNOWN_APPS.find(a => a.id === grapevine.app);
  assert.equal(grapevine.scheme, known.scheme);
  assert.deepEqual(grapevine.links, known.links);
  // and electron-builder registers that scheme with the system
  assert.deepEqual(require('../../../package.json').build.protocols.flatMap(p => p.schemes), [grapevine.scheme]);
});

test('a link to anything but Connected apps, or one Grapevine can\'t read: nothing', () => {
  const other = createAppLinks({ show: () => assert.fail('shown'), gv: { readAppLink: () => ({ link: 'sync', from: null }), appLinkIn: () => null } });
  other.ready();
  assert.equal(other.url('streammultiview://settings/sync'), false);
  const links = createAppLinks({ show: () => assert.fail('shown'), gv: { readAppLink: () => null, appLinkIn: () => null } });
  assert.equal(links.url('streammultiview://settings/connected-apps'), false);
  assert.equal(links.argv(['streammultiview://settings/connected-apps']), false);
});
