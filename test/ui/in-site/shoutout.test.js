// Shoutouts inside the Kick and Twitch chat pages (in-site/shoutout.js): a Shout out button at the start of each
// message's hover bar (or a bar of its own), a pill on a raid's line, who sent a message from the line's own data (Kick's
// slug: an address can have - where the name has _), the right-click menu's sender, the chat's recent people, and
// all of it gone when shoutouts are switched off. Stand-in lines in the app's own page, with the React data the sites
// draw them from. The names are made up.
const test = require('node:test');
const assert = require('node:assert/strict');
const { setup } = require('../app');
const { openApp } = setup();

const ICON = '<button class="kbtn" aria-label="Reply"><svg width="20" height="20" style="display:block"></svg></button><button class="kbtn" aria-label="Pin"><svg width="20" height="20" style="display:block"></svg></button>';
// Kick: a row ([data-index]) with its hover bar (group-hover:flex), its data on the row's .group
const KICK = (i, name, slug, text, { bar = true, data = true } = {}) => ({ html: `<div data-index="${i}"><div class="group"><div><div><button data-prevent-expand>${name}</button></div><span aria-hidden="true">:&nbsp;</span></div><span class="font-normal">${text}</span>`
  + (bar ? `<div class="hidden group-hover:flex">${ICON}</div>` : '') + '</div></div>', data: data && { i, message: { id: 'm' + i, created_at: new Date(Date.now() - (9 - i) * 1000).toISOString(), sender: { username: name, slug } } } });
// Kick's raid line as its chat draws it: no hover bar and no message, the raider's name as words of its own
const RAIDED = (i, name, n) => ({ html: `<div data-index="${i}"><div class="relative px-2"><div class="w-full rounded bg-surface-bg-highest px-2">`
  + `<span class="text-neutral pr-1 font-semibold" style="display: var(--chatroom-timestamps-display);">02:43 AM</span><svg data-ds-icon="Relocate" width="16" height="16"></svg>`
  + `<span class="text-surface-fg-subtle"><span aria-hidden="true" class="cursor-pointer font-bold">${name}</span> has raided with <span class="font-bold">${n}</span> viewers.</span></div></div></div>` });
// Kick's newer markup (November 2026): the line's group/message, its hover bar group-hover/message:flex, its buttons
// styled by data-* attributes with the icon in an adornment span (as its chat draws them, its icons left out)
const KBTN = label => `<button data-scope="button" data-part="root" aria-label="${label}" type="button" data-slot="button" data-variant="default" data-size="sm" data-icon-only="true" data-state="closed"><span data-scope="button" data-part="adornment" aria-hidden="true"><svg width="16" height="16" style="display:block"></svg></span></button>`;
const KICK_NOW = (i, name, slug, text) => ({ html: `<div data-index="${i}" class="absolute inset-x-0 top-0"><div class="group/message relative px-2"><div><div><button class="inline font-bold truncate" data-prevent-expand="true">${name}</button></div><span aria-hidden="true">:&nbsp;</span><span class="font-normal">${text}</span></div>`
  + `<div class="first-of absolute right-0 bottom-0 hidden items-center betterhover:group-hover/message:flex">${KBTN('Reply')}<div class="h-[18px] w-px"></div>${KBTN('Pin')}<div class="h-[18px] w-px"></div>${KBTN('Delete')}</div></div></div>`,
  data: { i, message: { id: 'm' + i, created_at: new Date().toISOString(), sender: { username: name, slug } } } });
async function page(t, rows, site = 'kick'){
  const p = await openApp(t, { width: 520, height: 640 });
  const logs = [];
  p.on('console', m => { if (m.text().startsWith('__kmv:shoutout ')) logs.push(JSON.parse(m.text().slice(15))); });
  await p.evaluate(([rows, site]) => {
    const c = document.createElement('div'); c.id = 'chat';
    c.style.cssText = 'position:fixed;left:10px;right:10px;top:60px;z-index:2147483646;background:#0e1112;font:15px sans-serif;color:#fff;padding:20px 0';
    c.innerHTML = rows.map(r => r.html).join(''); document.body.append(c);
    rows.forEach(r => {
      if (!r.data) return;
      const el = document.querySelector(site === 'kick' ? `[data-index="${r.data.i}"] > div` : `.chat-line__message[data-i="${r.data.i}"]`);
      el['__reactFiber$t'] = { memoizedProps: {}, return: { memoizedProps: { message: r.data.message } } };
    });
    window.messageAgent();
    window.shoutAgent(true, { site });
  }, [rows, site]);
  p.logs = logs;
  return p;
}

test('Kick: the button first in a message\'s hover bar; a press says who, by their address from the line\'s data; a raid\'s line gets a pill; no data: the name, said to be a name', async t => {
  const p = await page(t, [KICK(1, 'Pixel_Fox', 'pixel-fox', 'hello there'), KICK(2, 'MapleMoth', 'maplemoth', 'MapleMoth is now hosting with 23 viewers', { bar: false }),
    KICK(3, 'Oak_Moss', '', 'no data here', { data: false }), KICK(4, 'Fern', 'fern', 'a reward card', { bar: false })]);
  await p.hover('[data-index="1"]');
  assert.deepEqual(await p.$$eval('[data-index="1"] .group-hover\\:flex button', l => l.map(b => b.getAttribute('aria-label'))), ['Shout out Pixel_Fox', 'Reply', 'Pin'], 'first in its hover bar');
  assert.equal(await p.getAttribute('[data-index="1"] .kmv-so-b', 'title'), 'Shout out Pixel_Fox (Stream Multiview)');
  assert.deepEqual(await p.$eval('[data-index="1"] .kmv-so-b', b => [b.className, b.querySelector('svg').getAttribute('width')]), ['kbtn kmv-so-b kmv-so-like', '20'], 'the look of the site\'s own buttons: their class, an icon their size');
  await p.click('[data-index="1"] .kmv-so-b');
  await p.waitForTimeout(100);
  assert.deepEqual(p.logs, [{ site: 'kick', login: 'pixel-fox', name: 'Pixel_Fox', named: false }], 'its address, not the name shown');
  // a raid's line: a pill
  await p.hover('[data-index="2"]');
  assert.equal(await p.textContent('[data-index="2"] .kmv-so-pill'), 'Shout out');
  await p.click('[data-index="2"] .kmv-so-pill');
  // no data: the name on screen, said to be a name (the app looks its address up)
  await p.hover('[data-index="3"]');
  await p.click('[data-index="3"] .kmv-so-b');
  // no hover bar (a reward card): a bar of its own
  await p.hover('[data-index="4"]');
  assert.equal(await p.locator('[data-index="4"] .kmv-so-own .kmv-so-b').count(), 1);
  await p.waitForTimeout(100);
  assert.deepEqual(p.logs.slice(1), [{ site: 'kick', login: 'maplemoth', name: 'MapleMoth', named: false }, { site: 'kick', login: 'oak_moss', name: 'Oak_Moss', named: true }]);
  assert.equal(await p.locator('.kmv-so-b, .kmv-so-pill').count(), 4, 'one each, however often the pointer comes by');
  await p.hover('[data-index="1"]'); await p.hover('[data-index="2"]');
  assert.equal(await p.locator('.kmv-so-b, .kmv-so-pill').count(), 4);
  // the people who chatted here, oldest first
  assert.deepEqual(await p.evaluate(() => window.__kmvShout.chatters().map(x => [x.login, x.named, x.raid, x.t > 0])),
    [['pixel-fox', false, false, true], ['maplemoth', false, true, true], ['oak_moss', true, false, false], ['fern', false, false, true]]);
  // the right-click menu: who sent it
  await p.click('[data-index="1"] .font-normal', { button: 'right' });
  assert.deepEqual((await p.evaluate(() => window.__kmvMsg.ctx())).shout, { site: 'kick', login: 'pixel-fox', name: 'Pixel_Fox', named: false });
  // off: all of it gone, and the menu doesn't offer it; on again: back
  await p.evaluate(() => window.shoutAgent(false));
  assert.equal(await p.locator('[data-kmv-so]').count(), 0);
  await p.click('[data-index="1"] .font-normal', { button: 'right' });
  assert.equal((await p.evaluate(() => window.__kmvMsg.ctx())).shout, undefined);
  await p.hover('[data-index="3"]');
  assert.equal(await p.locator('.kmv-so-b').count(), 0, 'nothing added while off');
  await p.evaluate(() => window.shoutAgent(true));
  await p.hover('[data-index="1"]');
  assert.equal(await p.locator('[data-index="1"] .kmv-so-b').count(), 1);
});

test('Kick\'s newer markup (November 2026): the button first in its hover bar, looking like its buttons (their data-* attributes, the span around the icon), not a bar of its own', async t => {
  const p = await page(t, [KICK_NOW(1, 'Pixel_Fox', 'pixel-fox', 'hello there')]);
  await p.hover('[data-index="1"]');
  const bar = '[data-index="1"] [class*="group-hover/message:flex"]';
  assert.deepEqual(await p.$$eval(`${bar} button`, l => l.map(b => b.getAttribute('aria-label'))), ['Shout out Pixel_Fox', 'Reply', 'Pin', 'Delete'], 'first in its hover bar');
  assert.equal(await p.locator('.kmv-so-own').count(), 0, 'not a bar of its own (Kick\'s would cover it)');
  assert.deepEqual(await p.$eval(`${bar} .kmv-so-b`, b => [b.className, b.dataset.scope, b.dataset.variant, b.dataset.size, b.dataset.iconOnly, b.hasAttribute('data-state'), b.type,
    !!b.querySelector(':scope > span[data-part="adornment"] > svg'), b.querySelector('svg').getAttribute('width')]),
  ['kmv-so-b kmv-so-like', 'button', 'default', 'sm', 'true', false, 'button', true, '16'], 'its look: their attributes (not their state), its icon in their span, their icon\'s size');
  await p.click(`${bar} .kmv-so-b`);
  await p.waitForTimeout(100);
  assert.deepEqual(p.logs, [{ site: 'kick', login: 'pixel-fox', name: 'Pixel_Fox', named: false }], 'its address, from the line\'s data');
});

test('Kick: its own raid line ("… has raided with 5 viewers."): a pill after its words, for the raider by their name; the right-click menu too', async t => {
  const p = await page(t, [KICK(1, 'Pixel_Fox', 'pixel-fox', 'hello there'), RAIDED(2, 'Maple_Moth', 5)]);
  await p.hover('[data-index="2"]');
  assert.equal(await p.locator('[data-index="2"] .kmv-so-pill').count(), 1);
  assert.equal(await p.$eval('[data-index="2"] .kmv-so-pill', b => b.parentElement.className), 'text-surface-fg-subtle', 'after "viewers.", in the line\'s box');
  await p.click('[data-index="2"] .kmv-so-pill');
  await p.waitForTimeout(100);
  assert.deepEqual(p.logs, [{ site: 'kick', login: 'maple_moth', name: 'Maple_Moth', named: true }], 'the name, said to be a name (the app looks its address up)');
  assert.deepEqual(await p.evaluate(() => window.__kmvShout.chatters().map(x => [x.login, x.raid])), [['pixel-fox', false], ['maple_moth', true]]);
  await p.click('[data-index="2"] .text-surface-fg-subtle', { button: 'right' });
  const m = await p.evaluate(() => window.__kmvMsg.ctx());
  assert.deepEqual([m.text, m.name, m.shout.login], ['Maple_Moth has raided with 5 viewers.', '', 'maple_moth']);
  // the hover bar's name stays the name in an ordinary message
  await p.hover('[data-index="1"]');
  assert.equal(await p.getAttribute('[data-index="1"] .kmv-so-b', 'aria-label'), 'Shout out Pixel_Fox');
});

test('Twitch: the button first in a message\'s icons, who from the line\'s data (its login); a press while off sends nothing', async t => {
  const TW = (i, name, login) => ({ html: `<div class="chat-line__message" data-i="${i}"><span class="chat-line__icons"><div class="tw-wrap"><button class="tw-btn" aria-label="Reply">r</button></div></span>`
    + `<span class="chat-author__display-name">${name}</span>: <span>hey</span></div>`, data: { i, message: { id: 't' + i, timestamp: Date.now(), user: { userLogin: login, userDisplayName: name } } } });
  const p = await page(t, [TW(1, 'Lumen', 'lumen_fox'), { html: '<div class="chat-line__message" data-i="2"><span>Welcome to the chat room!</span></div>' }], 'twitch');
  await p.hover('.chat-line__message[data-i="1"]');
  assert.deepEqual(await p.$eval('.chat-line__message[data-i="1"] .chat-line__icons', e => [e.firstElementChild.className, e.firstElementChild.firstElementChild.className]), ['tw-wrap', 'tw-btn kmv-so-b kmv-so-like'], 'wrapped as Twitch wraps its own, with its look');
  await p.click('.chat-line__message[data-i="1"] .kmv-so-b');
  await p.waitForTimeout(100);
  assert.deepEqual(p.logs, [{ site: 'twitch', login: 'lumen_fox', name: 'Lumen', named: false }]);
  // the pointer gone: hidden, whatever the site does with its bar; the site's bar drawn again without it: back on the next hover
  await p.mouse.move(2, 600);
  assert.equal(await p.isVisible('.chat-line__message[data-i="1"] .kmv-so-b'), false, 'not left behind');
  await p.evaluate(() => document.querySelector('.chat-line__message[data-i="1"] .chat-line__icons [data-kmv-so]').remove());
  await p.hover('.chat-line__message[data-i="1"]');
  assert.equal(await p.isVisible('.chat-line__message[data-i="1"] .kmv-so-b'), true);
  await p.hover('.chat-line__message[data-i="2"]');
  assert.equal(await p.locator('.chat-line__message[data-i="2"] [data-kmv-so]').count(), 0, 'a notice with no one: nothing');
  // switched off with the button already there: its press does nothing
  await p.evaluate(() => { window.__kmvShout.on = false; });
  await p.hover('.chat-line__message[data-i="1"]');
  await p.click('.chat-line__message[data-i="1"] .kmv-so-b', { force: true });
  await p.waitForTimeout(100);
  assert.equal(p.logs.length, 1);
});
