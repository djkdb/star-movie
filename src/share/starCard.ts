import { isKnownDirector } from '../domain/director';
import type { Star } from '../domain/models';
import { formatSkyCoordinates } from '../domain/skyCoordinates';
import { formatWatchedDate } from '../domain/watchedDateText';
import { GENRE_STAR_HUES, mixHexColor } from '../scene/starVisualModel';
import { posterUrl } from '../services/tmdbClient';

/** A story's shape. A feed crop keeps the middle, so the words stay there. */
const WIDTH = 1080;
const HEIGHT = 1920;
const MARGIN = 96;
const FONT = "'Wanted Sans', -apple-system, 'Apple SD Gothic Neo', system-ui, sans-serif";

function loadImage(url: string | null): Promise<HTMLImageElement | null> {
  if (url === null) return Promise.resolve(null);
  return new Promise((resolve) => {
    const image = new Image();
    // Without this the canvas taints and toBlob fails outright.
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

/** Breaks between words, and inside one only when it cannot fit on a line. */
export function wrapWords(
  measure: (text: string) => number,
  text: string,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const joined = line === '' ? word : `${line} ${word}`;
    if (measure(joined) <= maxWidth) {
      line = joined;
      continue;
    }
    if (line !== '') lines.push(line);
    line = '';
    for (const char of word) {
      if (line !== '' && measure(line + char) > maxWidth) {
        lines.push(line);
        line = '';
      }
      line += char;
    }
  }
  if (line !== '') lines.push(line);
  return lines;
}

/** The same work always gets the same sky behind it. */
function seededRandom(text: string): () => number {
  let seed = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    seed ^= text.charCodeAt(index);
    seed = Math.imul(seed, 0x01000193);
  }
  return () => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 0x1_0000_0000;
  };
}

function drawSky(context: CanvasRenderingContext2D, hue: string, random: () => number): void {
  const night = context.createLinearGradient(0, 0, 0, HEIGHT);
  night.addColorStop(0, '#050916');
  night.addColorStop(0.55, '#0a1129');
  night.addColorStop(1, '#0d1330');
  context.fillStyle = night;
  context.fillRect(0, 0, WIDTH, HEIGHT);

  context.globalCompositeOperation = 'lighter';
  for (const [x, y, radius, alpha] of [[930, 330, 620, 0.16], [120, 900, 560, 0.09]] as const) {
    const cloud = context.createRadialGradient(x, y, 0, x, y, radius);
    cloud.addColorStop(0, hue);
    cloud.addColorStop(1, `${hue}00`);
    context.globalAlpha = alpha;
    context.fillStyle = cloud;
    context.fillRect(0, 0, WIDTH, HEIGHT);
  }
  for (let index = 0; index < 420; index += 1) {
    // Most stars are faint; a handful are not. That ratio is what reads as sky.
    const bright = random() ** 7;
    const x = random() * WIDTH;
    const y = random() * HEIGHT;
    const radius = 0.7 + bright * 2.4;
    context.globalAlpha = 0.16 + random() * 0.3 + bright * 0.5;
    context.fillStyle = random() < 0.75 ? '#dbe6ff' : '#ffe6c4';
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  }
  context.globalAlpha = 1;
  context.globalCompositeOperation = 'source-over';
}

/** The work's own star, near enough that only its rising edge fits the frame. */
function drawSun(
  context: CanvasRenderingContext2D,
  hue: string,
  rating: number,
  random: () => number,
): void {
  const radius = 900;
  const cx = WIDTH * 0.62;
  const cy = HEIGHT + radius - 330;
  const heat = 0.5 + rating * 0.1;

  context.globalCompositeOperation = 'lighter';
  const corona = context.createRadialGradient(cx, cy, radius * 0.96, cx, cy, radius * 1.62);
  corona.addColorStop(0, hue);
  corona.addColorStop(0.12, `${hue}8c`);
  corona.addColorStop(0.42, `${hue}2e`);
  corona.addColorStop(1, `${hue}00`);
  context.globalAlpha = heat;
  context.fillStyle = corona;
  context.fillRect(0, 0, WIDTH, HEIGHT);
  context.globalAlpha = 1;
  context.globalCompositeOperation = 'source-over';

  drawSurface(context, { cx, cy, radius, hue, seed: Math.floor(random() * 4096) });
}

function toRgb(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

/** Smooth noise on an integer lattice, 0 to 1. */
function latticeNoise(seed: number): (x: number, y: number, z: number) => number {
  const corner = (x: number, y: number, z: number) => {
    let hash = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177) ^ seed;
    hash = Math.imul(hash ^ (hash >>> 13), 1103515245);
    return ((hash ^ (hash >>> 16)) >>> 0) / 0x1_0000_0000;
  };
  const ease = (t: number) => t * t * (3 - 2 * t);
  const mix = (from: number, to: number, t: number) => from + (to - from) * t;
  return (x, y, z) => {
    const [ix, iy, iz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
    const [tx, ty, tz] = [ease(x - ix), ease(y - iy), ease(z - iz)];
    const plane = (at: number) => mix(
      mix(corner(ix, iy, at), corner(ix + 1, iy, at), tx),
      mix(corner(ix, iy + 1, at), corner(ix + 1, iy + 1, at), tx),
      ty,
    );
    return mix(plane(iz), plane(iz + 1), tz);
  };
}

/**
 * The face of the star: plasma drawn out into filaments, the way it looks in
 * the sky. Worked out per pixel at half size, on the sphere itself, so it
 * foreshortens towards the limb.
 */
function drawSurface(
  context: CanvasRenderingContext2D,
  { cx, cy, radius, hue, seed }: { cx: number; cy: number; radius: number; hue: string; seed: number },
): void {
  const top = Math.floor(cy - radius);
  const width = Math.ceil(WIDTH / 2);
  const height = Math.ceil((HEIGHT - top) / 2);
  const layer = document.createElement('canvas');
  layer.width = width;
  layer.height = height;
  const paint = layer.getContext('2d');
  if (paint === null) return;
  const image = paint.createImageData(width, height);
  const noise = latticeNoise(seed);
  const deep = toRgb(mixHexColor(hue, '#12040c', 0.34));
  const mid = toRgb(hue);
  const hot = toRgb(mixHexColor(hue, '#ffffff', 0.86));

  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      const x = (column * 2 - cx) / radius;
      const y = (top + row * 2 - cy) / radius;
      const inside = 1 - x * x - y * y;
      if (inside <= 0) continue;
      const z = Math.sqrt(inside);
      // One slow field pushes the next around; that is what makes it flow.
      const push = noise(x * 5, y * 5, z * 5) * 2.4;
      let strands = 0;
      let weight = 0.5;
      let scale = 7;
      for (let octave = 0; octave < 4; octave += 1) {
        const value = noise(x * scale + push, y * scale - push, z * scale + push * 0.5);
        strands += (1 - Math.abs(value * 2 - 1)) * weight;
        scale *= 2.1;
        weight *= 0.5;
      }
      const heat = Math.min(1, Math.max(0, (strands - 0.42) * 2.1));
      // Nearly side-on, you look through more of the glowing air.
      const limb = (1 - z) ** 3;
      const lift = Math.min(1, heat * heat * 0.95 + limb * 0.75);
      const base = Math.min(1, 0.25 + heat * 1.1 + limb);
      const at = (row * width + column) * 4;
      for (let channel = 0; channel < 3; channel += 1) {
        const body = deep[channel]! + (mid[channel]! - deep[channel]!) * base;
        image.data[at + channel] = body + (hot[channel]! - body) * lift;
      }
      image.data[at + 3] = Math.min(1, inside * 260) * 255;
    }
  }
  paint.putImageData(image, 0, 0);
  context.imageSmoothingQuality = 'high';
  context.drawImage(layer, 0, top, width * 2, height * 2);
}

function drawRating(context: CanvasRenderingContext2D, x: number, y: number, rating: number): void {
  for (let index = 0; index < 5; index += 1) {
    const cx = x + 20 + index * 52;
    context.beginPath();
    for (let point = 0; point < 10; point += 1) {
      const reach = point % 2 === 0 ? 20 : 9;
      const angle = -Math.PI / 2 + (point * Math.PI) / 5;
      context.lineTo(cx + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
    }
    context.closePath();
    context.lineJoin = 'round';
    context.fillStyle = index < rating ? '#ffe3a3' : 'rgba(220, 230, 255, 0.2)';
    context.fill();
  }
}

/** Waits for the exact glyphs this card needs; the face loads in slices. */
async function loadLettering(text: string): Promise<void> {
  try {
    await Promise.all([500, 700, 800].map((weight) =>
      document.fonts.load(`${weight} 64px ${FONT}`, text)));
  } catch {
    // The system face stands in.
  }
}

/** Renders one work as a picture to pass on: the words first, the star under them. */
export async function renderStarCard(star: Star): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext('2d');
  if (context === null) return null;

  const hue = GENRE_STAR_HUES[star.genre];
  const words = star.review.trim();
  const shared = [
    star.watchedWith === undefined ? null : `함께 본 사람 ${star.watchedWith}`,
    star.emotion ?? null,
  ].filter((note): note is string => note !== null).join(' · ');
  const coordinates = formatSkyCoordinates(star.position);
  const made = [isKnownDirector(star.director) ? star.director : null, star.genre === '기타' ? null : star.genre]
    .filter((note) => note !== null).join(' · ');
  const [poster] = await Promise.all([
    loadImage(posterUrl(star.posterPath, 'w780')),
    loadLettering(`ASTERON${star.title}${words}${shared}${made}${coordinates}${formatWatchedDate(star.watchedDate)}“”`),
  ]);

  const random = seededRandom(star.id);
  drawSky(context, hue, random);
  drawSun(context, hue, star.rating, random);

  const width = WIDTH - MARGIN * 2;
  const measure = (text: string) => context.measureText(text).width;
  context.textBaseline = 'alphabetic';

  context.font = `700 30px ${FONT}`;
  context.fillStyle = '#c9d6ff';
  context.letterSpacing = '9px';
  context.fillText('ASTERON', MARGIN, 172);
  context.letterSpacing = '0px';
  context.font = `500 28px ${FONT}`;
  context.fillStyle = 'rgba(201, 214, 255, 0.72)';
  context.textAlign = 'right';
  context.fillText(coordinates, WIDTH - MARGIN, 172);
  context.textAlign = 'left';

  let y = 420;
  if (poster !== null) {
    const posterWidth = 300;
    const posterHeight = (posterWidth / poster.width) * poster.height;
    context.save();
    context.beginPath();
    context.roundRect(MARGIN, 270, posterWidth, posterHeight, 28);
    context.clip();
    context.drawImage(poster, MARGIN, 270, posterWidth, posterHeight);
    context.restore();
    y = 270 + posterHeight + 130;
  }

  // What was written that night leads. With nothing written, the title does.
  const lead = words === '' ? star.title : words;
  const sizes = words === '' ? [132, 108, 88] : [84, 72, 62, 54];
  const room = poster === null ? 6 : 4;
  let size = sizes[sizes.length - 1]!;
  let lines: string[] = [];
  for (const candidate of sizes) {
    size = candidate;
    context.font = `800 ${size}px ${FONT}`;
    lines = wrapWords(measure, lead, width);
    if (lines.length <= room) break;
  }
  context.fillStyle = '#f5f8ff';
  context.letterSpacing = `${Math.round(size * -0.03)}px`;
  for (const line of lines) {
    context.fillText(line, MARGIN, y);
    y += Math.round(size * 1.34);
  }
  context.letterSpacing = '0px';

  y += 34;
  if (words !== '') {
    context.font = `700 46px ${FONT}`;
    context.fillStyle = '#e4ebff';
    for (const line of wrapWords(measure, star.title, width).slice(0, 2)) {
      context.fillText(line, MARGIN, y);
      y += 62;
    }
  }
  context.font = `500 34px ${FONT}`;
  context.fillStyle = 'rgba(213, 223, 255, 0.82)';
  for (const note of [made, formatWatchedDate(star.watchedDate), shared]) {
    if (note === '') continue;
    for (const line of wrapWords(measure, note, width).slice(0, 2)) {
      context.fillText(line, MARGIN, y);
      y += 52;
    }
  }
  drawRating(context, MARGIN, y + 14, star.rating);

  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}
