// The four editing panels: slide, projects, profile, style.

import { h, svg, iconButton, field, sortable, pickImage, toast } from './ui.js';
import { store, ui, commit, notify } from './store.js';
import { KINDS, PLATFORMS, IMAGE_PROXY_NAME, STEAM_READER_NAME, SIZES } from './config.js';
import { lookUp, sameLink } from './lookup.js';
import {
  SLIDE_TYPES, fieldsFor, isOn, included, allInYear, blankProject, blankJam, hasJam, uid, plural, noun,
} from './state.js';
import { THEMES, FONTS, BACKGROUNDS, CONTROLS, applyTheme, shuffleStyle, stack } from './themes.js';
import { getImage, addUpload, isUpload } from './images.js';
import { extractPalette } from './color.js';
import { paintProjectCover } from './scene.js';
import { paintBackground } from './backgrounds.js';
import { renderSlide } from './render.js';

const PROXY_TIP = `Covers load through ${IMAGE_PROXY_NAME}, because itch.io does not let other sites export them. Like any website, it sees your IP address. Pictures you upload stay on this device.`;

export async function upload(apply, file) {
  file ||= await pickImage();
  if (!file) return;
  try {
    const { ref, saved } = await addUpload(file);
    commit((s) => apply(s, ref));
    if (!saved) toast('This browser blocks storage, so the picture will be gone after a reload.');
  } catch (e) { toast(e.message); }
}
export const setCover = (id, file) => upload((s, ref) => { s.projects.find((p) => p.id === id).cover = ref; }, file);

const text = (value, oninput, { multi, k, ...rest } = {}) => {
  const e = h(multi ? 'textarea' : 'input', { value, 'data-k': k, dir: 'auto', rows: multi ? 2 : null, type: multi ? null : 'text', ...rest });
  e.addEventListener('input', () => oninput(e.value));
  return e;
};
const head = (title, ...actions) => h('div.panel-head', {}, h('h2', {}, title), h('div.row', {}, actions));
const info = (tip) => h('button.ib.small', { type: 'button', 'aria-label': tip, 'data-tip': tip }, svg('info', 16));

export function projectThumb(p, w = 50, hh = 40) {
  const c = h('canvas', { width: w * 2, height: hh * 2, style: `width:${w}px;height:${hh}px`, 'aria-hidden': 'true' });
  const x = c.getContext('2d');
  x.imageSmoothingQuality = 'high';
  paintProjectCover(x, store.s, p, 0, 0, w * 2, hh * 2);
  return c;
}

/* ---- slide ---- */

/** Editing one field of a slide, with a way back to the automatic wording. */
function slideField(s, slide, f) {
  const edited = slide.text[f.key] !== undefined;
  const input = text(slide.text[f.key] ?? f.value, (v) => {
    commit((d) => { d.slides.find((x) => x.id === slide.id).text[f.key] = v; }, { panel: false, key: `t${slide.id}${f.key}` });
    back.hidden = false;
  }, { multi: f.multi, k: `text-${slide.id}-${f.key}` });
  const back = iconButton('rotate-ccw', `Reset ${f.label.toLowerCase()}`, () => commit((d) => { delete d.slides.find((x) => x.id === slide.id).text[f.key]; }), { cls: 'small' });
  back.hidden = !edited;
  return field(f.label, input, back);
}

export function moveSlide(from, to) {
  if (to < 0 || to >= store.s.slides.length) return;
  commit((s) => s.slides.splice(to, 0, s.slides.splice(from, 1)[0]));
}
export function addSpotlight(projectId) {
  const s = store.s, used = new Set(s.slides.map((x) => x.project));
  const p = projectId ? { id: projectId } : included(s).find((x) => !used.has(x.id)) || included(s)[0];
  if (!p) { toast('Add a project first.'); ui.tab = 'projects'; notify(); return; }
  const slide = { id: uid(), type: 'spotlight', project: p.id, on: null, text: {}, bg: null };
  ui.slide = slide.id;
  ui.tab = 'slide';
  commit((d) => {
    const last = d.slides.map((x) => x.type).lastIndexOf('spotlight');
    d.slides.splice(last < 0 ? Math.min(2, d.slides.length) : last + 1, 0, slide);
  });
}

function slidePanel(s, slide) {
  if (s.mode === 'single') {
    const pick = (type, keys) => { const x = s.slides.find((y) => y.type === type); return x ? fieldsFor(s, x).filter((f) => keys.includes(f.key)).map((f) => slideField(s, x, f)) : []; };
    return [head('All-in-one image'), h('div.group', {}, pick('cover', ['year', 'title']), pick('closing', ['body'])),
      h('p.note', {}, 'Numbers, covers and your address come from the Projects and Profile tabs.')];
  }
  if (!slide) return [head('Slide')];
  const i = s.slides.indexOf(slide), on = isOn(s, slide), spot = slide.type === 'spotlight';
  const out = [head(SLIDE_TYPES[slide.type],
    iconButton('arrow-left', 'Move slide earlier', () => moveSlide(i, i - 1), { disabled: i === 0, k: 'sl-left' }),
    iconButton('arrow-right', 'Move slide later', () => moveSlide(i, i + 1), { disabled: i === s.slides.length - 1, k: 'sl-right' }),
    iconButton(on ? 'eye' : 'eye-off', on ? 'Turn slide off' : 'Turn slide on', () => commit((d) => { d.slides[i].on = !on; }), { k: 'sl-eye' }),
    spot && iconButton('trash-2', 'Delete slide', () => { ui.slide = s.slides[i - 1]?.id || s.slides[i + 1]?.id; commit((d) => d.slides.splice(i, 1)); }, { k: 'sl-del' }),
  )];
  if (!on) out.push(h('p.note', {}, slide.on === false ? 'This slide is off and will not be exported.' : 'This slide is off because it has nothing to show yet.'));

  if (spot) {
    const list = included(s), p = list.find((x) => x.id === slide.project);
    const sel = h('select', { 'data-k': 'sl-project', onchange: (e) => commit((d) => { d.slides[i].project = e.target.value; }) },
      !p && h('option', { value: '' }, 'Choose a project'),
      list.map((x) => h('option', { value: x.id, selected: x.id === slide.project }, x.title || 'Untitled')));
    out.push(h('div.group', {}, field('Project', sel)));
    if (p) {
      const im = getImage(p.cover);
      out.push(projectForm(s, p, ['cover', 'title', 'tagline', 'tags', 'jams']));
      if (im.status === 'ok' && im.w < 600) out.splice(-1, 0, h('p.note', {}, `itch.io shares covers at ${im.w}×${im.h}. Upload the original for a sharper slide.`));
    }
  } else {
    const f = fieldsFor(s, slide);
    if (f.length) out.push(h('div.group', {}, f.map((x) => slideField(s, slide, x))));
    if (slide.type === 'numbers') out.push(h('p.note', {}, 'Add views, downloads, ratings or followers in ', h('button.link', { type: 'button', onclick: () => { ui.tab = 'profile'; notify(); } }, 'Profile'), '. Empty ones are left out.'));
    if (slide.type === 'jams' && !included(s).some(hasJam)) out.push(h('p.note', {}, 'Mark jam games in ', h('button.link', { type: 'button', onclick: () => { ui.tab = 'projects'; notify(); } }, 'Projects'), ' to fill this slide.'));
  }

  const choose = (bg) => commit((d) => { d.slides[i].bg = bg; });
  out.push(h('div.group', {}, h('h3', {}, 'Background of this slide'), h('div.swatches', { role: 'group', 'aria-label': 'Background of this slide' },
    h('button.swatch.auto', { type: 'button', 'aria-pressed': String(!slide.bg), 'aria-label': 'Same as the other slides', 'data-tip': 'Same as the other slides', 'data-k': 'sbg-', onclick: () => choose(null) }, svg('link')),
    Object.entries(BACKGROUNDS).map(([key, b]) => bgSwatch(s, key, b.name, slide.bg === key, () => choose(key), 'sbg-')))));
  return out;
}

/* ---- projects ---- */

const edit = (id, fn, o) => commit((s) => fn(s.projects.find((p) => p.id === id), s), { panel: false, key: o?.key, ...o });

function jamRows(p) {
  return p.jams.map((j, i) => {
    const t = (key, label, ph) => text(j[key], (v) => edit(p.id, (x) => { x.jams[i][key] = v; }, { key: `j${p.id}${i}${key}` }), { 'aria-label': label, placeholder: ph, k: `jam-${p.id}-${i}-${key}` });
    return h('div.jam', {},
      h('div.row', {}, t('name', 'Jam name', 'Jam name'), iconButton('x', 'Remove jam', () => edit(p.id, (x) => { x.jams.splice(i, 1); }, { panel: true }), { cls: 'small' })),
      h('div.row', {}, t('rank', 'Rank', 'Rank, like 53'), t('category', 'Category', 'In, like Creativity')),
      t('url', 'Jam link', 'Link to the jam'));
  });
}

function projectForm(s, p, parts) {
  const has = (x) => parts.includes(x);
  const t = (key, label, multi) => field(label, text(p[key], (v) => edit(p.id, (x) => { x[key] = v; }, { key: p.id + key }), { multi, k: `p-${p.id}-${key}` }));
  const original = s.projects.find((x) => x.id === p.id)?.feedCover;
  return h('div.group.form', {},
    p.partial && !(p.tagline && p.platforms.length) && h('p.note', {}, `itch.io does not share the tagline, platforms or release date of a linked project, so fill those in. It counts towards ${p.published.slice(0, 4)}.`),
    has('cover') && h('div.row.cover-row', {}, projectThumb(p, 100, 80),
      h('div.row', {},
        iconButton('upload', isUpload(p.cover) ? 'Replace cover' : 'Upload a cover', () => setCover(p.id), { k: `p-${p.id}-up` }),
        isUpload(p.cover) && iconButton('rotate-ccw', original ? 'Back to the itch.io cover' : 'Remove cover', () => edit(p.id, (x) => { x.cover = x.feedCover || null; }, { panel: true })),
        info(PROXY_TIP))),
    has('title') && t('title', 'Title'),
    has('tagline') && t('tagline', 'Tagline', true),
    has('tags') && field('Tags, separated by commas', text(p.tags.join(', '), (v) => edit(p.id, (x) => { x.tags = v.split(',').map((y) => y.trim()).filter(Boolean); x.tagsEdited = true; }, { key: p.id + 'tags' }), { k: `p-${p.id}-tags` })),
    has('date') && h('div.row', {},
      field('Release date', h('input', {
        type: 'date', value: p.published, 'data-k': `p-${p.id}-date`,
        onchange: (e) => {
          if (!e.target.value) return;
          const was = included(s).includes(p);
          edit(p.id, (x) => { x.published = e.target.value; }, { panel: true });
          if (was && !included(store.s).some((x) => x.id === p.id)) toast(`Moved to ${p.published.slice(0, 4)}. Choose that year at the top to see it.`);
        },
      })),
      field('Type', h('select', { 'data-k': `p-${p.id}-kind`, onchange: (e) => edit(p.id, (x) => { x.kind = e.target.value; }) },
        Object.entries(KINDS).map(([k, v]) => h('option', { value: k, selected: k === p.kind }, v.one[0].toUpperCase() + v.one.slice(1)))))),
    has('platforms') && h('fieldset', {}, h('legend', {}, 'Platforms'), h('div.checks', {}, Object.entries(PLATFORMS).map(([k, v]) => h('label.check', {},
      h('input', { type: 'checkbox', checked: p.platforms.includes(k), onchange: (e) => edit(p.id, (x) => { x.platforms = e.target.checked ? [...x.platforms, k] : x.platforms.filter((y) => y !== k); }) }), v)))),
    has('jams') && h('fieldset', {}, h('legend', {}, 'Game jams'),
      h('label.check', {}, h('input', { type: 'checkbox', checked: hasJam(p), 'data-k': `p-${p.id}-jam`, onchange: (e) => edit(p.id, (x) => { x.jam = e.target.checked; if (!x.jam) x.jams = []; }, { panel: true }) }), 'Made for a jam'),
      hasJam(p) && jamRows(p),
      hasJam(p) && h('button.text', { type: 'button', 'data-k': `p-${p.id}-addjam`, onclick: () => edit(p.id, (x) => { x.jam = true; x.jams.push(blankJam()); }, { panel: true }) }, svg('plus', 16), p.jams.length ? 'Another jam' : 'Name the jam')),
    has('spot') && h('div.row', {},
      h('button.text', { type: 'button', onclick: () => addSpotlight(p.id) }, svg('sparkles', 16), 'Make a spotlight slide'),
      p.manual && iconButton('trash-2', 'Delete project', () => commit((d) => { d.projects = d.projects.filter((x) => x.id !== p.id); d.slides = d.slides.filter((x) => x.project !== p.id); }))));
}

const LINK_TIP = `itch.io links are read from itch.io itself. Steam does not let other sites read its store, so Steam links are looked up through ${STEAM_READER_NAME}, which sees the store address and your IP address.`;

/** Add a project from its itch.io or Steam page. */
async function addFromLink() {
  const { link } = ui;
  if (link.busy) return;
  const done = (error = '', focus = 'p-link') => { Object.assign(link, { busy: false, error }); ui.focus = focus; notify(); };
  const show = (p) => {
    link.text = '';
    ui.hint = false;
    if (allInYear(store.s).some((x) => x.id === p.id)) { ui.openProject = p.id; return done('', `open-${p.id}`); }
    return done();
  };
  const have = store.s.projects.find((p) => sameLink(p.url, link.text));
  if (have) {
    toast(`${have.title} is already here${allInYear(store.s).includes(have) ? '' : `, under ${have.published.slice(0, 4)}`}.`);
    show(have);
    return;
  }
  Object.assign(link, { busy: true, error: '' });
  notify();
  const doc = store.s.username;
  try {
    const { project: p } = await lookUp(link.text, store.s.year);
    // The user may have opened another profile while this was loading.
    if (!store.s || ui.view !== 'editor' || store.s.username !== doc) { Object.assign(link, { busy: false, text: '' }); return; }
    commit((s) => {
      const at = s.projects.findIndex((x) => x.published < p.published);
      s.projects.splice(at < 0 ? s.projects.length : at, 0, p);
    });
    const year = p.published.slice(0, 4);
    toast(year !== String(store.s.year) ? `${p.title} added under ${year}, when it came out. Choose that year at the top to see it.`
      : `${p.title} added.`);
    show(p);
  } catch (e) { done(e.message); }
}

function linkForm() {
  const { link } = ui;
  const input = h('input', { type: 'text', inputmode: 'url', autocomplete: 'off', spellcheck: 'false', placeholder: 'itch.io or Steam link', 'aria-label': 'Add a project by its itch.io or Steam link', 'aria-describedby': 'link-note', value: link.text, disabled: link.busy, 'data-k': 'p-link', oninput: (e) => { link.text = e.target.value; } });
  return h('form.link-form', { onsubmit: (e) => { e.preventDefault(); addFromLink(); } },
    h('div.row', {}, input, h('button.add', { type: 'submit', disabled: link.busy }, link.busy ? 'Fetching…' : 'Add'), info(LINK_TIP)),
    h('p.note', { id: 'link-note', role: 'status' }, link.error || 'Missing a game? itch.io leaves new and unlisted ones out of its public lists, so add those by link.'));
}

function projectsPanel(s) {
  const list = allInYear(s), shown = included(s).length;
  const move = (from, to) => {
    if (to < 0 || to >= list.length) return;
    commit((d) => {
      // Reorder within the year and leave projects from other years where they are.
      const slots = d.projects.map((p, i) => [p, i]).filter(([p]) => list.some((x) => x.id === p.id)).map(([, i]) => i);
      const order = slots.map((i) => d.projects[i]);
      order.splice(to, 0, order.splice(from, 1)[0]);
      slots.forEach((slot, i) => { d.projects[slot] = order[i]; });
    });
  };
  const add = () => {
    const p = { ...blankProject(), published: `${s.year}-01-01`, updated: `${s.year}-01-01`, title: 'New project' };
    ui.openProject = p.id;
    ui.focus = `p-${p.id}-title`;
    commit((d) => d.projects.unshift(p));
  };
  const ul = h('ul.projects', {}, list.map((p, i) => {
    const open = ui.openProject === p.id;
    return h(`li.project${p.hidden ? '.off' : ''}${open ? '.open' : ''}`, { 'data-id': p.id },
      h('div.project-row', {},
        h('button.ib.small.grip', {
          type: 'button', 'aria-label': `Reorder ${p.title}. Use the arrow keys.`, 'data-tip': 'Drag, or use the arrow keys', 'data-k': `grip-${p.id}`,
          onkeydown: (e) => { const d = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); move(i, i + d); } },
        }, svg('grip-vertical', 16)),
        h('button.project-main', {
          type: 'button', 'aria-expanded': String(open), 'data-k': `open-${p.id}`,
          onclick: () => { ui.openProject = open ? null : p.id; notify(); },
        }, projectThumb(p), h('span.project-title', { dir: 'auto' }, p.title || 'Untitled')),
        iconButton('jam', hasJam(p) ? 'Jam game. Press to unmark.' : 'Mark as a jam game', () => edit(p.id, (x) => { x.jam = !hasJam(x); if (!x.jam) x.jams = []; }, { panel: true }), { pressed: hasJam(p), cls: 'small', k: `jam-${p.id}` }),
        iconButton(p.hidden ? 'eye-off' : 'eye', p.hidden ? 'Include this project' : 'Leave this project out', () => edit(p.id, (x) => { x.hidden = !x.hidden; }, { panel: true }), { cls: 'small', k: `eye-${p.id}` })),
      open && projectForm(s, p, ['cover', 'title', 'tagline', 'tags', 'date', 'platforms', 'jams', 'spot']));
  }));
  sortable(ul, { item: 'li', handle: '.grip', onMove: move });
  return [
    head('Projects', iconButton('plus', 'Add a project by hand', add, { k: 'p-add' })),
    linkForm(),
    list.length
      ? h('p.note', {}, `${shown} ${noun(included(s), s.basis)} in ${s.year}${shown < list.length ? `, ${list.length - shown} left out` : ''}.`)
      : h('p.note', {}, `Nothing in ${s.year} yet. Add a project, or change the year at the top.`),
    ul,
  ];
}

/* ---- profile ---- */

function profilePanel(s, actions) {
  const t = (key, label, o) => field(label, text(s[key], (v) => commit((d) => { d[key] = v; }, { panel: false, key }), { k: key, ...o }));
  const stat = (key, label) => field(label, text(s.stats[key], (v) => commit((d) => { d.stats[key] = v; }, { panel: false, key }), { k: `stat-${key}`, inputmode: 'text', placeholder: '—' }));
  const av = getImage(s.avatar);
  const pic = av.status === 'ok' ? h('img.avatar', { src: av.img.src, alt: 'Your avatar' }) : h('span.avatar', {}, svg('user', 28));
  return [
    head('Profile'),
    h('div.group', {},
      h('div.row.cover-row', {}, pic, h('div.row', {},
        iconButton('upload', s.avatar ? 'Replace avatar' : 'Upload an avatar', () => upload((d, ref) => { d.avatar = ref; }), { k: 'av-up' }),
        s.avatar && iconButton('trash-2', 'Remove avatar', () => commit((d) => { d.avatar = null; }), { k: 'av-del' }))),
      t('name', 'Name'), t('link', 'Address on the slides, also used for the QR code', { spellcheck: 'false' })),
    h('div.group', {}, h('h3', {}, 'Stats'),
      h('p.note', {}, 'itch.io keeps these private, so copy them from your dashboard. Anything left empty stays off the slides.'),
      h('div.pair', {}, stat('views', 'Views'), stat('downloads', 'Downloads'), stat('ratings', 'Ratings'), stat('followers', 'Followers'))),
    h('div.group', {},
      h('label.check', {}, h('input', { type: 'checkbox', checked: s.credit, onchange: (e) => commit((d) => { d.credit = e.target.checked; }) }), 'Show “Made with itchrecap” on slides')),
    h('div.group', {}, h('h3', {}, 'Saved work'),
      h('p.note', {}, ui.saveFailed ? 'This browser is not letting the app save. Export before you close the page.' : 'Everything is saved in this browser as you go, and nowhere else.'),
      h('button.text.danger', {
        type: 'button', 'data-k': 'clear', onclick: (e) => {
          const b = e.currentTarget;
          if (b.dataset.sure) { actions.clear(); return; }
          b.dataset.sure = '1';
          b.lastChild.textContent = 'Press again to delete everything';
          setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.lastChild.textContent = 'Clear saved work'; } }, 4000);
        },
      }, svg('trash-2', 16), h('span', {}, 'Clear saved work'))),
    h('p.note.legal', {}, 'Not affiliated with itch.io.'),
  ];
}

/* ---- style ---- */

const setStyle = (fn, o) => commit((s) => { fn(s.style); s.style.theme = null; }, o);

function lock(s, key, name) {
  const on = !!s.style.locks[key];
  return iconButton(on ? 'lock' : 'lock-open', on ? `${name} is locked. Shuffle and themes leave it alone.` : `Lock ${name.toLowerCase()} against shuffle and themes`,
    () => commit((d) => { d.style.locks[key] = !on; }), { pressed: on, cls: 'small', k: `lock-${key}` });
}

function bgSwatch(s, key, name, pressed, onclick, k) {
  const c = h('canvas', { width: 120, height: 88, 'aria-hidden': 'true' }), x = c.getContext('2d');
  x.scale(0.2, 0.2);
  const covers = included(s).slice(0, 12).map((p) => (cx, a, b, w, hh) => paintProjectCover(cx, s, p, a, b, w, hh));
  const empty = key === 'wall' && !covers.length;
  paintBackground(x, 600, 440, { ...s.style, bg: key, scale: key === 'wall' ? 0.6 : 0.8, blur: 0, grain: 0 }, { px: 0.2, covers });
  return h('button.swatch', { type: 'button', disabled: empty, 'aria-pressed': String(pressed), 'aria-label': name, 'data-tip': empty ? `${name} needs at least one project` : name, 'data-k': k + key, onclick }, c);
}

function stylePanel(s) {
  const { style } = s, cover = s.slides.find((x) => x.type === 'cover') || s.slides[0];
  const size = SIZES[s.size], px = 128 / Math.max(size.w, size.h);
  const themes = h('div.themes', { role: 'group', 'aria-label': 'Themes' }, Object.entries(THEMES).map(([key, t]) => {
    const c = h('canvas', { 'aria-hidden': 'true' });
    renderSlide(c, { ...s, mode: 'carousel', style: { ...t, locks: {} } }, { ...cover, bg: null }, { px });
    return h('button.theme', { type: 'button', 'aria-pressed': String(style.theme === key), 'aria-label': t.name, 'data-tip': t.name, 'data-k': `th-${key}`, onclick: () => commit((d) => applyTheme(d.style, key)) }, c);
  }));
  const names = ['Base', 'First colour', 'Second colour', 'Third colour'];
  const palette = h('div.palette', {}, style.palette.map((c, i) => h('label.colour', { 'data-tip': names[i] },
    h('input', { type: 'color', value: c, 'aria-label': names[i], 'data-k': `col-${i}`, oninput: (e) => setStyle((x) => { x.palette[i] = e.target.value; }, { panel: false, key: `c${i}` }), onchange: () => notify() }))),
  iconButton('pipette', 'Take colours from your covers', () => {
    const imgs = included(s).map((p) => getImage(p.cover)).filter((x) => x.status === 'ok').map((x) => x.img);
    const p = extractPalette(imgs);
    if (p) setStyle((x) => { x.palette = p; }); else toast('No covers have loaded yet.');
  }, { k: 'extract' }));
  const fonts = h('div.fonts', { role: 'group', 'aria-label': 'Fonts' }, Object.entries(FONTS).map(([key, f]) => h('button.font', {
    type: 'button', 'aria-pressed': String(style.fonts === key), 'aria-label': `${f.head} with ${f.body}`, 'data-tip': `${f.head} with ${f.body}`, 'data-k': `font-${key}`,
    style: `font-family:${stack(f.head).replace(/"/g, "'")};font-weight:${f.hw};font-size:${Math.round(25 * f.k)}px`,
    onclick: () => setStyle((x) => { x.fonts = key; }),
  }, `Aa${String(s.year).slice(2)}`)));
  const inUse = new Set([style.bg, ...s.slides.map((x) => x.bg).filter(Boolean)].flatMap((b) => BACKGROUNDS[b].uses));
  const sliders = Object.entries(CONTROLS).filter(([k]) => inUse.has(k)).map(([key, c]) => {
    if (key === 'seed') {
      const input = h('input.num', { type: 'number', min: 0, max: 9999, value: style.seed, id: 'seed', 'data-k': 'seed', oninput: (e) => setStyle((x) => { x.seed = Math.abs(Math.trunc(+e.target.value)) % 100000 || 0; }, { panel: false, key }) });
      return h('div.slider', {}, h('label', { for: 'seed', 'data-tip': c.tip }, c.name), h('div.row', {}, input, iconButton('dices', 'Another arrangement', () => setStyle((x) => { x.seed = Math.floor(Math.random() * 1000); }), { cls: 'small', k: 'dice' })), lock(s, key, c.name));
    }
    const show = (v) => (c.unit ? `${v}${c.unit}` : `${Math.round(v * 100)}%`);
    const input = h('input', {
      type: 'range', min: c.min, max: c.max, step: c.step, value: style[key], id: `c-${key}`, 'data-k': `c-${key}`, 'aria-valuetext': show(style[key]), 'data-tip': show(style[key]),
      oninput: (e) => { const v = +e.target.value; e.target.setAttribute('aria-valuetext', show(v)); e.target.setAttribute('data-tip', show(v)); setStyle((x) => { x[key] = v; }, { panel: false, key }); },
    });
    return h('div.slider', {}, h('label', { for: `c-${key}` }, c.name), input, lock(s, key, c.name));
  });
  return [
    head('Style', h('button.text', { type: 'button', 'data-k': 'shuffle', 'data-tip': 'New colours, fonts and background. Locked settings stay.', onclick: () => commit((d) => shuffleStyle(d.style, included(d).length > 0)) }, svg('shuffle', 18), 'Shuffle')),
    h('div.group', {}, themes),
    h('div.group', {}, h('div.label', {}, h('h3', {}, 'Colours'), lock(s, 'palette', 'Colours')), palette),
    h('div.group', {}, h('div.label', {}, h('h3', {}, 'Fonts'), lock(s, 'fonts', 'Fonts')), fonts),
    h('div.group', {}, h('label.check', { 'data-tip': 'The jam jar on covers, and the jam name and rank beside it on spotlights' },
      h('input', { type: 'checkbox', checked: style.jamIcon, 'data-k': 'jam-icon', onchange: (e) => commit((d) => { d.style.jamIcon = e.target.checked; }) }), 'Show jam icon on jam games')),
    h('div.group', {}, h('div.label', {}, h('h3', {}, 'Background'), lock(s, 'bg', 'Background')),
      h('div.swatches', { role: 'group', 'aria-label': 'Background' }, Object.entries(BACKGROUNDS).map(([key, b]) => bgSwatch(s, key, b.name, style.bg === key, () => setStyle((x) => { x.bg = key; }), 'bg-'))),
      sliders),
  ];
}

export function buildPanel(slide, actions) {
  const s = store.s;
  return { slide: () => slidePanel(s, slide), projects: () => projectsPanel(s), profile: () => profilePanel(s, actions), style: () => stylePanel(s) }[ui.tab]();
}
