// What goes where on each slide. Sizes are in slide pixels; every format has a short
// side of 1080, so type keeps the same size and only the arrangement changes.

import qrcode from '../vendor/qrcode.js';
import { APP_NAME, PLATFORMS } from './config.js';
import { getImage } from './images.js';
import { roundRect } from './backgrounds.js';
import { drawCover, drawJar } from './scene.js';
import {
  included, hasJam, jamNames, noun, breakdown, platformsOf, formatStat, textOf, profileLink, plural, resultText,
} from './state.js';

const ASPECT = 315 / 250;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Widest a cover may be shown before it looks soft. Feed covers are only 315 wide. */
const maxWidth = (p, factor = 2.4) => {
  const im = getImage(p.cover);
  return im.status === 'ok' ? Math.max(315, im.w) * factor : 900;
};

/* ---- shared pieces ---- */

function credit(sc) {
  if (!sc.state.credit) return;
  const t = sc.fit(`Made with ${APP_NAME}`, 'body', { w: sc.box.w, size: 22 });
  sc.put(t, sc.box.r, sc.box.b + sc.creditRoom - t.h, { align: 'right', color: 'local', plain: true });
}

/** Avatar and name on one line. Returns the bottom edge. */
function identity(sc, x, y, w, size = 44) {
  const s = sc.state, name = s.name || s.username || 'Your name';
  const av = getImage(s.avatar), has = av.status === 'ok', d = size * 2.1;
  const t = sc.fit(name, 'strong', { w: has ? w - d - 26 : w, size, lines: 1, min: size * 0.55 });
  if (!has) return sc.put(t, x, y);
  sc.mark({ x, y, w: d, h: d }, (ctx) => {
    ctx.save();
    ctx.beginPath(); ctx.arc(x + d / 2, y + d / 2, d / 2, 0, 7); ctx.clip();
    drawCover(ctx, av.img, av.w, av.h, x, y, d, d);
    ctx.restore();
  });
  sc.put(t, x + d + 26, y + (d - t.h) / 2);
  return y + d;
}

/** A hand of up to five covers. The first project sits on top, in the middle. */
function fan(sc, list, x, y, w, h) {
  const n = Math.min(5, list.length);
  if (!n || h < 130) return;
  const cw = Math.min(h * 0.86 * ASPECT, n === 1 ? w * 0.8 : w * 0.56, maxWidth(list[0], 2)), ch = cw / ASPECT;
  const order = [0, 1, 2, 3, 4].slice(0, n).map((i) => (i % 2 ? -(i + 1) / 2 : i / 2));
  const reach = Math.max(1, ...order.map(Math.abs)), low = Math.min(...order), high = Math.max(...order);
  const step = Math.min((w - cw) / Math.max(1, high - low), cw * 0.62);
  const cx = x + w / 2 - ((low + high) / 2) * step, cy = y + h / 2;
  order.map((o, i) => ({ o, p: list[i] })).sort((a, b) => Math.abs(b.o) - Math.abs(a.o)).forEach(({ o, p }) => {
    const k = 1 - 0.13 * Math.abs(o);
    sc.cover(p, cx + o * step - (cw * k) / 2, cy - (ch * k) / 2 + ((h - ch) / 2) * 0.5 * (Math.abs(o) / reach), cw * k, ch * k, { rot: n === 1 ? -3 : o * 5, shadow: 0.5 });
  });
}

/**
 * Rows of covers that always fill the full width, so no row ends with a gap.
 * Rows with fewer covers come first, which makes the newest projects the largest.
 */
function planRows(n, W, H, gap, capFor) {
  let best = null;
  for (let r = 1; r <= n; r++) {
    const base = Math.floor(n / r), extra = n % r;
    const counts = Array.from({ length: r }, (_, i) => base + (i >= r - extra ? 1 : 0));
    const at = (width) => {
      const rows = counts.map((k) => { const w = (width - gap * (k - 1)) / k; return { k, w, h: w / ASPECT, cap: capFor(w) }; });
      const fixed = gap * (r - 1) + rows.reduce((s, x) => s + x.cap, 0);
      return { rows, width, fixed, stretch: (H - fixed) / rows.reduce((s, x) => s + x.h, 0) };
    };
    let plan = at(W);
    // Crop covers only a little. If they are still too tall, narrow the whole block.
    if (plan.stretch < 0.78) {
      let lo = W * 0.1, hi = W;
      for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (at(mid).stretch < 0.78) hi = mid; else lo = mid; }
      plan = at(lo);
    }
    const m = clamp(plan.stretch, 0.78, 1.16);
    plan.rows.forEach((x) => { x.h *= m; });
    plan.height = plan.fixed + plan.rows.reduce((s, x) => s + x.h, 0);
    plan.area = plan.rows.reduce((s, x) => s + x.k * x.w * x.h, 0);
    if (plan.height <= H + 1 && (!best || plan.area > best.area)) best = plan;
  }
  return best;
}

const rowStyle = (n, titles) => ({ gap: n > 30 ? 10 : n > 12 ? 14 : 20, capFor: (cw) => (titles && cw >= 250 ? 52 : 0) });

function coverRows(sc, list, x, y, w, h, { titles = true, align = 'bottom', badges = true } = {}) {
  if (!list.length || h < 60) return;
  const { gap, capFor } = rowStyle(list.length, titles);
  // One or two covers would be blown up to fill the width, so let them keep their size.
  const widest = Math.max(...list.map((p) => maxWidth(p, 2.6)));
  const W = Math.min(w, widest * list.length + gap * (list.length - 1));
  const plan = planRows(list.length, W, h, gap, capFor);
  if (!plan) return;
  let cy = y + (align === 'bottom' ? h - plan.height : align === 'middle' ? (h - plan.height) / 2 : 0), i = 0;
  for (const row of plan.rows) {
    for (let k = 0; k < row.k; k++, i++) {
      const p = list[i], cx = x + k * (row.w + gap);
      sc.cover(p, cx, cy, row.w, row.h, { badge: badges && hasJam(p), shadow: row.w > 150 ? 0.3 : 0.2, radius: 8 });
      if (row.cap) sc.put(sc.fit(p.title || 'Untitled', 'strong', { w: row.w, size: 24, min: 24, lines: 1 }), cx, cy + row.h + 16, { project: p.id });
    }
    cy += row.h + row.cap + gap;
  }
}

/** For a handful of projects: cover on the left, words on the right. */
function coverList(sc, list, x, y, w, h) {
  const n = list.length, gap = n > 3 ? 30 : 44;
  const rh = Math.min((h - gap * (n - 1)) / n, (w * 0.5) / ASPECT, 420), cw = rh * ASPECT;
  const total = rh * n + gap * (n - 1), spread = n > 1 ? Math.min(40, (h - total) / (n - 1)) : 0;
  let cy = y + h - total - spread * (n - 1);
  for (const p of list) {
    sc.cover(p, x, cy, cw, rh, { badge: hasJam(p) });
    const tx = x + cw + 40, tw = w - cw - 40;
    const t = sc.fit(p.title || 'Untitled', 'head', { w: tw, size: clamp(rh * 0.24, 38, 64), lines: 2, balance: true });
    const d = sc.fit(p.tagline, 'body', { w: tw, size: clamp(rh * 0.13, 26, 34), min: 24, lines: rh > 220 ? 3 : 2 });
    const th = t.h + (d.h ? 26 + d.h : 0);
    const b = sc.put(t, tx, cy + (rh - th) / 2, { project: p.id });
    sc.put(d, tx, b + 26, { color: 'muted', project: p.id });
    cy += rh + gap + spread;
  }
}

/** Label on the left, number on the right, dots between: an end-of-level tally. */
function tally(sc, rows, x, y, w, h) {
  if (!rows.length) return;
  const rh = Math.min(h / rows.length, 168), size = clamp(rh * 0.5, 34, 76);
  rows.forEach(([label, value, note], i) => {
    const top = y + i * rh;
    const v = sc.fit(value, 'head', { w: w * 0.5, size, lines: 1 });
    const l = sc.fit(label, 'strong', { w: w * 0.55, size: clamp(size * 0.66, 28, 44), lines: 1 });
    const base = top + Math.max(v.h, l.h);
    sc.put(v, x + w, base - v.h, { align: 'right' });
    sc.put(l, x, base - l.h);
    if (note && rh > 84) {
      sc.put(sc.fit(note, 'body', { w: w * 0.8, size: 27, lines: 1, min: 20 }), x, base + 22, { color: 'muted' });
    }
    const a = x + l.w + 22, b = x + w - v.w - 22;
    sc.mark({ x: a, y: base - 6, w: b - a, h: 6 }, (ctx, pal) => {
      ctx.fillStyle = pal.faint;
      for (let d = b - 3; d > a; d -= 17) { ctx.beginPath(); ctx.arc(d, base - 4, 3, 0, 7); ctx.fill(); }
    }, { quiet: true });
  });
}

function tallyRows(s, list, max = 7) {
  const jams = list.filter(hasJam).length, plats = platformsOf(list);
  return [
    ...(jams ? [[plural(jams, 'Jam game'), String(jams)]] : []),
    ...(plats.length ? [plats.length === 1 ? ['Platform', PLATFORMS[plats[0]]] : ['Platforms', String(plats.length), plats.map((p) => PLATFORMS[p]).join(', ')]] : []),
    ...[['views', 'Views'], ['downloads', 'Downloads'], ['ratings', 'Ratings'], ['followers', 'Followers']]
      .filter(([k]) => String(s.stats[k]).trim()).map(([k, l]) => [l, formatStat(s.stats[k])]),
  ].slice(0, max).map((r, _, all) => (all.length > 5 ? r.slice(0, 2) : r));
}

/** Big number with its label beneath. Returns the bottom edge. */
function bigNumber(sc, value, label, x, y, w, capH, field) {
  const v = sc.fit(value, 'head', { w, size: 200, lines: 1, fill: capH });
  let b = sc.put(v, x, y, { color: 'accent' });
  const l = sc.fit(label, 'head', { w, size: 74, lines: 1, min: 34 });
  return sc.put(l, x, b + 40, { field });
}

/** QR code in a corner: x and y are its left or right edge, and its bottom. */
function qr(sc, url, edge, bottom, d, right = false) {
  const code = qrcode(0, 'M');
  code.addData(url);
  code.make();
  const n = code.getModuleCount(), pad = 3, m = Math.floor(d / (n + pad * 2)), size = m * (n + pad * 2);
  const x = right ? edge - size : edge, y = bottom - size;
  // Always dark on white, whatever the theme, so phones can read it.
  sc.mark({ x, y, w: size, h: size }, (ctx) => {
    ctx.fillStyle = '#fff';
    roundRect(ctx, x, y, size, size, 14);
    ctx.fill();
    ctx.fillStyle = '#111';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (code.isDark(r, c)) ctx.fillRect(x + (c + pad) * m, y + (r + pad) * m, m, m);
    }
  }, { label: `QR code for ${url}` });
  return size;
}

function jamBadge(sc, p, x, y, w) {
  const names = jamNames(p), best = p.jams.map(resultText).find(Boolean);
  const label = [names.join(' + '), best].filter(Boolean).join(', ');
  const h = 58, t = label ? sc.fit(label, 'strong', { w: w - h - 30, size: 28, min: 20, lines: 1 }) : null;
  const pw = t ? h + t.w + 26 : h;
  sc.mark({ x, y, w: pw, h }, (ctx, pal, px) => {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 18 * px; ctx.shadowOffsetY = 4 * px;
    ctx.fillStyle = pal.ink;
    roundRect(ctx, x, y, pw, h, h / 2);
    ctx.fill();
    ctx.restore();
    drawJar(ctx, x + 12, y + 11, 35, pal.paper);
  }, { label: label || 'Jam game' });
  if (t) sc.put(t, x + h, y + (h - t.h) / 2, { color: 'paper', plain: true, project: p.id });
}

/* ---- slides ---- */

const LAYOUTS = {
  cover(sc, slide, { single }) {
    const { state: s, box: b, wide } = sc, list = included(s), f = (k) => textOf(s, slide, k);
    const onWall = (slide.bg || s.style.bg) === 'wall' && list.length > 0;
    const link = profileLink(s), cw = wide && !onWall ? b.w * 0.52 : b.w;
    const top = identity(sc, b.x, b.y, cw);

    const url = sc.fit(link, 'body', { w: single ? cw : cw - 250, size: 34, lines: 1, min: 22 });
    const title = sc.fit(f('title'), 'head', { w: cw, size: 66, min: 40, lines: 2, balance: true });
    const year = sc.fit(f('year'), 'head', { w: cw, size: 240, min: 90, lines: 1, fill: wide ? 380 : b.h * 0.34 });
    const urlY = b.b - url.h, titleY = urlY - (url.h ? 40 : 0) - title.h, yearY = titleY - 52 - year.h;
    sc.put(year, b.x, yearY, { field: 'year', color: 'accent' });
    sc.put(title, b.x, titleY, { field: 'title' });
    sc.put(url, b.x, urlY, { color: 'muted' });

    if (!single && f('swipe')) {
      const t = sc.fit(f('swipe'), 'strong', { w: 200, size: 34, lines: 1 }), ax = b.r - 54, ay = b.b - t.h / 2;
      sc.put(t, ax - 20, b.b - t.h, { align: 'right', field: 'swipe' });
      sc.mark({ x: ax, y: ay - 18, w: 54, h: 36 }, (ctx, pal) => {
        ctx.strokeStyle = pal.ink; ctx.lineWidth = 5; ctx.lineCap = ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(ax + 50, ay); ctx.moveTo(ax + 34, ay - 16); ctx.lineTo(ax + 50, ay); ctx.lineTo(ax + 34, ay + 16); ctx.stroke();
      });
    }
    if (!onWall) {
      if (wide) fan(sc, list, b.x + cw + 60, b.y, b.w - cw - 60, b.h - 90);
      else fan(sc, list, b.x, top + 34, b.w, yearY - top - 78);
    }
  },

  numbers(sc, slide) {
    const { state: s, box: b, wide } = sc, list = included(s), n = list.length;
    const title = sc.fit(textOf(s, slide, 'title'), 'strong', { w: b.w, size: 44, lines: 2, balance: true });
    const top = sc.put(title, b.x, b.y, { field: 'title' });
    const rows = tallyRows(s, list);
    const kinds = breakdown(list), label = noun(list, s.basis);
    const colW = wide ? b.w * 0.42 : b.w;
    const capH = wide ? 330 : clamp(b.b - top - rows.length * 120 - 330, 190, 600);
    let y = n ? bigNumber(sc, String(n), label, b.x, wide ? b.y + 130 : top + 76, colW, capH) : top;
    if (n && kinds.length > 1) y = sc.put(sc.fit(kinds.join(', '), 'body', { w: colW, size: 34, min: 24, lines: 2, balance: true }), b.x, y + 34, { color: 'muted' });
    if (wide && n) {
      const h = Math.min(b.b - b.y, rows.length * 168);
      tally(sc, rows, b.x + colW + 110, b.y + 130 + Math.max(0, (b.h - 130 - h) / 2), b.w - colW - 110, b.b - b.y - 130);
    } else {
      const room = b.b - y - 74, rh = Math.min(room / Math.max(1, rows.length), 168);
      tally(sc, rows, b.x, b.b - rh * rows.length + rh * 0.32, b.w, rh * rows.length);
    }
  },

  spotlight(sc, slide) {
    const { state: s, box: b, wide, H } = sc;
    const p = included(s).find((x) => x.id === slide.project);
    if (!p) return;
    const jam = hasJam(p), tw = wide ? b.w * 0.44 : b.w, square = !wide && b.h < 900;
    const title = sc.fit(p.title || 'Untitled', 'head', { w: tw, size: square ? 80 : wide ? 92 : 104, min: 40, lines: square ? 2 : 3, h: 330, balance: true });
    const tag = sc.fit(p.tagline, 'body', { w: tw, size: square ? 32 : 38, min: 27, lines: square ? 2 : 4, h: 190, balance: true });
    const tags = sc.fit(p.tags.slice(0, 6).join(', '), 'strong', { w: tw, size: 29, min: 24, lines: square ? 1 : 2 });
    const textH = title.h + (tag.h ? 42 + tag.h : 0) + (tags.h ? 46 + tags.h : 0);

    const roomW = wide ? b.w - tw - 90 : b.w, roomH = wide ? b.h : b.h - textH - 90;
    // Alone on a slide, a cover keeps its own shape. Steam artwork is wider than itch.io's.
    const im = getImage(p.cover), shape = im.status === 'ok' ? clamp(im.w / im.h, 1, 1.8) : ASPECT;
    const cw = Math.min(roomW - 44, (roomH - 34) * shape, maxWidth(p)), ch = cw / shape;
    const cx = b.x, cy = wide ? b.y + (b.h - ch) / 2 : b.y + (roomH - ch - 34) * 0.5;
    // A block of colour set off behind the cover fills out the width without enlarging it.
    const bw = roomW - 44 - cw < 240 ? roomW - 44 : cw;
    sc.mark({ x: cx + 44, y: cy + 40, w: bw, h: ch }, (ctx, pal) => {
      ctx.fillStyle = pal.block;
      roundRect(ctx, cx + 44, cy + 40, bw, ch, 10);
      ctx.fill();
    });
    sc.cover(p, cx, cy, cw, ch, { radius: 10, shadow: 0.4 });
    if (jam && s.style.jamIcon) jamBadge(sc, p, cx + 22, cy + ch - 26, roomW - 60);

    const x = wide ? b.r - tw : b.x;
    let y = wide ? b.y + (b.h - textH) / 2 : b.b - textH;
    y = sc.put(title, x, y, { project: p.id });
    if (tag.h) y = sc.put(tag, x, y + 42, { project: p.id });
    if (tags.h) sc.put(tags, x, y + 46, { color: 'accentText', project: p.id });
  },

  grid(sc, slide) {
    const { state: s, box: b, wide, tall } = sc, list = included(s), n = list.length;
    if (wide && n > 1) {
      // Use whichever arrangement shows the covers larger: title on top, or title beside.
      const { gap, capFor } = rowStyle(n, true), side = b.w * 0.28;
      const above = planRows(n, b.w, b.h - 110, gap, capFor), beside = planRows(n, b.w - side - 80, b.h, gap, capFor);
      if (beside && (!above || beside.area > above.area * 0.92)) {
        const t = sc.fit(textOf(s, slide, 'title'), 'head', { w: side, size: 84, min: 40, lines: 6, balance: true });
        sc.put(t, b.x, b.y, { field: 'title' });
        sc.put(sc.fit(profileLink(s), 'body', { w: side, size: 30, min: 20, lines: 1 }), b.x, b.b - 24, { color: 'muted' });
        coverRows(sc, list, b.x + side + 80, b.y, b.w - side - 80, b.h, { align: 'middle' });
        return;
      }
    }
    const title = sc.fit(textOf(s, slide, 'title'), 'head', { w: b.w, size: n > 20 || wide ? 60 : 76, min: 40, lines: 2, balance: true });
    const top = sc.put(title, b.x, b.y, { field: 'title' }) + 56;
    const asList = wide ? n === 1 : n <= (b.h > 1000 ? 5 : tall ? 5 : 3);
    (asList ? coverList : coverRows)(sc, list, b.x, top, b.w, b.b - top);
  },

  jams(sc, slide) {
    const { state: s, box: b, wide } = sc, jams = included(s).filter(hasJam), f = (k) => textOf(s, slide, k);
    const colW = wide ? b.w * 0.4 : b.w;
    let y = bigNumber(sc, String(jams.length), f('title'), b.x, b.y, colW, wide ? 300 : sc.tall ? 300 : 230, 'title');
    y = sc.put(sc.fit(f('line'), 'body', { w: colW, size: 38, min: 28, lines: 3, balance: true }), b.x, y + 38, { field: 'line' });
    const best = f('best'), names = f('names').split('\n').filter(Boolean);
    let foot = b.b;
    if (names.length) {
      const t = sc.fit(names.join(', '), 'strong', { w: colW, size: 30, min: 22, lines: wide ? 5 : 3 });
      foot -= t.h;
      sc.put(t, b.x, foot, { field: 'names' });
      foot -= 40;
    }
    if (best) {
      const [rank, ...rest] = best.split('\n');
      const sub = sc.fit(rest.join(' '), 'body', { w: colW, size: 32, min: 24, lines: 1 });
      const t = sc.fit(rank, 'head', { w: colW, size: 62, min: 32, lines: 1 });
      foot -= t.h + (sub.h ? sub.h + 24 : 0);
      const e = sc.put(t, b.x, foot, { color: 'accentText', field: 'best' });
      sc.put(sub, b.x, e + 24, { field: 'best' });
      foot -= 48;
    }
    if (wide) coverRows(sc, jams, b.x + colW + 90, b.y, b.w - colW - 90, b.h, { align: 'middle', badges: false });
    else coverRows(sc, jams, b.x, y + 54, b.w, foot - y - 54, { align: names.length || best ? 'middle' : 'bottom', badges: false });
  },

  closing(sc, slide) {
    const { state: s, box: b, wide } = sc, f = (k) => textOf(s, slide, k), link = profileLink(s);
    const title = sc.fit(f('title'), 'head', { w: wide ? b.w * 0.62 : b.w, size: 176, min: 60, lines: 3, h: b.h * 0.42, balance: true });
    const body = sc.fit(f('body'), 'body', { w: wide ? b.w * 0.56 : b.w * 0.92, size: 46, min: 28, lines: 7, h: b.h * 0.32, balance: true });
    const y = sc.put(title, b.x, b.y, { field: 'title' });
    sc.put(body, b.x, y + 60, { field: 'body' });
    if (!link) { identity(sc, b.x, b.b - 46, b.w); return; }
    const d = wide ? 320 : sc.tall ? 300 : 250;
    const size = qr(sc, `https://${link}`, wide ? b.r : b.x, b.b, d, wide);
    const tx = wide ? b.x : b.x + size + 40, tw = wide ? b.w - d - 80 : b.w - size - 40;
    const url = sc.fit(link, 'strong', { w: tw, size: 46, min: 24, lines: 2 });
    const name = sc.fit(s.name || s.username, 'body', { w: tw, size: 34, lines: 1 });
    const uy = b.b - url.h;
    sc.put(url, tx, uy);
    sc.put(name, tx, uy - 34 - name.h, { color: 'muted' });
  },

  /** Everything in one picture. */
  single(sc) {
    const { state: s, box: b, wide } = sc, list = included(s), n = list.length, link = profileLink(s);
    const slideOf = (type) => s.slides.find((x) => x.type === type) || { type, text: {} };
    const square = !wide && !sc.tall && b.h < 1000;
    const colW = wide ? b.w * 0.36 : b.w, qrD = wide ? 190 : square ? 130 : 170;
    const cover = slideOf('cover'), closing = slideOf('closing');

    let y = identity(sc, b.x, b.y, wide ? colW : b.w * 0.6, 38) + 44;
    const year = sc.fit(textOf(s, cover, 'year'), 'head', { w: wide ? colW : b.w * 0.56, size: 200, lines: 1, fill: wide ? 230 : square ? 120 : 190 });
    y = sc.put(year, b.x, y, { color: 'accent' });
    y = sc.put(sc.fit(textOf(s, cover, 'title'), 'head', { w: wide ? colW : b.w * 0.56, size: 46, min: 28, lines: 2, balance: true }), b.x, y + 32);

    // Footer: what's next, address and QR code.
    const size = link ? qr(sc, `https://${link}`, wide ? b.x : b.r, b.b, qrD, !wide) : 0;
    const fx = wide ? b.x + size + (size ? 30 : 0) : b.x, fw = (wide ? colW : b.w) - size - 30;
    const url = sc.fit(link, 'strong', { w: fw, size: 31, min: 18, lines: 1 });
    const next = sc.fit(textOf(s, closing, 'body'), 'body', { w: fw, size: 27, min: 21, lines: 3, h: qrD - url.h - 24, balance: true });
    const footH = Math.max(size, url.h + 24 + next.h), fy = b.b;
    sc.put(url, fx, fy - url.h);
    sc.put(next, fx, fy - url.h - 26 - next.h, { color: 'muted' });

    const main = n ? [[noun(list, s.basis).replace(/^./, (c) => c.toUpperCase()), String(n)]] : [];
    const rows = [...main, ...tallyRows(s, list).map((r) => r.slice(0, 2))];
    if (wide) {
      const room = b.b - footH - 50 - (y + 60);
      const fit = rows.slice(0, Math.max(1, Math.floor(room / 50)));
      tally(sc, fit, b.x, y + 60, colW, Math.min(room, fit.length * 84));
      if (n) coverRows(sc, list, b.x + colW + 90, b.y, b.w - colW - 90, b.h, { align: 'middle' });
    } else {
      const tx = b.x + b.w * 0.63, fit = rows.slice(0, 6);
      tally(sc, fit, tx, b.y + 6, b.r - tx, Math.min(y - b.y, fit.length * 84));
      if (n) coverRows(sc, list, b.x, y + 50, b.w, b.b - footH - 50 - (y + 50), { align: 'middle' });
    }
  },
};

export function layout(sc, slide, opts) {
  (LAYOUTS[slide.type] || LAYOUTS.cover)(sc, slide, opts);
  credit(sc);
}
