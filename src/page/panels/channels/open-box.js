import { $, input } from '../../core.js';
import { addParsed } from '../../layout/placement.js';
import { loadSavedProfiles, persistSaved, saved, tabPlat } from './channels.js';
import { PLAT_NAME, chLabel, isVideo, parseInput, platOf, setSiteOn, siteOn } from '../../platforms/platforms.js';
import { flash } from '../../shared/flash.js';
import { store } from '../../shared/store.js';

/* Opening a channel from the Channels box. The same box searches your saved channels; for a name or link it
   also offers "Add <name> from Kick / Twitch / YouTube" with Open (Enter) and Open & save. A bare name goes to
   the site picked there (the tab's site at first, Kick on All); a link or @handle picks its own. Before opening,
   the site is asked whether the channel exists: only a definite "no" stops it (a site that can't be reached
   doesn't block anything), and then that site is outlined in red. A link to a site that's switched off (Settings ›
   Sites) doesn't open: the row offers to turn it on. */
let addPlat = null;      // the site picked for a bare name (null: the tab's)
// Other files change these through openBoxVars: a variable imported from another file can't be assigned to.
const openBoxVars = {
  get addPlat(){ return addPlat; }, set addPlat(v){ addPlat = v; },
};
function addTarget(){
  const raw = input.value.trim(); if (!raw) return null;
  const bare = /^[A-Za-z0-9_-]+$/.test(raw);
  const p = parseInput(raw, addPlat || tabPlat());
  if (!p) return null;
  return { raw, p, bare, plat: p.channel ? platOf(p.channel) : '', name: p.channel ? chLabel(p.channel) : (p.url || raw).replace(/^https?:\/\//, '') };
}
function renderAddRow(){
  const t = addTarget(), row = $('#spAddRow');
  $('#spErr').hidden = true;
  row.hidden = !t;
  if (!t) return;
  $('#spAddName').textContent = t.name;
  // a site that's switched off: "Add “name” from Velora, which is off", and its Turn on in place of Open
  const off = !!t.plat && !siteOn(t.plat), turn = $('#spTurnOn');
  turn.hidden = !off; $('#spOpen').hidden = off; row.classList.toggle('sp-off', off);
  if (off){
    $('#spAddWhat').hidden = false; $('#spFrom').hidden = false; $('#spPlat').hidden = true; $('#spOpenSave').hidden = true;
    $('#spFrom').textContent = ` from ${PLAT_NAME[t.plat]}, which is off`;
    turn.textContent = `Turn on ${PLAT_NAME[t.plat]}`; turn.title = `Turn ${PLAT_NAME[t.plat]} on (Settings › Sites)`;
    return;
  }
  $('#spFrom').hidden = $('#spPlat').hidden = !t.plat;
  // a name to pick a site for: "On" and every site (the name is in the box already, so the row stays one line); a link
  // or @handle: "Add “its name” from" its own site
  $('#spAddWhat').hidden = !!t.plat && t.bare;
  $('#spFrom').textContent = t.bare ? 'On' : ' from';
  $('#spPlat').querySelectorAll('button').forEach(b => {
    const on = b.dataset.p === t.plat;
    b.classList.toggle('on', on); b.classList.remove('bad');
    b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1;
    b.disabled = b.hidden = !t.bare && !on;       // a link or @handle is on its own site
  });
  const os = $('#spOpenSave'), isSaved = !!t.p.channel && saved.includes(t.p.channel);
  os.hidden = !t.p.channel || isSaved;
}
let addBusy = false;
async function openFromBox(saveToo){
  if (addBusy) return;
  const t = addTarget();
  if (!t){ if (input.value.trim()) flash('Couldn’t read that link or channel name'); return; }
  if (t.plat && !siteOn(t.plat)){ flash(`${PLAT_NAME[t.plat]} is switched off: turn it on to open its channels`); return; }
  let ch = t.p.channel;
  if (ch && window.kmv && window.kmv.channelExists && !isVideo(ch)){
    const btn = saveToo ? $('#spOpenSave') : $('#spOpen');
    addBusy = true; btn.classList.add('busy');
    const r = await window.kmv.channelExists(ch).catch(() => 'unknown');
    addBusy = false; btn.classList.remove('busy');
    if (input.value.trim() !== t.raw) return;          // typed something else meanwhile
    if (r && r.use){ ch = r.use; t.p = { ...t.p, channel: ch }; }   // the same name as another kind of channel there (Rumble's users)
    if (r === 'missing'){
      const pb = $(`#spPlat [data-p=${t.plat}]`); if (pb) pb.classList.add('bad');
      const e = $('#spErr');
      e.textContent = `There's no ${PLAT_NAME[t.plat]} channel called “${t.name}”.` + (t.bare ? ' Check the spelling, or pick another site.' : '');
      e.hidden = false;
      return;
    }
  }
  if (saveToo && ch && !saved.includes(ch)){ saved.push(ch); persistSaved(); loadSavedProfiles(); }
  input.value = ''; addPlat = null;
  store.changed('channelsBox');
  addParsed(t.p);
}

// What this part does as the page starts (app.js runs each part's init(), in the order it lists).
function init(){
  store.watch(['channelsBox', 'sites'], () => renderAddRow());
  $('#spTurnOn').onclick = () => { const t = addTarget(); if (t && t.plat) setSiteOn(t.plat, true); };
}

export { addPlat, init, openBoxVars, openFromBox };
