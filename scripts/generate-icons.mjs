import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const publicDir = path.join(root, 'public');
const iconsDir = path.join(publicDir, 'icons');
const knightSvgPath = path.join(root, 'src', 'assets', 'pieces', 'magic', 'wN.svg');

await mkdir(iconsDir, { recursive: true });

const knightSource = await readFile(knightSvgPath);

function backgroundSvg({ size, rounded = true, ringRadius = 0.36 }) {
  const r = size / 2;
  const ring = size * ringRadius;
  const radius = rounded ? size * 0.22 : size * 0.07;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <defs>
      <radialGradient id="bg" cx="34%" cy="22%" r="95%">
        <stop offset="0" stop-color="#52366f"/>
        <stop offset="0.5" stop-color="#231631"/>
        <stop offset="1" stop-color="#0c0814"/>
      </radialGradient>
      <radialGradient id="halo" cx="50%" cy="50%" r="50%">
        <stop offset="0" stop-color="#ffd98b" stop-opacity="0.62"/>
        <stop offset="0.55" stop-color="#b982ff" stop-opacity="0.28"/>
        <stop offset="1" stop-color="#7df2b5" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#ffe6a8"/>
        <stop offset="0.5" stop-color="#e9b85e"/>
        <stop offset="1" stop-color="#9b6a2c"/>
      </linearGradient>
      <filter id="blur"><feGaussianBlur stdDeviation="${size * 0.035}"/></filter>
    </defs>
    <rect x="0" y="0" width="${size}" height="${size}" rx="${radius}" fill="url(#bg)"/>
    ${rounded ? `<rect x="${size * 0.012}" y="${size * 0.012}" width="${size * 0.976}" height="${size * 0.976}" rx="${radius * 0.9}" fill="none" stroke="#f0c36a" stroke-opacity="0.55" stroke-width="${size * 0.008}"/>` : ''}
    <circle cx="${r}" cy="${r}" r="${ring * 1.22}" fill="url(#halo)" filter="url(#blur)"/>
    <circle cx="${r}" cy="${r}" r="${ring}" fill="none" stroke="url(#gold)" stroke-width="${Math.max(1, size * 0.007)}" stroke-opacity="0.62"/>
    <circle cx="${r}" cy="${r}" r="${ring * 1.1}" fill="none" stroke="#b58cff" stroke-opacity="0.38" stroke-width="${Math.max(1, size * 0.004)}" stroke-dasharray="${size * 0.008} ${size * 0.03}"/>
    <g fill="#ffe8b0">
      <path d="M ${r * 1.62} ${r * 0.35} l ${size * 0.018} ${size * 0.052} l ${size * 0.052} ${size * 0.018} l -${size * 0.052} ${size * 0.018} l -${size * 0.018} ${size * 0.052} l -${size * 0.018} -${size * 0.052} l -${size * 0.052} -${size * 0.018} l ${size * 0.052} -${size * 0.018} z" opacity="0.92"/>
      <circle cx="${r * 0.42}" cy="${r * 0.6}" r="${size * 0.012}" opacity="0.8"/>
      <circle cx="${r * 1.58}" cy="${r * 1.35}" r="${size * 0.008}" opacity="0.75"/>
      <circle cx="${r * 0.55}" cy="${r * 1.5}" r="${size * 0.006}" opacity="0.65"/>
    </g>
  </svg>`;
}

async function renderIcon({ size, rounded, ringRadius, pieceScale, fileName, pieceOffsetY = 0 }) {
  const background = await sharp(Buffer.from(backgroundSvg({ size, rounded, ringRadius })))
    .png()
    .toBuffer();
  const pieceSize = Math.round(size * pieceScale);
  const piece = await sharp(knightSource)
    .resize(pieceSize, pieceSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  const left = Math.round((size - pieceSize) / 2);
  const top = Math.round((size - pieceSize) / 2 + pieceOffsetY);
  const output = await sharp(background)
    .composite([{ input: piece, left, top }])
    .png()
    .toBuffer();
  await writeFile(path.join(publicDir, fileName), output);
  console.log(`✓ ${fileName} (${size}×${size})`);
}

await renderIcon({ size: 192, rounded: true, ringRadius: 0.37, pieceScale: 0.66, fileName: 'icons/icon-192.png' });
await renderIcon({ size: 512, rounded: true, ringRadius: 0.37, pieceScale: 0.66, fileName: 'icons/icon-512.png' });
await renderIcon({
  size: 512,
  rounded: false,
  ringRadius: 0.3,
  pieceScale: 0.48,
  fileName: 'icons/icon-maskable-512.png',
});
await renderIcon({ size: 180, rounded: false, ringRadius: 0.35, pieceScale: 0.62, fileName: 'apple-touch-icon.png' });
await renderIcon({ size: 64, rounded: true, ringRadius: 0.38, pieceScale: 0.68, fileName: 'favicon.png' });
await renderIcon({ size: 32, rounded: true, ringRadius: 0.39, pieceScale: 0.7, fileName: 'favicon-32.png' });

// Экран запуска для iPhone 13/14 (390×844 @3x).
const splashWidth = 1170;
const splashHeight = 2532;
const splashBackground = `<svg xmlns="http://www.w3.org/2000/svg" width="${splashWidth}" height="${splashHeight}" viewBox="0 0 ${splashWidth} ${splashHeight}">
  <defs>
    <radialGradient id="bg" cx="50%" cy="38%" r="80%">
      <stop offset="0" stop-color="#3a2454"/>
      <stop offset="0.45" stop-color="#1a1128"/>
      <stop offset="1" stop-color="#0b0712"/>
    </radialGradient>
    <radialGradient id="glow1" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#f0c36a" stop-opacity="0.35"/>
      <stop offset="1" stop-color="#f0c36a" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow2" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#8f5cff" stop-opacity="0.3"/>
      <stop offset="1" stop-color="#8f5cff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${splashWidth}" height="${splashHeight}" fill="url(#bg)"/>
  <circle cx="150" cy="480" r="480" fill="url(#glow2)"/>
  <circle cx="1020" cy="1900" r="520" fill="url(#glow1)"/>
  <circle cx="585" cy="1040" r="420" fill="url(#glow1)" opacity="0.8"/>
  <circle cx="585" cy="1040" r="345" fill="none" stroke="#e9b85e" stroke-opacity="0.35" stroke-width="4"/>
  <circle cx="585" cy="1040" r="395" fill="none" stroke="#b58cff" stroke-opacity="0.25" stroke-width="3" stroke-dasharray="10 34"/>
</svg>`;
const splashBackgroundPng = await sharp(Buffer.from(splashBackground)).png().toBuffer();
const splashKnightSize = 520;
const splashKnight = await sharp(knightSource)
  .resize(splashKnightSize, splashKnightSize, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png()
  .toBuffer();
const splashText = `<svg xmlns="http://www.w3.org/2000/svg" width="${splashWidth}" height="${splashHeight}" viewBox="0 0 ${splashWidth} ${splashHeight}">
  <text x="585" y="1640" text-anchor="middle" fill="#f6ecd9" font-family="Georgia, 'Times New Roman', serif" font-size="92" font-weight="700" letter-spacing="2">Волшебные шахматы</text>
  <text x="585" y="1730" text-anchor="middle" fill="#c6b4cc" font-family="Arial, sans-serif" font-size="38" letter-spacing="4">МАГИЯ · СТРАТЕГИЯ · ВОЛШЕБСТВО</text>
</svg>`;
const splashTextPng = await sharp(Buffer.from(splashText)).png().toBuffer();
await sharp(splashBackgroundPng)
  .composite([
    { input: splashKnight, left: Math.round((splashWidth - splashKnightSize) / 2), top: 780 },
    { input: splashTextPng, left: 0, top: 0 },
  ])
  .png()
  .toFile(path.join(iconsDir, 'splash-1170x2532.png'));
console.log('✓ icons/splash-1170x2532.png');

// ---------------------------------------------------------------------------
// Обложка для соцсетей (Open Graph) 1200×630
// ---------------------------------------------------------------------------
const ogWidth = 1200;
const ogHeight = 630;
const magicPiecesDir = path.join(root, 'src', 'assets', 'pieces', 'magic');

async function piecePng(name, px) {
  const source = await readFile(path.join(magicPiecesDir, `${name}.svg`));
  return sharp(source)
    .resize(px, px, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
}

const ogBackground = `<svg xmlns="http://www.w3.org/2000/svg" width="${ogWidth}" height="${ogHeight}" viewBox="0 0 ${ogWidth} ${ogHeight}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#261536"/>
      <stop offset="0.5" stop-color="#170f25"/>
      <stop offset="1" stop-color="#0c0814"/>
    </linearGradient>
    <radialGradient id="glow1" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#f0c36a" stop-opacity="0.35"/>
      <stop offset="1" stop-color="#f0c36a" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glow2" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="#8f5cff" stop-opacity="0.42"/>
      <stop offset="1" stop-color="#8f5cff" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ffe6a8"/>
      <stop offset="1" stop-color="#d39d47"/>
    </linearGradient>
  </defs>
  <rect width="${ogWidth}" height="${ogHeight}" fill="url(#bg)"/>
  <circle cx="120" cy="560" r="420" fill="url(#glow2)"/>
  <circle cx="1030" cy="310" r="400" fill="url(#glow1)"/>
  <circle cx="950" cy="315" r="270" fill="none" stroke="#e9b85e" stroke-opacity="0.28" stroke-width="3"/>
  <circle cx="950" cy="315" r="310" fill="none" stroke="#b58cff" stroke-opacity="0.22" stroke-width="2" stroke-dasharray="7 26"/>
  <text x="76" y="178" fill="#f6ecd9" font-family="Georgia, 'Times New Roman', serif" font-size="82" font-weight="700">Волшебные</text>
  <text x="76" y="286" fill="url(#gold)" font-family="Georgia, 'Times New Roman', serif" font-size="112" font-weight="700">шахматы</text>
  <text x="82" y="350" fill="#cbb8d6" font-family="Arial, sans-serif" font-size="27">Магия, стратегия и немного волшебства</text>
  <g font-family="Arial, sans-serif" font-size="24" font-weight="700" fill="#f6e7c9">
    <rect x="80" y="396" width="188" height="52" rx="26" fill="#f0c36a" fill-opacity="0.14" stroke="#f0c36a" stroke-opacity="0.5" stroke-width="2"/>
    <text x="174" y="430" text-anchor="middle">Игра с ботом</text>
    <rect x="280" y="396" width="220" height="52" rx="26" fill="#f0c36a" fill-opacity="0.14" stroke="#f0c36a" stroke-opacity="0.5" stroke-width="2"/>
    <text x="390" y="430" text-anchor="middle">Онлайн с другом</text>
    <rect x="512" y="396" width="122" height="52" rx="26" fill="#f0c36a" fill-opacity="0.14" stroke="#f0c36a" stroke-opacity="0.5" stroke-width="2"/>
    <text x="573" y="430" text-anchor="middle">4 темы</text>
  </g>
  <text x="82" y="560" fill="#9b8aa8" font-family="Arial, sans-serif" font-size="22" letter-spacing="1.5">PWA · ОФЛАЙН-ИГРА С БОТОМ · IPHONE И ПК</text>
</svg>`;
const ogBackgroundPng = await sharp(Buffer.from(ogBackground)).png().toBuffer();

const cell = 96;
const frame = 16;
const boardSize = cell * 4 + frame * 2;
const boardSquares = [
  ['#cbbd9f', '#5c4468', '#cbbd9f', '#5c4468'],
  ['#5c4468', '#cbbd9f', '#5c4468', '#cbbd9f'],
  ['#cbbd9f', '#5c4468', '#cbbd9f', '#5c4468'],
  ['#5c4468', '#cbbd9f', '#5c4468', '#cbbd9f'],
];
let boardRects = '';
for (let r = 0; r < 4; r++) {
  for (let c = 0; c < 4; c++) {
    boardRects += `<rect x="${frame + c * cell}" y="${frame + r * cell}" width="${cell}" height="${cell}" fill="${boardSquares[r][c]}"/>`;
  }
}
const boardFrameSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${boardSize}" height="${boardSize}" viewBox="0 0 ${boardSize} ${boardSize}">
  <defs>
    <linearGradient id="frame" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#3a2723"/>
      <stop offset="0.3" stop-color="#8c6635"/>
      <stop offset="0.55" stop-color="#d1a45e"/>
      <stop offset="0.78" stop-color="#4a3028"/>
      <stop offset="1" stop-color="#21151c"/>
    </linearGradient>
    <filter id="shadow"><feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#000" flood-opacity="0.65"/></filter>
  </defs>
  <rect x="0" y="0" width="${boardSize}" height="${boardSize}" rx="22" fill="url(#frame)" filter="url(#shadow)"/>
  <rect x="${frame - 4}" y="${frame - 4}" width="${cell * 4 + 8}" height="${cell * 4 + 8}" rx="8" fill="#2b1c22" stroke="#f0c36a" stroke-opacity="0.45" stroke-width="2"/>
  <g>${boardRects}</g>
</svg>`;
const boardBase = await sharp(Buffer.from(boardFrameSvg)).png().toBuffer();
const layout = [
  ['bR', 'bN', 'bQ', 'bK'],
  ['bP', 'bP', 'bP', 'bP'],
  ['wP', 'wP', 'wP', 'wP'],
  ['wR', 'wN', 'wQ', 'wK'],
];
const pieceSize = 82;
const boardComposites = [];
for (let r = 0; r < 4; r++) {
  for (let c = 0; c < 4; c++) {
    const name = layout[r][c];
    const image = await piecePng(name, pieceSize);
    boardComposites.push({
      input: image,
      left: frame + c * cell + (cell - pieceSize) / 2,
      top: frame + r * cell + (cell - pieceSize) / 2,
    });
  }
}
const boardWithPieces = await sharp(boardBase).composite(boardComposites).png().toBuffer();
const rotatedBoard = await sharp(boardWithPieces)
  .rotate(7, { background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png()
  .toBuffer();
const rotatedMeta = await sharp(rotatedBoard).metadata();
const boardLeft = 738;
const boardTop = Math.round((ogHeight - (rotatedMeta.height ?? boardSize)) / 2);

await sharp(ogBackgroundPng)
  .composite([{ input: rotatedBoard, left: boardLeft, top: boardTop }])
  .png()
  .toFile(path.join(publicDir, 'og-image.png'));
console.log('✓ og-image.png (1200×630)');
