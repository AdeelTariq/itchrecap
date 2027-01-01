import { h, svg, iconButton, setupTooltips, sortable, toast } from './ui.js';
import { store, ui, commit, undo, canUndo, reset, onChange, fetchDetails, saveNow, cancelSave } from './store.js';
import * as st from './state.js';
import { SIZES, IMAGE_PROXY_NAME } from './config.js';
import { THEMES, applyTheme } from './themes.js';
import { importUser, parseUsername } from './itch.js';
import { sameLink } from './lookup.js';
import { onImage, getImage, retryFailed, clearUploads } from './images.js';
import { renderSlide, slidesToRender, describe, fontsReady, allFontsReady, SINGLE } from './render.js';
import { exportPng, exportZip } from './export.js';
import { buildPanel, setCover, moveSlide, addSpotlight } from './panels.js';

const app = document.getElementById('app');
const $ = (q) => app.querySelector(q);

/* ---- start screen ---- */

function sampleState() {
  const s = st.blankState();
  s.name = 'Your name';
  s.link = 'yourname.itch.io';
  s.projects = ['Moss Garden', 'Night Bus', 'Tiny Lighthouse', 'Soup Wizard', 'Paper Comet', 'Goblin Post', 'Salt & Static'].map((title, i) => ({
    ...st.blankProject(), title, published: `${s.year}-0${i + 1}-10`, platforms: ['html', 'windows'], jam: i % 3 === 0,
    tagline: ['Grow a garden on a sleeping giant.', 'The last stop keeps moving.', 'Keep the light on, one storm at a time.'][i] || '',
    tags: [['cozy', 'gardening', 'pixel-art'], ['mystery', 'narrative'], ['short', 'atmospheric']][i] || [],
  }));
  const keys = Object.keys(THEMES).filter((k) => THEMES[k].bg !== 'wall');
  applyTheme(s.style, keys[Math.floor(Math.random() * keys.length)]);
  st.buildSlides(s);
  return s;
}

function showStart(message = '') {
  ui.view = 'start';
  const input = h('input', { type: 'text', id: 'user', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: 'username or profile link', 'aria-label': 'itch.io username or profile link', value: store.s?.username || '' });
  const msg = h('p.msg', { role: 'status', 'aria-live': 'polite' }, message);
  const go = h('button', { type: 'submit' }, 'Make my slides');
  const strip = h('div.strip', { 'aria-hidden': 'true' });
  const scratch = (text) => h('button.link', { type: 'button', onclick: startBlank }, text);
  const form = h('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      const name = parseUsername(input.value);
      if (!name) { msg.textContent = 'Type an itch.io username, like “leafo”, or paste a profile link.'; input.focus(); return; }
      go.disabled = input.disabled = true;
      msg.textContent = 'Reading the profile…';
      try {
        const r = await importUser(name, (n) => { msg.textContent = `Found ${n} ${st.plural(n, 'project')}…`; });
        if (!r.projects.length) {
          msg.replaceChildren(`Nothing public found for “${name}”. Either the name is different or the profile has no public projects. `, scratch('Add projects by hand'));
        } else { openImport(name, r); return; }
      } catch {
        msg.replaceChildren('itch.io could not be reached. Check your connection and try again in a minute, or ', scratch('add projects by hand'), '.');
      }
      go.disabled = input.disabled = false;
      input.focus();
    },
  }, input, go);
  app.replaceChildren(h('div.start', {},
    h('header', {}, h('div.brand', {}, h('img', { src: 'icon.svg', alt: '' }), 'itchrecap'),
      store.s?.slides.length && st.load() ? h('button.text', { type: 'button', onclick: showEditor }, svg('arrow-left', 18), 'Back to your slides') : null),
    h('main', {}, h('h1', {}, 'Your year on itch.io, ready to post'), form, msg,
      h('p.fine', {}, 'Or ', scratch('start from scratch'), `. Everything happens in your browser, with no login and no tracking. Covers load through the image service ${IMAGE_PROXY_NAME}.`)),
    strip,
    h('footer', {}, 'Not affiliated with itch.io.')));
  if (matchMedia('(pointer: fine)').matches) input.focus();
  const sample = sampleState();
  fontsReady(sample).then(() => {
    st.activeSlides(sample).forEach((slide, i) => {
      const c = document.createElement('canvas');
      renderSlide(c, sample, slide, { index: i, px: 0.5 });
      strip.append(c);
    });
  });
}

function openImport(username, r) {
  const old = store.s, same = old?.username === username;
  const s = st.blankState();
  // Importing again keeps design choices, and for the same profile also every edit.
  if (old) { s.style = old.style; s.size = old.size; s.mode = old.mode; s.credit = old.credit; }
  s.username = username;
  s.name = same ? old.name : r.name;
  s.link = same ? old.link : `${username}.itch.io`;
  s.projects = r.projects;
  if (same) {
    const mine = new Map(old.projects.filter((p) => !p.manual).map((p) => [p.url, p]));
    // A project added by link may have reached the public lists since. Keep the user's copy.
    const added = old.projects.filter((p) => p.manual);
    s.projects = [...added, ...r.projects.filter((p) => !added.some((a) => sameLink(a.url, p.url))).map((p) => mine.get(p.url) || p)];
    Object.assign(s, { avatar: old.avatar, stats: old.stats, slides: old.slides.filter((x) => x.type !== 'spotlight') });
  }
  st.buildSlides(s);
  reset(s);
  ui.warnings = r.warnings;
  ui.hint = true;
  ui.slide = null;
  ui.openProject = null;
  ui.tab = 'slide';
  showEditor();
  saveNow();
  fetchDetails();
}

function startBlank() {
  const s = st.blankState();
  if (store.s) { s.style = store.s.style; s.size = store.s.size; }
  const name = parseUsername(document.getElementById('user')?.value || '');
  if (name) { s.username = s.name = name; s.link = `${name}.itch.io`; }
  reset(s);
  ui.warnings = [];
  ui.hint = false;
  ui.slide = null;
  ui.tab = name ? 'projects' : 'profile';
  showEditor();
  saveNow();
}

/* ---- editor ---- */

const TABS = [['slide', 'type', 'Slide text'], ['projects', 'gamepad-2', 'Projects'], ['profile', 'user', 'Profile and stats'], ['style', 'palette', 'Style']];

function showEditor() {
  ui.view = 'editor';
  app.replaceChildren(h('div.editor', {},
    h('header.top', {}),
    h('main.stage', { 'aria-label': 'Preview' },
      h('div.frame.side.prev', { 'aria-hidden': 'true', onclick: () => step(-1) }, h('canvas')),
      h('div.frame.side.next', { 'aria-hidden': 'true', onclick: () => step(1) }, h('canvas')),
      h('div.frame.current', {}, h('canvas', { role: 'img' }), h('div.spots', { 'aria-hidden': 'true' })),
      h('div.notices', {})),
    h('nav.film', { 'aria-label': 'Slides' }),
    h('aside.side-col', { 'aria-label': 'Editing' }, h('div.tabs', { role: 'tablist' }), h('div.panel', { role: 'tabpanel' }))));
  new ResizeObserver(() => place()).observe($('.stage'));
  swipe($('.stage'));
  refresh({ panel: true });
}

const currentSlide = () => {
  const s = store.s;
  if (s.mode === 'single') return SINGLE;
  return s.slides.find((x) => x.id === ui.slide) || st.activeSlides(s)[0] || s.slides[0];
};
/** Place in the strip. Slides that are off sit where they would appear. */
const indexOf = (slide) => {
  const on = slidesToRender(store.s), i = on.indexOf(slide);
  return i >= 0 ? i : Math.max(0, store.s.slides.slice(0, store.s.slides.indexOf(slide)).filter((x) => on.includes(x)).length);
};
function neighbours(slide) {
  if (store.s.mode === 'single') return [];
  const on = slidesToRender(store.s), i = on.indexOf(slide);
  return i < 0 ? [] : [on[i - 1], on[i + 1]];
}
function step(d) {
  const on = slidesToRender(store.s), to = on[Math.max(0, indexOf(currentSlide())) + d];
  if (to && store.s.mode !== 'single') select(to.id);
}
function select(id) {
  ui.slide = id;
  for (const t of app.querySelectorAll('.thumb')) t.toggleAttribute('aria-current', false), t.dataset.k === `th-${id}` && t.setAttribute('aria-current', 'true');
  refresh({ panel: ui.tab === 'slide' });
  $('.thumb[aria-current="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/* Screen updates: the preview on the next frame, thumbnails once things are quiet. */
let frame = 0, thumbTimer = 0, want = {};
function refresh(what = {}) {
  if (ui.view !== 'editor') return;
  want.panel ||= what.panel;
  if (!frame) frame = requestAnimationFrame(() => {
    frame = 0;
    const w = want;
    want = {};
    if (ui.view !== 'editor') return;
    drawTop();
    drawStage();
    if (w.panel) drawPanel();
    clearTimeout(thumbTimer);
    thumbTimer = setTimeout(drawFilm, $('.film').childElementCount ? 140 : 0);
  });
}

let fontKey = '';
function ensureFonts() {
  const s = store.s;
  const chars = [...new Set(JSON.stringify([s.projects.map((p) => [p.title, p.tagline, p.tags]), s.slides.map((x) => x.text), s.name, s.link, s.stats]))].sort().join('');
  const key = s.style.fonts + chars;
  if (key === fontKey) return;
  fontKey = key;
  fontsReady(s).then(() => refresh({}));
}

function drawTop() {
  const s = store.s, years = st.releaseYears(s);
  if (!years.includes(s.year)) years.push(s.year);
  years.sort((a, b) => b - a);
  const keep = document.activeElement?.dataset?.k;
  const set = (key, v) => commit((d) => { d[key] = v; });
  $('.top').replaceChildren(
    h('div.who', {},
      h('button.name', { type: 'button', 'data-k': 'who', 'data-tip': 'Import another profile', onclick: () => showStart() }, s.name || s.username || 'itchrecap'),
      h('select', { 'aria-label': 'Year', 'data-k': 'year', onchange: (e) => setYear(+e.target.value) }, years.map((y) => h('option', { value: y, selected: y === s.year }, String(y))))),
    h('div.spring'),
    h('div.row', { role: 'group', 'aria-label': 'Output' },
      iconButton('gallery-horizontal', 'Carousel of slides', () => set('mode', 'carousel'), { pressed: s.mode === 'carousel', k: 'm-car' }),
      iconButton('image', 'Everything in one image', () => set('mode', 'single'), { pressed: s.mode === 'single', k: 'm-one' })),
    h('div.row', { role: 'group', 'aria-label': 'Size' }, Object.entries(SIZES).map(([key, z]) => {
      const k = 20 / Math.max(z.w, z.h), label = `${z.name}, ${z.w}×${z.h}: ${z.use}`;
      return h('button.ib', { type: 'button', 'aria-pressed': String(s.size === key), 'aria-label': label, 'data-tip': label, 'data-k': `z-${key}`, onclick: () => set('size', key) },
        h('span.shape', { style: `width:${Math.round(z.w * k)}px;height:${Math.round(z.h * k)}px` }));
    })),
    h('div.row', {},
      iconButton('undo-2', 'Undo', undo, { disabled: !canUndo(), k: 'undo' }),
      h('button.save', { type: 'button', disabled: ui.busy, 'aria-label': 'Save this image as PNG', 'data-tip': 'Save this image as PNG', 'data-k': 'png', onclick: savePng }, svg('download'), h('span', {}, 'PNG')),
      s.mode === 'carousel' && h('button.save.main', { type: 'button', disabled: ui.busy, 'aria-label': 'Save all slides as a ZIP', 'data-tip': 'Save all slides as a ZIP', 'data-k': 'zip', onclick: saveZip }, svg('archive'), h('span', {}, 'All slides'))));
  if (keep) $(`.top [data-k="${keep}"]`)?.focus({ preventScroll: true });
}

function setYear(year, basis = 'published') {
  ui.slide = null;
  ui.openProject = null;
  commit((s) => { s.year = year; s.basis = basis; st.buildSlides(s); });
  fetchDetails();
}

/** Size and position the preview to fill the stage. */
function place() {
  const stage = $('.stage');
  if (!stage) return;
  const { w: W, h: H } = SIZES[store.s.size], sw = stage.clientWidth, sh = stage.clientHeight;
  const pad = sh < 420 ? 10 : 24, many = store.s.mode === 'carousel';
  const k = Math.min((sh - pad * 2) / H, (sw - pad * 2) * (many && sw > 700 ? 0.86 : 1) / W);
  const w = Math.round(W * k), ht = Math.round(H * k), x = Math.round((sw - w) / 2), y = Math.round((sh - ht) / 2);
  const at = (sel, left) => { $(sel).style.cssText = `width:${w}px;height:${ht}px;left:${left}px;top:${y}px`; };
  at('.current', x);
  at('.prev', x - w - 10);
  at('.next', x + w + 10);
  return k;
}

function drawStage() {
  const s = store.s, slide = currentSlide(), index = indexOf(slide);
  ensureFonts();
  const k = place(), canvas = $('.current canvas');
  const nodes = renderSlide(canvas, s, slide, { index });
  const off = s.mode === 'carousel' && !st.isOn(s, slide);
  $('.current').classList.toggle('off', off);
  const name = slide.type === 'single' ? 'All-in-one image' : st.SLIDE_TYPES[slide.type];
  canvas.setAttribute('aria-label', `${name}${off ? ', turned off' : ''}. ${describe(nodes)}`);
  const [prev, next] = neighbours(slide);
  for (const [sel, x] of [['.prev', prev], ['.next', next]]) {
    $(sel).hidden = !x;
    if (x) renderSlide($(`${sel} canvas`), s, x, { index: indexOf(x), px: 0.45 });
  }
  $('.spots').replaceChildren(...nodes.filter((n) => n.project || n.field).map((n) => spot(n, k, slide)));
  drawNotices();
}

/** An invisible target over text or a cover. The panel offers the same by keyboard. */
function spot(n, k, slide) {
  const r = n.rect, cover = n.kind === 'cover', p = cover && store.s.projects.find((x) => x.id === n.project);
  const empty = cover && ['none', 'error'].includes(getImage(p.cover).status);
  const e = h(`div.spot${empty && r.w * k > 110 ? '.empty' : ''}`, {
    style: `left:${r.x * k}px;top:${r.y * k}px;width:${r.w * k}px;height:${r.h * k}px`,
    onclick: () => {
      if (empty) { setCover(n.project); return; }
      if (n.field && slide.type !== 'single') { openTab('slide', `text-${slide.id}-${n.field}`); return; }
      if (slide.type === 'spotlight') { openTab('slide', `p-${n.project}-${cover ? 'up' : 'title'}`); return; }
      if (n.project) { ui.openProject = n.project; openTab('projects', `open-${n.project}`); }
    },
  });
  if (cover) {
    e.addEventListener('dragover', (ev) => { ev.preventDefault(); e.classList.add('drop'); });
    e.addEventListener('dragleave', () => e.classList.remove('drop'));
    e.addEventListener('drop', (ev) => { ev.preventDefault(); e.classList.remove('drop'); if (ev.dataTransfer.files[0]) setCover(n.project, ev.dataTransfer.files[0]); });
  }
  return e;
}
function openTab(tab, focus) {
  ui.tab = tab;
  drawPanel();
  const t = focus && $(`.panel [data-k="${focus}"]`);
  t?.focus();
  t?.scrollIntoView({ block: 'center' });
}

function drawNotices() {
  const s = store.s, out = [];
  const link = (text, onclick) => h('button.link', { type: 'button', onclick }, text);
  const close = (fn) => iconButton('x', 'Dismiss', fn, { cls: 'small' });
  for (const w of ui.warnings) out.push(h('div.notice', {}, h('span', {}, w), close(() => { ui.warnings = ui.warnings.filter((x) => x !== w); refresh({}); })));
  if (ui.hint) out.push(h('div.notice', {}, h('span', {}, 'Missing a game? itch.io leaves new and unlisted ones out of its public lists.'), link('Add it by link', () => { ui.hint = false; drawNotices(); openTab('projects', 'p-link'); }), close(() => { ui.hint = false; refresh({}); })));
  if (s.projects.length && !st.allInYear(s).length) {
    const updated = s.basis === 'published' ? st.updatedIn(s, s.year) : 0, last = st.releaseYears(s).find((y) => y < s.year) || st.releaseYears(s)[0];
    out.push(h('div.notice', {}, h('span', {}, `No releases in ${s.year}.`),
      updated > 0 && link(`Use ${updated} ${st.plural(updated, 'project')} updated in ${s.year}`, () => setYear(s.year, 'updated')),
      last && link(`Show ${last}`, () => setYear(last))));
  }
  const failed = st.included(s).filter((p) => p.cover && getImage(p.cover).status === 'error').length;
  if (failed) out.push(h('div.notice', {}, h('span', {}, `${failed} ${st.plural(failed, 'cover')} did not load. You can upload ${failed === 1 ? 'it' : 'them'} yourself.`), link('Try again', () => { retryFailed(); refresh({ panel: true }); })));
  if (ui.saveFailed) out.push(h('div.notice', {}, h('span', {}, 'This browser is not letting the app save your work. Export before you close the page.')));
  $('.notices').replaceChildren(...out);
}

let allFonts = null;
function drawPanel() {
  if (ui.tab === 'style' && !allFonts) allFonts = allFontsReady().then(() => { if (ui.view === 'editor' && ui.tab === 'style') drawPanel(); });
  const panel = $('.panel'), active = document.activeElement;
  const keep = panel.contains(active) || $('.tabs').contains(active) ? active.dataset.k : null, scroll = panel.scrollTop, was = panel.dataset.tab;
  const choose = (key) => { ui.tab = key; drawPanel(); };
  $('.tabs').replaceChildren(...TABS.map(([key, icon, label]) => h('button.ib', {
    type: 'button', role: 'tab', id: `tab-${key}`, 'aria-selected': String(ui.tab === key), 'aria-controls': 'panel', 'aria-label': label, 'data-tip': label, 'data-k': `tab-${key}`, tabindex: ui.tab === key ? 0 : -1,
    onclick: () => choose(key),
    onkeydown: (e) => {
      const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!d) return;
      e.preventDefault();
      e.stopPropagation();
      const next = TABS[(TABS.findIndex(([x]) => x === key) + d + TABS.length) % TABS.length][0];
      choose(next);
      $(`#tab-${next}`).focus();
    },
  }, svg(icon))));
  panel.id = 'panel';
  panel.setAttribute('aria-labelledby', `tab-${ui.tab}`);
  panel.replaceChildren(...buildPanel(currentSlide(), { clear: clearAll }).filter(Boolean));
  const view = `${ui.tab}${ui.tab === 'slide' ? currentSlide()?.id : ''}`;
  panel.dataset.tab = view;
  panel.scrollTop = was === view ? scroll : 0;
  if (ui.focus) {
    // A control that was just created, such as the title of a new project.
    const t = panel.querySelector(`[data-k="${ui.focus}"]`);
    ui.focus = null;
    t?.focus();
    t?.select?.();
  } else if (keep) app.querySelector(`.side-col [data-k="${CSS.escape(keep)}"]`)?.focus({ preventScroll: true });
}

function drawFilm() {
  const film = $('.film'), s = store.s;
  if (!film) return;
  film.hidden = s.mode === 'single';
  if (film.hidden) return;
  const cur = currentSlide(), keep = film.contains(document.activeElement) ? document.activeElement.dataset.k : null, scroll = film.scrollLeft;
  const row = h('div.slides', {}, s.slides.map((x, i) => {
    const c = document.createElement('canvas'), on = st.isOn(s, x);
    renderSlide(c, s, x, { index: indexOf(x), px: 168 / SIZES[s.size].h });
    const p = x.type === 'spotlight' && s.projects.find((y) => y.id === x.project);
    const label = `${i + 1}. ${st.SLIDE_TYPES[x.type]}${p ? `: ${p.title}` : ''}${on ? '' : ' (off)'}`;
    return h(`button.thumb${on ? '' : '.off'}`, { type: 'button', 'aria-label': label, 'data-tip': label, 'aria-current': x === cur ? 'true' : null, 'data-k': `th-${x.id}`, onclick: () => { ui.tab = ui.tab === 'style' ? 'style' : 'slide'; select(x.id); } }, c, !on && svg('eye-off', 20));
  }));
  sortable(row, { item: '.thumb', horizontal: true, onMove: moveSlide });
  film.replaceChildren(row, iconButton('plus', 'Add a spotlight slide', () => addSpotlight(), { k: 'add-spot' }));
  film.scrollLeft = scroll;
  if (keep) film.querySelector(`[data-k="${keep}"]`)?.focus({ preventScroll: true });
}

function swipe(el) {
  let x = null;
  el.addEventListener('pointerdown', (e) => { x = e.pointerType === 'mouse' ? null : e.clientX; });
  el.addEventListener('pointerup', (e) => { if (x !== null && Math.abs(e.clientX - x) > 40) step(e.clientX < x ? 1 : -1); x = null; });
  el.addEventListener('pointercancel', () => { x = null; });
}

/* ---- saving images ---- */

async function busy(fn) {
  if (ui.busy) return;
  ui.busy = true;
  drawTop();
  try { await fn(); } catch (e) { toast(`Export failed. ${e.message}`); }
  ui.busy = false;
  if (ui.view === 'editor') drawTop();
}
const aside = (n) => (n ? ` ${n} ${st.plural(n, 'cover')} could not load, so a drawn stand-in was used.` : '');
const savePng = () => busy(async () => {
  toast('Preparing the image…');
  const r = await exportPng(store.s, currentSlide());
  toast(`Image saved.${aside(r.placeholders)}`);
});
const saveZip = () => busy(async () => {
  toast('Waiting for covers…');
  const r = await exportZip(store.s, (i, n) => toast(`Drawing slide ${i} of ${n}…`));
  toast(`${r.count} slides saved.${aside(r.placeholders)}`);
});

async function clearAll() {
  cancelSave();
  st.forget();
  await clearUploads();
  reset(null);
  showStart('Saved work deleted.');
}

/* ---- start up ---- */

setupTooltips();
onChange(refresh);
let imageTimer = 0;
onImage(() => {
  if (ui.view !== 'editor') return;
  // Covers arrive in bursts, so redraw once per burst.
  clearTimeout(imageTimer);
  imageTimer = setTimeout(() => refresh({ panel: !document.activeElement?.matches('.panel input, .panel textarea, .panel select') }), 90);
});
addEventListener('pagehide', () => saveNow());
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => e.preventDefault());
addEventListener('keydown', (e) => {
  if (ui.view !== 'editor') return;
  const typing = e.target.matches?.('input:not([type="range"]):not([type="checkbox"]), textarea, select');
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); undo(); return; }
  if (typing || e.target.matches?.('input') || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === 'ArrowLeft') step(-1);
  if (e.key === 'ArrowRight') step(1);
});

const saved = st.load();
if (saved) { reset(saved); showEditor(); fetchDetails(); } else showStart();
