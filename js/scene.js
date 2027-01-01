// A slide is laid out first as a list of nodes, then painted. Knowing where text sits
// before painting lets the background calm down and the text colour adapt.

import { FONTS, stack } from './themes.js';
import { fitText, drawText, tighten } from './text.js';
import { getImage } from './images.js';
import { roundRect } from './backgrounds.js';
import { mix, inksFor } from './color.js';
import { hashString } from './random.js';

/** Draw an image to fill a rectangle, cropping what does not fit. */
export function drawCover(ctx, img, iw, ih, x, y, w, h) {
  const s = Math.max(w / iw, h / ih), sw = w / s, sh = h / s;
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
}

export class Scene {
  constructor(state, W, H) {
    this.state = state;
    this.W = W;
    this.H = H;
    this.nodes = [];
    const f = FONTS[state.style.fonts];
    this.fonts = {
      head: { family: stack(f.head), weight: f.hw, track: f.track, lead: f.lead },
      body: { family: stack(f.body), weight: 500, track: 0, lead: 1.36 },
      strong: { family: stack(f.body), weight: 700, track: 0, lead: 1.3 },
    };
    this.scaleOf = { head: f.k, body: f.bk || 1, strong: f.bk || 1 };
    // Keep text clear of app controls on 9:16, which cover the top and bottom.
    const tall = H / W > 1.6, wide = W > H;
    const m = wide ? 100 : tall ? 104 : 84;
    const top = tall ? 260 : wide ? 92 : 88, bottom = tall ? 350 : wide ? 92 : 88;
    this.tall = tall;
    this.wide = wide;
    this.box = { x: m, y: top, w: W - 2 * m, h: H - top - bottom, r: W - m, b: H - bottom };
    if (state.credit) { this.creditRoom = 46; this.box.b -= 46; this.box.h -= 46; }
  }

  /** Measure text. `fill: true` grows it until it is as wide as the box. */
  fit(text, role, opts) {
    const k = this.scaleOf[role];
    const o = { ...opts, size: opts.size * k, min: (opts.min ?? opts.size * 0.5) * k };
    let t = fitText(text, this.fonts[role], o);
    if (opts.fill && t.lines.length === 1 && t.w > 0) {
      tighten(t);
      const size = Math.min(t.size * (opts.w / t.w), (opts.fill * t.size) / t.h);
      t = tighten(fitText(text, this.fonts[role], { ...o, w: Infinity, size, min: size }));
    }
    t.boxW = opts.w;
    return t;
  }

  /** Place measured text with its capitals starting at y. Returns the bottom edge. */
  put(t, x, y, { color = 'ink', align = 'left', field = null, project = null, plain = false } = {}) {
    if (!t.lines.length) return y;
    if (t.rtl && align === 'left') { align = 'right'; x += t.boxW; }
    const left = align === 'left' ? x : align === 'right' ? x - t.w : x - t.w / 2;
    this.nodes.push({
      kind: 'text', text: t.text, field, project, quiet: !plain, local: color === 'local',
      rect: { x: left, y: y - t.size * 0.12, w: t.w, h: t.h + t.size * 0.36 },
      draw: (ctx, pal) => { ctx.fillStyle = typeof color === 'function' ? color(pal) : pal[color]; drawText(ctx, t, x, y, align); },
    });
    return y + t.h;
  }

  /** Any other mark. */
  mark(rect, draw, extra = {}) {
    this.nodes.push({ kind: 'mark', rect, draw, quiet: false, ...extra });
  }

  cover(project, x, y, w, h, { rot = 0, radius = 8, shadow = 0.35, badge = false } = {}) {
    this.nodes.push({
      kind: 'cover', project: project.id, rect: { x, y, w, h }, quiet: false,
      draw: (ctx, pal, px) => {
        ctx.save();
        ctx.translate(x + w / 2, y + h / 2);
        ctx.rotate((rot * Math.PI) / 180);
        if (shadow) { ctx.shadowColor = `rgba(0,0,0,${shadow})`; ctx.shadowBlur = Math.min(60, w * 0.07) * px; ctx.shadowOffsetY = Math.min(24, w * 0.025) * px; }
        roundRect(ctx, -w / 2, -h / 2, w, h, Math.min(radius, w * 0.04));
        ctx.fillStyle = pal.base;
        ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.clip();
        paintProjectCover(ctx, this.state, project, -w / 2, -h / 2, w, h);
        ctx.restore();
      },
    });
    if (badge && this.state.style.jamIcon) this.jamCorner(project, x, y, w);
  }

  /** Round jam jar on the corner of a cover. */
  jamCorner(project, x, y, w) {
    const d = Math.max(22, Math.min(58, w * 0.17)), cx = x + w - d * 0.62, cy = y + d * 0.62;
    this.mark({ x: cx - d / 2, y: cy - d / 2, w: d, h: d }, (ctx, pal) => {
      ctx.fillStyle = pal.ink;
      ctx.beginPath(); ctx.arc(cx, cy, d / 2, 0, 7); ctx.fill();
      drawJar(ctx, cx - d * 0.32, cy - d * 0.32, d * 0.64, pal.paper);
    });
  }
}

/** The loaded cover, or a drawn stand-in with the project's initials. */
export function paintProjectCover(ctx, state, project, x, y, w, h) {
  const im = getImage(project.cover);
  if (im.status === 'ok') { drawCover(ctx, im.img, im.w, im.h, x, y, w, h); return; }
  const p = state.style.palette, n = Math.abs(hashString(project.title || project.id));
  const a = p[1 + (n % 3)], b = p[1 + ((n >> 3) % 2 + (n % 3) + 1) % 3];
  ctx.fillStyle = mix(a, p[0], 0.15);
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = mix(b, p[0], 0.1);
  ctx.beginPath();
  const cx = x + w * (n % 2 ? 0.86 : 0.14), cy = y + h * 0.95;
  ctx.arc(cx, cy, h * 0.8, 0, 7);
  ctx.fill();
  const initials = (project.title.match(/[\p{L}\p{N}]+/gu) || ['?']).slice(0, 2).map((s) => Array.from(s)[0]).join('').toUpperCase();
  ctx.fillStyle = inksFor(p).light;
  const f = FONTS[state.style.fonts];
  const t = fitText(initials, { family: stack(f.head), weight: f.hw, track: f.track, lead: 1 }, { w: w * 0.8, size: h * 0.42 });
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 12;
  drawText(ctx, t, x + w / 2, y + (h - t.h) / 2, 'center');
  ctx.restore();
}

export function drawJar(ctx, x, y, s, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s / 24, s / 24);
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineWidth = 2;
  ctx.lineJoin = ctx.lineCap = 'round';
  ctx.fillRect(6, 2, 12, 3.6);
  ctx.beginPath();
  ctx.moveTo(8, 6); ctx.bezierCurveTo(8, 7.6, 5, 8, 5, 10.6); ctx.lineTo(5, 18.5);
  ctx.arcTo(5, 21.5, 8, 21.5, 3); ctx.lineTo(16, 21.5); ctx.arcTo(19, 21.5, 19, 18.5, 3);
  ctx.lineTo(19, 10.6); ctx.bezierCurveTo(19, 8, 16, 7.6, 16, 6);
  ctx.stroke();
  ctx.fillRect(7.4, 12, 9.2, 7);
  ctx.restore();
}
