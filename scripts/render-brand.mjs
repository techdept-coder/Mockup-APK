// Renders the launcher icons and the splash from the web mockup's own hair drawing, in Spark's white with the gold
// star, on the midnight indigo of the opening screen. Run it again after the drawing changes: pnpm render:brand
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from 'playwright-core';
import ts from 'typescript';

const here = dirname(fileURLToPath(import.meta.url));
const res = join(here, '../android/app/src/main/res');
const source = await readFile(join(here, '../src/lib/stellaHair.ts'), 'utf8');
const hair = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;

const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

/**
 * Each picture is a square of `px` pixels. `logo` is the S's box as a share of it. `night` fills it with the opening
 * screen's background, `round` clips it to a circle, and `clear` leaves it see-through for an adaptive icon's front.
 */
const pictures = [];
for (const [density, scale] of Object.entries(DENSITIES)) {
  const dir = join(res, `mipmap-${density}`);
  pictures.push({ file: join(dir, 'ic_launcher.png'), px: 48 * scale, logo: 0.62, night: true, corner: 0.18 });
  pictures.push({ file: join(dir, 'ic_launcher_round.png'), px: 48 * scale, logo: 0.6, night: true, round: true });
  // The adaptive icon's safe zone is the middle 66 of its 108.
  pictures.push({ file: join(dir, 'ic_launcher_foreground.png'), px: 108 * scale, logo: 0.5, clear: true });
  pictures.push({ file: join(dir, 'ic_launcher_background.png'), px: 108 * scale, logo: 0, night: true });
}
// Android puts the splash icon on the night colour itself and shows the middle two thirds of it.
pictures.push({ file: join(res, 'drawable-nodpi/splash.png'), px: 960, logo: 0.5, clear: true });

const page = `<!doctype html><script type="module">
${hair}
window.render = ({ px, logo, night, round, corner }) => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = px;
  const ctx = canvas.getContext('2d');
  if (round || corner) {
    ctx.beginPath();
    if (round) ctx.arc(px / 2, px / 2, px / 2, 0, Math.PI * 2);
    else ctx.roundRect(0, 0, px, px, px * corner);
    ctx.clip();
  }
  if (night) {
    const glow = ctx.createRadialGradient(px / 2, px * 0.46, 0, px / 2, px * 0.46, px * 0.75);
    [[0, '#2a279c'], [0.18, '#272492'], [0.4, '#1f1d7e'], [0.64, '#151563'], [0.86, '#0d0e49'], [1, '#0a0b3d']].forEach(([at, color]) => glow.addColorStop(at, color));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, px, px);
  }
  if (logo) {
    const size = px * logo;
    const mark = { x: (px - size) / 2, y: (px - size) / 2, size };
    // The drawing thins its strands for small sizes, so it is drawn at a steady size and scaled.
    // It also clears its canvas, so it gets one of its own.
    const draw = createHair({ still: true, tail: false });
    const unit = Math.max(120, size) / size;
    const layer = document.createElement('canvas');
    layer.width = layer.height = Math.round(px * unit);
    draw(layer.getContext('2d'), { width: px * unit, height: px * unit, mark: { x: mark.x * unit, y: mark.y * unit, size: size * unit }, look: WHITE }, { formed: 1, level: 0, phase: 'muted', elapsed: 0 });
    ctx.drawImage(layer, 0, 0, px, px);
    ctx.save();
    ctx.translate(mark.x, mark.y);
    ctx.scale(size / 100, size / 100);
    const gold = ctx.createLinearGradient(38, 0, 65, 0);
    STAR_GOLD.forEach((color, i) => gold.addColorStop(i / (STAR_GOLD.length - 1), color));
    ctx.fillStyle = gold;
    ctx.fill(new Path2D(STAR_PATH));
    ctx.restore();
  }
  return canvas.toDataURL('image/png');
};
window.ready = true;
</script>`;

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, channel: process.env.CHROME_PATH ? undefined : 'chrome' });
const tab = await browser.newPage();
await tab.setContent(page);
await tab.waitForFunction(() => window.ready);
for (const picture of pictures) {
  const url = await tab.evaluate((options) => window.render(options), picture);
  await mkdir(dirname(picture.file), { recursive: true });
  await writeFile(picture.file, Buffer.from(url.split(',')[1], 'base64'));
}
await browser.close();
console.log(`Wrote ${pictures.length} pictures to ${res}`);
