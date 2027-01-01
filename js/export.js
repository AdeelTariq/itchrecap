import { renderSlide, slidesToRender, ready } from './render.js';
import { makeZip } from './zip.js';
import { included, SLIDE_TYPES } from './state.js';
import { getImage } from './images.js';

const slug = (s) => s.normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();
const baseName = (s) => `${slug(s.username || s.name) || 'itch'}-${s.year}`;

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

async function toPng(s, slide, index) {
  const canvas = document.createElement('canvas');
  renderSlide(canvas, s, slide, { index });
  const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
  // Safari keeps canvas memory until the canvas is emptied.
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error('This browser could not create the image.');
  return blob;
}

const fileName = (s, slide, i) => `${baseName(s)}${s.mode === 'single' ? '' : `-${String(i + 1).padStart(2, '0')}-${slug(SLIDE_TYPES[slide.type])}`}.png`;
const placeholders = (s) => included(s).filter((p) => p.cover && getImage(p.cover).status === 'error').length;

export async function exportPng(s, slide) {
  await ready(s);
  const slides = slidesToRender(s);
  const at = slides.findIndex((x) => x.id === slide.id), i = at < 0 ? s.slides.indexOf(slide) : at;
  download(await toPng(s, slide, i), fileName(s, slide, i));
  return { placeholders: placeholders(s) };
}

export async function exportZip(s, onProgress) {
  await ready(s);
  const slides = slidesToRender(s), files = [];
  for (const [i, slide] of slides.entries()) {
    onProgress(i + 1, slides.length);
    // Let the page breathe between slides, so the progress shows.
    await new Promise((r) => setTimeout(r));
    files.push({ name: fileName(s, slide, i), bytes: new Uint8Array(await (await toPng(s, slide, i)).arrayBuffer()) });
  }
  download(makeZip(files), `${baseName(s)}-slides.zip`);
  return { placeholders: placeholders(s), count: slides.length };
}
