import { element } from './element.js';
import { icon } from './icons.js';

/* A bar's buttons as a list to put in order, each with a choice of where it goes (on the bar, in its ⋯ menu, ...):
   Settings › Windows › Title bar buttons (panels/settings/windows-pane.js) and Settings › Kick › Activity island › Bar
   icons (sites/kick/options.js). A row: a grip to drag it, its icon, its name with a line about it, and its choices. A
   pinned row (never in ⋯, next to it) sits at the end, with the other pinned ones, and is dragged only among them (when
   there's more than one); its line is pinnedSub, when given. Drawing the list again glides the rows, and the preview's buttons, to their new places, and the one you moved lifts off the
   list on its way there, then glows where it lands (a row's place before and after the change: FLIP).
   orderList(list, { keys(), row(k) → { name, sub, icon }, choices: [[value, label, tip]], choiceOf(k), pinned(k),
     pinnedSub, label(name), cmd(k, value), choose(k, value), move(k, to, after), preview, drawPreview(preview) })
   → { render() }. choose and move save; the caller draws again (render) once that's saved.
   Or a row of its own: build(k) → its element (Settings › Sites, panels/settings/sites-pane.js), which gets the grip
   in front and is dragged the same; gripTip says what dragging does. With step(k, -1 | 1), Alt+↑ / Alt+↓ in a row
   moves it a place (the focus stays in it). */
const EASE = 'cubic-bezier(.2,.8,.2,1)';
const placesOf = box => new Map([...box.querySelectorAll('[data-k]')].map(e => [e.dataset.k, e.getBoundingClientRect()]));

function orderList(list, opts){
  let dragK = null, movedK = null;
  function glide(box, before, axis){
    box.querySelectorAll('[data-k]').forEach(e => {
      const was = before.get(e.dataset.k), now = e.getBoundingClientRect(); if (!was) return;
      const d = axis === 'y' ? was.top - now.top : was.left - now.left, mine = e.dataset.k === movedK;
      const at = f => axis === 'y' ? `translateY(${d * f}px)` : `translateX(${d * f}px)`;
      if (mine && axis === 'y'){
        e.classList.add('wb-lift');
        const lifted = '0 14px 30px rgba(0,0,0,.55)';
        e.animate([{ transform: at(1) }, { transform: `${at(.82)} scale(1.035)`, boxShadow: lifted, offset: .22 }, { transform: 'scale(1.035)', boxShadow: lifted, offset: .8 }, { transform: 'none' }],
          { duration: d ? 760 : 420, easing: EASE }).finished.then(() => { e.classList.remove('wb-lift'); if (e.classList.contains('pinned')) e.classList.add('wb-glow'); }, () => {});
      } else if (mine) e.animate([{ transform: at(1) }, { transform: `${at(.4)} scale(1.25)`, offset: .5 }, { transform: 'none' }], { duration: 620, easing: EASE });
      else if (d) e.animate([{ transform: at(1) }, { transform: 'none' }], { duration: 420, easing: EASE });
    });
  }
  const isPinned = k => !!(opts.pinned && opts.pinned(k));
  const row = (k, _, keys) => {
    const pinned = isPinned(k), drag = !pinned || keys.filter(isPinned).length > 1;   // (a pinned one: among the pinned ones)
    const grip = element('span', { class: 'wb-grip', html: drag ? icon.grip : '', title: drag ? opts.gripTip || 'Drag to change the order on the bar' : '' });
    let r;
    if (opts.build){
      r = opts.build(k);
      r.prepend(grip);
      r.setAttribute('role', 'listitem'); r.draggable = drag; r.dataset.k = k;
    } else {
      const { name, sub, icon: ico } = opts.row(k), c = opts.choiceOf(k), line = pinned && opts.pinnedSub ? opts.pinnedSub : sub;
      const seg = element('div', { class: 'seg wb-seg', role: 'radiogroup', 'aria-label': opts.label(name) },
        ...opts.choices.map(([v, label, tip]) => element('button', { type: 'button', class: v === c ? 'on' : '', role: 'radio', 'aria-checked': String(v === c), title: tip,
          dataset: { cmd: opts.cmd(k, v) }, onclick: () => { movedK = k; opts.choose(k, v); } }, label)));
      r = element('div', { class: 'wb-row' + (pinned ? ' pinned' : ''), role: 'listitem', draggable: drag ? 'true' : 'false', dataset: { k, st: name, stSub: line } },
        grip, element('span', { class: 'wb-ico', html: ico || '' }),
        element('span', 'wb-name', element('b', null, name), element('small', null, line)), seg);
    }
    if (opts.step) r.addEventListener('keydown', e => {
      if (!e.altKey || e.ctrlKey || e.metaKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
      e.preventDefault(); movedK = k; opts.step(k, e.key === 'ArrowUp' ? -1 : 1);
    });
    r.addEventListener('dragstart', e => { dragK = k; r.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; });
    r.addEventListener('dragend', () => { dragK = null; r.classList.remove('dragging'); list.querySelectorAll('.drop-before, .drop-after').forEach(x => x.classList.remove('drop-before', 'drop-after')); });
    r.addEventListener('dragover', e => {
      if (!dragK || dragK === k || isPinned(dragK) !== pinned) return;
      e.preventDefault();
      const after = e.offsetY > r.offsetHeight / 2;
      r.classList.toggle('drop-after', after); r.classList.toggle('drop-before', !after);
    });
    r.addEventListener('dragleave', () => r.classList.remove('drop-before', 'drop-after'));
    r.addEventListener('drop', e => {
      e.preventDefault(); if (!dragK || dragK === k || isPinned(dragK) !== pinned) return;
      movedK = dragK; opts.move(dragK, k, r.classList.contains('drop-after'));
    });
    return r;
  };
  function render(){
    const anim = !!list.offsetParent && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    const rows = anim && placesOf(list), btns = anim && opts.preview && placesOf(opts.preview);
    // the focus in a row: kept on the same control of its row, drawn again
    const f = document.activeElement, fRow = f && list.contains(f) && f.closest('[data-k]');
    const fAt = fRow ? [...fRow.querySelectorAll('*')].indexOf(f) : -1;
    list.replaceChildren(...opts.keys().map(row));
    if (fRow){ const r = list.querySelector(`[data-k="${CSS.escape(fRow.dataset.k)}"]`); const el = r && (fAt < 0 ? r : r.querySelectorAll('*')[fAt]); if (el && el.focus) el.focus(); }
    if (opts.preview) opts.drawPreview(opts.preview);
    if (anim){ glide(list, rows, 'y'); if (opts.preview) glide(opts.preview, btns, 'x'); }
    movedK = null;
  }
  return { render };
}

export { orderList };
