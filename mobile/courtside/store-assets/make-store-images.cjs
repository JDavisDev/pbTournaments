// Store images from the app screenshots: App Store frames (1206 x 2622, the
// 6.3-inch iPhone size; a headline over the app's screen), the Google Play icon (512) and feature
// graphic (1024 x 500).
const sharp = require(process.argv[2]);
const path = require('path');
const dir = process.argv[3];
const out = path.join(dir, 'final');
require('fs').mkdirSync(path.join(out, 'app-store'), { recursive: true });
require('fs').mkdirSync(path.join(out, 'google-play'), { recursive: true });

const BG = '#111111';
const FONT = 'Helvetica Neue, Helvetica, Arial, sans-serif';
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/'/g, '&#8217;');
const GREEN = '#43b97a';
// The mark (the H and the bracket, 76 x 37.2) and the wordmark (460 x 35.8), in
// outline as web/src/components/Logo.tsx draws them, so no fonts are needed.
const MARK = { letter: 'M14.26 37.20L-0.05 37.20L7.83 0.05L22.19 0.05L19.39 13.17L27.81 13.17L30.62 0.05L44.98 0.05L37.04 37.20L22.73 37.20L25.49 24.08L17.06 24.08L14.26 37.20Z', bracket: 'M51 0H66V15.6H75V21.6H66V37.2H51V31.2H60V6H51Z' };
const WORD = {
  hyper: 'M13.73 35.80L-0.05 35.80L7.54 0.02L21.37 0.02L18.67 12.66L26.78 12.66L29.48 0.02L43.32 0.02L35.67 35.80L21.89 35.80L24.54 23.16L16.43 23.16L13.73 35.80ZM65.16 35.80L51.32 35.80L53.77 24.46L45.81 0.02L59.64 0.02L62.82 12.66L63.08 12.66L71.81 0.02L85.96 0.02L67.65 24.46L65.16 35.80ZM94.95 35.80L81.17 35.80L88.76 0.02L109.36 0.02Q113.62 0.02 115.99 0.83Q118.35 1.64 119.29 3.25Q120.22 4.86 120.22 7.36L120.22 7.36Q120.22 8.60 120.04 10.09Q119.86 11.57 119.50 13.23L119.50 13.23Q118.98 15.73 118.17 17.86Q117.36 19.99 115.86 21.55Q114.35 23.11 111.72 23.97Q109.10 24.83 104.88 24.83L104.88 24.83L97.34 24.83L94.95 35.80ZM100.72 9.02L99.22 15.88L101.09 15.88Q102.44 15.88 103.27 15.78Q104.10 15.68 104.57 15.34Q105.04 15.00 105.30 14.32Q105.56 13.65 105.77 12.50L105.77 12.50Q105.87 11.98 105.95 11.49Q106.03 11.00 106.03 10.63L106.03 10.63Q106.03 9.85 105.69 9.51Q105.35 9.18 104.62 9.10Q103.90 9.02 102.60 9.02L102.60 9.02L100.72 9.02ZM149.14 35.80L118.30 35.80L125.89 0.02L156.78 0.02L154.80 9.28L137.70 9.28L136.86 13.23L150.90 13.23L148.98 22.23L134.94 22.23L134.00 26.54L151.16 26.54L149.14 35.80ZM168.22 35.80L154.44 35.80L162.03 0.02L182.99 0.02Q187.41 0.02 189.88 0.83Q192.35 1.64 193.36 3.22Q194.38 4.81 194.38 7.20L194.38 7.20Q194.38 7.98 194.30 8.92Q194.22 9.85 194.04 10.87Q193.86 11.88 193.54 13.02L193.54 13.02Q193.13 14.79 192.69 16.25Q192.24 17.70 191.59 18.87Q190.94 20.04 189.80 20.95Q188.66 21.86 186.84 22.54L186.84 22.54L189.44 35.80L175.50 35.80L174.04 23.84Q173.78 23.84 173.47 23.84Q173.16 23.84 172.90 23.84L172.90 23.84L170.82 23.84L168.22 35.80ZM173.94 9.07L172.59 15.36L175.24 15.36Q176.54 15.36 177.35 15.29Q178.15 15.21 178.62 14.90Q179.09 14.58 179.37 13.96Q179.66 13.34 179.87 12.24L179.87 12.24Q179.97 11.72 180.08 11.26Q180.18 10.79 180.18 10.48L180.18 10.48Q180.18 9.85 179.87 9.57Q179.56 9.28 178.78 9.18Q178.00 9.07 176.54 9.07L176.54 9.07L173.94 9.07Z',
  bracket: 'M209.4 0H224.4V14.9H233.4V20.9H224.4V35.8H209.4V29.8H218.4V6H209.4Z',
  tournaments: 'M256.95 25.60L254.77 25.60L254.77 12.11L249.49 12.11L249.49 10.20L262.23 10.20L262.23 12.11L256.95 12.11L256.95 25.60ZM274.61 25.78L274.61 25.78Q272.85 25.78 271.34 25.18Q269.84 24.59 268.74 23.52Q267.64 22.45 267.02 21.02Q266.41 19.59 266.41 17.90L266.41 17.90Q266.41 16.21 267.02 14.78Q267.64 13.35 268.74 12.28Q269.84 11.21 271.33 10.62Q272.83 10.02 274.61 10.02L274.61 10.02Q276.37 10.02 277.86 10.61Q279.34 11.19 280.45 12.26Q281.56 13.32 282.17 14.75Q282.77 16.18 282.77 17.90L282.77 17.90Q282.77 19.62 282.17 21.05Q281.56 22.48 280.45 23.54Q279.34 24.61 277.86 25.19Q276.37 25.78 274.61 25.78ZM274.61 23.82L274.61 23.82Q275.89 23.82 276.98 23.38Q278.07 22.94 278.87 22.14Q279.67 21.33 280.12 20.25Q280.57 19.18 280.57 17.90L280.57 17.90Q280.57 16.62 280.12 15.55Q279.67 14.47 278.87 13.67Q278.07 12.86 276.98 12.42Q275.89 11.98 274.61 11.98L274.61 11.98Q273.31 11.98 272.22 12.42Q271.14 12.86 270.32 13.67Q269.51 14.47 269.06 15.55Q268.61 16.62 268.61 17.90L268.61 17.90Q268.61 19.18 269.06 20.25Q269.51 21.33 270.32 22.14Q271.14 22.94 272.22 23.38Q273.31 23.82 274.61 23.82ZM295.55 25.78L295.55 25.78Q292.52 25.78 290.78 24.04Q289.04 22.30 289.04 18.96L289.04 18.96L289.04 10.20L291.24 10.20L291.24 18.87Q291.24 21.44 292.38 22.63Q293.51 23.82 295.58 23.82L295.58 23.82Q297.67 23.82 298.80 22.63Q299.93 21.44 299.93 18.87L299.93 18.87L299.93 10.20L302.07 10.20L302.07 18.96Q302.07 22.30 300.34 24.04Q298.61 25.78 295.55 25.78ZM311.81 25.60L309.61 25.60L309.61 10.20L315.62 10.20Q318.61 10.20 320.33 11.62Q322.04 13.04 322.04 15.57L322.04 15.57Q322.04 17.24 321.27 18.44Q320.50 19.64 319.07 20.28Q317.64 20.91 315.62 20.91L315.62 20.91L310.82 20.91L311.81 19.90L311.81 25.60ZM322.31 25.60L319.91 25.60L315.99 20.01L318.35 20.01L322.31 25.60ZM311.81 11.01L311.81 20.12L310.82 19.04L315.55 19.04Q317.66 19.04 318.75 18.13Q319.84 17.22 319.84 15.57L319.84 15.57Q319.84 13.92 318.75 13.02Q317.66 12.11 315.55 12.11L315.55 12.11L310.82 12.11L311.81 11.01ZM330.84 25.60L328.64 25.60L328.64 10.20L330.44 10.20L340.63 22.85L339.68 22.85L339.68 10.20L341.88 10.20L341.88 25.60L340.08 25.60L329.89 12.95L330.84 12.95L330.84 25.60ZM349.47 25.60L347.21 25.60L354.18 10.20L356.36 10.20L363.36 25.60L361.05 25.60L354.82 11.43L355.70 11.43L349.47 25.60ZM360.08 21.75L350.18 21.75L350.77 19.99L359.44 19.99L360.08 21.75ZM370.79 25.60L368.68 25.60L368.68 10.20L370.48 10.20L377.39 21.84L376.42 21.84L383.24 10.20L385.05 10.20L385.07 25.60L382.96 25.60L382.94 13.52L383.44 13.52L377.37 23.73L376.36 23.73L370.24 13.52L370.79 13.52L370.79 25.60ZM403.90 25.60L392.72 25.60L392.72 10.20L403.59 10.20L403.59 12.11L394.92 12.11L394.92 23.69L403.90 23.69L403.90 25.60ZM402.65 18.71L394.73 18.71L394.73 16.84L402.65 16.84L402.65 18.71ZM412.70 25.60L410.50 25.60L410.50 10.20L412.30 10.20L422.49 22.85L421.54 22.85L421.54 10.20L423.74 10.20L423.74 25.60L421.94 25.60L411.75 12.95L412.70 12.95L412.70 25.60ZM436.63 25.60L434.46 25.60L434.46 12.11L429.18 12.11L429.18 10.20L441.91 10.20L441.91 12.11L436.63 12.11L436.63 25.60ZM451.84 25.78L451.84 25.78Q450.08 25.78 448.47 25.24Q446.86 24.70 445.94 23.84L445.94 23.84L446.75 22.12Q447.63 22.89 449.00 23.40Q450.36 23.91 451.84 23.91L451.84 23.91Q453.18 23.91 454.01 23.60Q454.85 23.29 455.25 22.75Q455.64 22.21 455.64 21.53L455.64 21.53Q455.64 20.74 455.13 20.25Q454.61 19.77 453.78 19.47Q452.96 19.18 451.97 18.96Q450.98 18.74 449.98 18.44Q448.98 18.14 448.15 17.68Q447.33 17.22 446.82 16.44Q446.31 15.66 446.31 14.42L446.31 14.42Q446.31 13.24 446.94 12.24Q447.57 11.23 448.88 10.63Q450.19 10.02 452.21 10.02L452.21 10.02Q453.55 10.02 454.87 10.38Q456.19 10.73 457.16 11.39L457.16 11.39L456.43 13.15Q455.44 12.49 454.34 12.19Q453.24 11.89 452.21 11.89L452.21 11.89Q450.91 11.89 450.08 12.22Q449.24 12.55 448.86 13.10Q448.47 13.65 448.47 14.34L448.47 14.34Q448.47 15.15 448.99 15.63Q449.50 16.12 450.33 16.40Q451.15 16.69 452.14 16.92Q453.13 17.15 454.14 17.44Q455.14 17.72 455.96 18.19Q456.79 18.65 457.29 19.42Q457.80 20.19 457.80 21.40L457.80 21.40Q457.80 22.56 457.16 23.57Q456.52 24.57 455.19 25.17Q453.86 25.78 451.84 25.78Z',
};
const mark = (x, y, width) => {
  const s = width / 76;
  return `<g transform="translate(${x} ${y}) scale(${s})"><path d="${MARK.letter}" fill="#fff"/><path d="${MARK.bracket}" fill="${GREEN}"/></g>`;
};
const wordmark = (x, y, width) => {
  const s = width / 460;
  return `<g transform="translate(${x} ${y}) scale(${s})"><path d="${WORD.hyper}" fill="#fff"/><path d="${WORD.bracket}" fill="${GREEN}"/><path d="${WORD.tournaments}" fill="#fff"/></g>`;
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
  await sharp(Buffer.from(`<svg width="512" height="512" xmlns="http://www.w3.org/2000/svg"><rect width="512" height="512" fill="${BG}"/>${mark(102.4, 256 - (37.2 * 307.2) / 76 / 2, 307.2)}</svg>`))
    .png()
    .toFile(path.join(out, 'google-play', 'icon-512.png'));

  // Google Play feature graphic: 1024 x 500.
  await sharp(
    Buffer.from(`<svg width="1024" height="500" xmlns="http://www.w3.org/2000/svg">
      <rect width="1024" height="500" fill="${BG}"/>
      ${wordmark(92, 170, 640)}
      <text x="92" y="300" font-family="${FONT}" font-weight="400" font-size="34" fill="#d4d4d4">Your matches, courts and scores</text>
      <text x="92" y="346" font-family="${FONT}" font-weight="400" font-size="34" fill="#d4d4d4">on tournament day.</text>
    </svg>`),
  )
    .removeAlpha()
    .png()
    .toFile(path.join(out, 'google-play', 'feature-graphic-1024x500.png'));
  console.log('done');
})();
