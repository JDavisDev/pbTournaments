// Store images from the app screenshots: App Store frames (1206 x 2622, the
// 6.3-inch iPhone size; a headline over the app's screen), the Google Play icon (512) and feature
// graphic (1024 x 500).
const sharp = require(process.argv[2]);
const path = require('path');
const dir = process.argv[3];
const out = path.join(dir, 'final');
require('fs').mkdirSync(path.join(out, 'app-store'), { recursive: true });
require('fs').mkdirSync(path.join(out, 'google-play'), { recursive: true });

const BG = '#0F2A20';
const FONT = 'Helvetica Neue, Helvetica, Arial, sans-serif';
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/'/g, '&#8217;');
const mark = (x, y, width, fill = '#fff') => {
  const s = width / 192;
  return `<g transform="translate(${x} ${y}) scale(${s})" fill="${fill}"><circle cx="21" cy="65" r="21"/><polygon points="90,0 148,0 101,120 43,120"/><circle cx="171" cy="65" r="21"/></g>`;
};

// Order on the store, with each one's headline (two lines).
const shots = [
  ['matches', ['Know your court the', 'moment you’re called']],
  ['live', ['Every court and who’s', 'up next, live']],
  ['tournament', ['Check in and follow', 'the whole day']],
  ['division', ['Standings and results', 'as they happen']],
  ['tournaments', ['Find a tournament', 'near you']],
  ['welcome', ['Sign in with a code.', 'No password needed.']],
];

(async () => {
  // Laid out at 1320 wide, then scaled to the 6.3-inch size.
  const W = 1206;
  const H = 2622;
  const k = W / 1320;
  const px = (n) => Math.round(n * k);
  const shotW = px(1180);
  const radius = px(56);
  for (const [i, [name, lines]] of shots.entries()) {
    // The app's screen without the phone's status bar and gesture handle.
    const src = sharp(path.join(dir, 'tall', `${name}.png`));
    const meta = await src.metadata();
    const top = 140;
    const bottom = 70;
    const cropped = await src.extract({ left: 0, top, width: meta.width, height: meta.height - top - bottom }).resize({ width: shotW }).png().toBuffer();
    const { height: shotH } = await sharp(cropped).metadata();
    const rounded = await sharp(cropped)
      .composite([{ input: Buffer.from(`<svg width="${shotW}" height="${shotH}"><rect width="${shotW}" height="${shotH}" rx="${radius}" fill="#fff"/></svg>`), blend: 'dest-in' }])
      .png()
      .toBuffer();
    const y = H - shotH - px(100);
    const x = (W - shotW) / 2;
    const caption = `<svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
      <rect width="${W}" height="${H}" fill="#F3F4F2"/>
      ${lines.map((l, n) => `<text x="${W / 2}" y="${px(250 + n * 104)}" text-anchor="middle" font-family="${FONT}" font-weight="700" font-size="${px(86)}" fill="#111111">${esc(l)}</text>`).join('')}
      <rect x="${x - 1.5}" y="${y - 1.5}" width="${shotW + 3}" height="${shotH + 3}" rx="${radius + 1.5}" fill="none" stroke="#DADDD8" stroke-width="3"/>
    </svg>`;
    await sharp(Buffer.from(caption))
      .composite([{ input: rounded, left: x, top: y }])
      .flatten({ background: '#F3F4F2' })
      .removeAlpha()
      .png()
      .toFile(path.join(out, 'app-store', `${i + 1}-${name}.png`));
  }

  // Google Play: the phone screenshots as captured (1080 x 1920).
  for (const [i, [name]] of shots.entries()) {
    await sharp(path.join(dir, 'play', `${name}.png`)).flatten({ background: '#ffffff' }).png().toFile(path.join(out, 'google-play', `${i + 1}-${name}.png`));
  }

  // Google Play icon: 512 square, no transparency (Play rounds it).
  await sharp(Buffer.from(`<svg width="512" height="512" xmlns="http://www.w3.org/2000/svg"><rect width="512" height="512" fill="${BG}"/>${mark(96, 256 - 50, 320)}</svg>`))
    .png()
    .toFile(path.join(out, 'google-play', 'icon-512.png'));

  // Google Play feature graphic: 1024 x 500.
  await sharp(
    Buffer.from(`<svg width="1024" height="500" xmlns="http://www.w3.org/2000/svg">
      <rect width="1024" height="500" fill="${BG}"/>
      ${mark(92, 190, 200)}
      <text x="360" y="222" font-family="${FONT}" font-weight="700" font-size="62" fill="#ffffff">Courtside</text>
      <text x="360" y="292" font-family="${FONT}" font-weight="400" font-size="34" fill="#cfe3d7">Your matches, courts and scores</text>
      <text x="360" y="338" font-family="${FONT}" font-weight="400" font-size="34" fill="#cfe3d7">on tournament day.</text>
    </svg>`),
  )
    .removeAlpha()
    .png()
    .toFile(path.join(out, 'google-play', 'feature-graphic-1024x500.png'));
  console.log('done');
})();
