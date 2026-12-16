// Generates the original Shiba, bunny and cat stickers in public/stickers/*.svg
// Usage: node scripts/build-stickers.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STICKERS } from '../public/messageExtras.js';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'stickers');
const INK = '#4a2c1a';
const FUR = '#e9984a';
const CREAM = '#fff3df';
const stroke = (color = INK, width = 5) =>
  `fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"`;
const line = stroke();
const outline = `stroke="${INK}" stroke-width="5" stroke-linejoin="round"`;

const EYES = {
  open: `<g fill="${INK}"><circle cx="76" cy="90" r="7"/><circle cx="124" cy="90" r="7"/></g><g fill="#fff"><circle cx="78.500" cy="87.500" r="2.500"/><circle cx="126.500" cy="87.500" r="2.500"/></g>`,
  happy: `<path ${line} d="M67 93q9-12 18 0M115 93q9-12 18 0"/>`,
  closed: `<path ${line} d="M67 89q9 9 18 0M115 89q9 9 18 0"/>`,
  squeeze: `<path ${line} d="M68 83l14 8-14 8M132 83l-14 8 14 8"/>`,
  angry: `<path ${line} d="M64 77l20 8M136 77l-20 8"/><g fill="${INK}"><circle cx="77" cy="94" r="6.500"/><circle cx="123" cy="94" r="6.500"/></g>`,
  sad: `<path ${line} d="M66 84l16-7M134 84l-16-7"/><g fill="${INK}"><circle cx="77" cy="94" r="6.500"/><circle cx="123" cy="94" r="6.500"/></g>`,
  heart: `<g fill="#e8476a"><path d="M76 101c-18-11-11-24 0-16 11-8 18 5 0 16z"/><path d="M124 101c-18-11-11-24 0-16 11-8 18 5 0 16z"/></g>`,
  odd: `<circle cx="76" cy="90" r="10" fill="#fff" ${outline}/><circle cx="76" cy="90" r="3.500" fill="${INK}"/><circle cx="124" cy="91" r="5.500" fill="${INK}"/><path ${line} d="M114 75q10-7 19 0"/>`,
};
const MOUTHS = {
  smile: `<path ${line} d="M86 115q7 8 14 0q7 8 14 0"/>`,
  laugh: `<path d="M83 115h34q-2 21-17 21t-17-21z" fill="#a83244" ${outline}/><path d="M91 129q9-7 18 0-4 5-9 5t-9-5z" fill="#ff9aa8"/>`,
  sad: `<path ${line} d="M88 123q12-11 24 0"/>`,
  flat: `<path ${line} d="M90 119h20"/>`,
  wavy: `<path ${line} d="M84 120q5-7 10 0t10 0 11 0"/>`,
  small: `<ellipse cx="100" cy="120" rx="6" ry="7" fill="#a83244" ${outline}/>`,
};
const paw = (x, y, r = 0) =>
  `<g transform="translate(${x} ${y}) rotate(${r})"><ellipse rx="15" ry="18" fill="${CREAM}" ${outline}/><path ${stroke(INK, 3.5)} d="M-5-16v8M5-16v8"/></g>`;
const pawsDown = paw(80, 160) + paw(120, 160);
const heart = (x, y, s, c = '#ff6b88') =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="M0 12C-22-2-13-18 0-8 13-18 22-2 0 12z" fill="${c}"/>`;

const DESIGNS = {
  hi: { eyes: 'happy', mouth: 'laugh', paws: paw(80, 160) + paw(166, 112, 22), extra: `<path ${stroke('#f2b134')} d="M184 84l7-7M190 102l9-2"/>` },
  ok: { eyes: 'open', mouth: 'smile', paws: pawsDown, extra: `<circle cx="164" cy="128" r="21" fill="#2fae73" ${outline}/><path d="M154 128l8 8 13-15" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>` },
  thanks: { eyes: 'closed', mouth: 'smile', paws: paw(91, 152, 14) + paw(109, 152, -14), extra: heart(168, 52, 0.9) + heart(30, 66, 0.65) },
  haha: { eyes: 'squeeze', mouth: 'laugh', paws: pawsDown, extra: `<g fill="#6cc5f0"><path d="M50 88q-14 5-11 14 7 7 12-2z"/><path d="M150 88q14 5 11 14-7 7-12-2z"/></g>` },
  love: { eyes: 'heart', mouth: 'smile', paws: pawsDown, extra: heart(100, 154, 1.7, '#e8476a') + heart(172, 48, 0.8) + heart(28, 56, 0.8) },
  cheer: { eyes: 'open', mouth: 'laugh', paws: paw(32, 124, -20) + paw(168, 124, 20), extra: `<path d="M50 63q50-19 100 0l-2 13q-48-18-96 0z" fill="#fff" ${outline}/><circle cx="100" cy="61" r="6" fill="#d93a3a"/>` },
  what: { eyes: 'odd', mouth: 'small', paws: pawsDown, extra: `<path d="M162 48q0-14 13-14t13 13q0 8-8 12-5 3-5 10" fill="none" stroke="#4c7be0" stroke-width="8" stroke-linecap="round"/><circle cx="175" cy="83" r="5" fill="#4c7be0"/>` },
  cry: { eyes: 'sad', mouth: 'wavy', paws: pawsDown, extra: `<g fill="#6cc5f0"><path d="M70 104h12v30q-6 9-12 0z"/><path d="M118 104h12v30q-6 9-12 0z"/></g>` },
  angry: { eyes: 'angry', mouth: 'sad', paws: pawsDown, extra: `<path d="M167 36q0 11-11 11M177 36q0 11 11 11M167 68q0-11-11-11M177 68q0-11 11-11" fill="none" stroke="#d93a3a" stroke-width="5" stroke-linecap="round"/>` },
  sorry: { eyes: 'sad', mouth: 'flat', paws: paw(91, 154, 14) + paw(109, 154, -14), extra: `<path d="M158 62q-12 17 0 21 12-4 0-21z" fill="#6cc5f0"/>` },
  busy: { eyes: 'open', mouth: 'flat', paws: '', extra: `<g ${stroke(INK, 4)}><circle cx="76" cy="90" r="16"/><circle cx="124" cy="90" r="16"/><path d="M92 88q8-5 16 0"/></g><path d="M52 136h96l7 38H45z" fill="#8fa3bd" ${outline}/><circle cx="100" cy="155" r="6" fill="#fff"/>` },
  night: { eyes: 'closed', mouth: 'small', paws: pawsDown, extra: `<path d="M44 66Q70 12 140 32q26 8 34 38-14-12-26-11 4 5 4 12-54-22-108-5z" fill="#5a6fc0" ${outline}/><circle cx="175" cy="76" r="9" fill="#fff" ${outline}/><path d="M172 96h14l-14 16h14" fill="none" stroke="#5a6fc0" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>` },
};

const caption = (label) =>
  `<text x="100" y="208" text-anchor="middle" font-family="'Microsoft JhengHei','PingFang TC','Noto Sans TC','Noto Sans CJK TC',sans-serif" font-size="30" font-weight="900" fill="${INK}" stroke="#fff" stroke-width="8" stroke-linejoin="round" paint-order="stroke">${label}</text>`;

// --- Bunny pack: a lilac lop-eared rabbit in a Hakka floral shirt ---
const LILAC = '#b7a3dc';
const LILAC_DARK = '#8f78bd';
const LILAC_LIGHT = '#efe7fb';
const bPaw = (x, y, r = 0) =>
  `<g transform="translate(${x} ${y}) rotate(${r})"><ellipse rx="14" ry="17" fill="${LILAC}" ${outline}/><path ${stroke(INK, 3.5)} d="M-5-15v7M5-15v7"/></g>`;
const bEye = (x, look, lid) =>
  `<circle cx="${x}" cy="86" r="14" fill="#fff" ${outline}/><circle cx="${x + look}" cy="90" r="5" fill="${INK}"/>` +
  (lid ? `<path d="M${x - 14} 86a14 14 0 0 1 28 0z" fill="${LILAC_DARK}" ${outline}/>` : '');
const brows = (l, r) => `<path ${stroke(INK, 7)} d="${l}${r}"/>`;
const B_EYES = {
  lazy: bEye(77, 0, true) + bEye(123, 0, true) + brows('M62 64h26', 'M112 64h26'),
  side: bEye(77, 7, true) + bEye(123, 7, true) + brows('M62 65l26-3', 'M112 56q14-7 26 3'),
  wide: bEye(77, 0, false) + bEye(123, 0, false) + brows('M62 62q12-9 24-5', 'M138 62q-12-9-24-5'),
  mad: bEye(77, 2, false) + bEye(123, -2, false) + brows('M60 62l28 11', 'M140 62l-28 11'),
  laugh: `<path ${line} d="M66 78l20 9-20 9M134 78l-20 9 20 9"/>` + brows('M62 62q12-7 24-3', 'M138 62q-12-7-24-3'),
  smug: `<path ${line} d="M64 90q12-14 25 0M111 90q12-14 25 0"/>` + brows('M62 68q12-9 25-4', 'M138 68q-12-9-25-4'),
  closed: `<path ${line} d="M64 86h25M111 86h25"/>` + brows('M62 68h26', 'M112 68h26'),
  shades: `<path d="M56 76h88l-5 20q-16 9-30 0l-5-10h-8l-5 10q-14 9-30 0z" fill="#26222f" ${outline}/><path ${stroke('#fff', 3)} d="M68 84l8 8M118 84l8 8"/>`,
};
const teeth = (y) =>
  `<path d="M91 ${y}h18v12q-4 4-9 0-5 4-9 0z" fill="#fff" ${stroke(INK, 3.5).replace('fill="none" ', '')}/><path ${stroke(INK, 3)} d="M100 ${y}v11"/>`;
const B_MOUTHS = {
  smirk: teeth(116) + `<path ${line} d="M80 115q22 5 42-9"/>`,
  flat: `<path ${line} d="M84 119h32"/>`,
  laugh: `<path d="M78 112h44q-1 25-22 25t-22-25z" fill="#8e2a45" ${outline}/>` + teeth(113),
  tongue: `<path d="M98 116h17v10q-8 11-17 0z" fill="#ff8fa3" ${outline}/><path ${line} d="M80 114q20 6 40 0"/>`,
  shout: `<path d="M84 127q-4-14 16-14t16 14-16 11-16-11z" fill="#8e2a45" ${outline}/>`,
};
const flower = (x, y, c) =>
  `<g fill="${c}" transform="translate(${x} ${y})"><circle cy="-6" r="5"/><circle cx="6" cy="-1" r="5"/><circle cx="4" cy="6" r="5"/><circle cx="-4" cy="6" r="5"/><circle cx="-6" cy="-1" r="5"/><circle r="3.5" fill="#ffd54a"/></g>`;
const bDown = bPaw(76, 160) + bPaw(124, 160);

const BUNNY_DESIGNS = {
  'bunny-hello': { eyes: 'side', mouth: 'smirk', paws: bPaw(76, 160) + bPaw(170, 124, 24), extra: `<path ${stroke('#f2b134')} d="M187 96l6-8M192 112l8-2"/>` },
  'bunny-lol': { eyes: 'laugh', mouth: 'laugh', paws: bPaw(80, 162, 30) + bPaw(120, 162, -30), extra: `<g fill="#6cc5f0"><path d="M52 92q-15 5-12 15 8 7 13-3z"/><path d="M148 92q15 5 12 15-8 7-13-3z"/></g>` },
  'bunny-nope': { eyes: 'closed', mouth: 'flat', paws: bDown, extra: `<circle cx="100" cy="158" r="21" fill="#d93a3a" ${outline}/><path ${stroke('#fff', 7)} d="M92 150l16 16M108 150l-16 16"/>` },
  'bunny-whatever': { eyes: 'lazy', mouth: 'flat', paws: bDown, extra: `<g fill="#fff"><circle cx="158" cy="46" r="5"/><circle cx="173" cy="46" r="5"/><circle cx="188" cy="46" r="5"/></g>` },
  'bunny-notmine': { eyes: 'side', mouth: 'tongue', paws: bPaw(28, 140, -55) + bPaw(172, 140, 55), extra: '' },
  'bunny-youdo': { eyes: 'shades', mouth: 'smirk', paws: bPaw(76, 160) + bPaw(168, 146, 75), extra: `<path ${stroke('#f2b134')} d="M188 128l7-5M191 146h8M188 163l7 5"/>` },
  'bunny-trash': { eyes: 'smug', mouth: 'smirk', paws: '', extra: `<path d="M50 146h100l-8 36H58z" fill="#8fa3bd" ${outline}/><path d="M43 138h114v11H43z" fill="#b4c3d6" ${outline}/><path ${stroke(INK, 4)} d="M78 157l3 18M100 157v18M122 157l-3 18"/>` + bPaw(66, 141) + bPaw(134, 141) },
  'bunny-run': { eyes: 'wide', mouth: 'shout', paws: bPaw(50, 150, -50) + bPaw(152, 146, 50), pose: 'rotate(10 100 120)', extra: `<path ${stroke('#9fb4d0')} d="M6 92h24M2 112h22M6 168h28"/><path d="M176 54q-12 17 0 21 12-4 0-21z" fill="#6cc5f0"/>` },
  'bunny-flat': { eyes: 'closed', mouth: 'tongue', paws: bDown, pose: 'translate(4 188) rotate(-90) scale(.86)', extra: `<path ${stroke('#7fa1e8')} d="M150 34h16l-16 18h16M176 16h11l-11 13h11"/>` },
  'bunny-bluff': { eyes: 'lazy', mouth: 'smirk', paws: '', extra: `<g fill="#fff3c4" ${outline}><circle cx="84" cy="142" r="10"/><circle cx="116" cy="142" r="10"/><circle cx="100" cy="137" r="11"/></g><path d="M68 146h64l-7 37H75z" fill="#fff" ${outline}/><path d="M80 149h11l2 31h-9zM109 149h11l-4 31h-9z" fill="#d93a3a"/>` + bPaw(64, 164) + bPaw(136, 164) },
  'bunny-right': { eyes: 'smug', mouth: 'flat', paws: bPaw(89, 156, 18) + bPaw(111, 156, -18), extra: `<path ${stroke('#f2b134')} d="M60 140l-10-6M58 156H46M140 140l10-6M142 156h12"/>` },
  'bunny-pay': { eyes: 'mad', mouth: 'shout', paws: bPaw(76, 160) + bPaw(164, 152, 60), extra: `<circle cx="172" cy="112" r="20" fill="#ffd54a" ${outline}/><path ${stroke(INK, 4)} d="M180 104q-8-6-14-1t6 9 5 10-14 0M172 97v30"/>` },
};

function renderBunny({ id, label }) {
  const d = BUNNY_DESIGNS[id];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 220" width="200" height="220" role="img" aria-label="嘴砲兔貼圖：${label}">
<g transform="${d.pose || 'translate(0 0)'}">
<path d="M56 180q-6-54 44-54t44 54z" fill="#d8344f" ${outline}/>
${flower(74, 148, '#ffb3c4')}${flower(127, 146, '#fff')}${flower(101, 168, '#ffb3c4')}
<path d="M84 128l16 17 16-17z" fill="${LILAC_LIGHT}" ${outline}/>
<path d="M66 60Q46 8 64 5q22 2 26 46z" fill="${LILAC}" ${outline}/>
<path d="M69 46q-9-28-3-31 10 4 13 29z" fill="#f4a9bd"/>
<path d="M132 52q44-16 50 22 4 32-12 34-13-2-12-25-6-15-26-9z" fill="${LILAC_DARK}" ${outline}/>
<path d="M100 44c39 0 58 20 58 48 0 31-25 46-58 46s-58-15-58-46c0-28 19-48 58-48z" fill="${LILAC}" ${outline}/>
<ellipse cx="100" cy="115" rx="35" ry="20" fill="${LILAC_LIGHT}"/>
<g fill="#f58fae" opacity=".55"><ellipse cx="56" cy="108" rx="8" ry="5"/><ellipse cx="144" cy="108" rx="8" ry="5"/></g>
${B_EYES[d.eyes]}
<path d="M93 99h14l-7 8z" fill="#e8678a" ${stroke(INK, 3).replace('fill="none" ', '')}/>
${B_MOUTHS[d.mouth]}
${d.paws}
</g>
${d.extra}
${caption(label)}
</svg>
`;
}

// --- Cat pack: a burnt-out slate tuxedo cat in an office shirt and tie ---
const SLATE = '#6f7f99';
const SLATE_DARK = '#4f5d75';
const cPaw = (x, y, r = 0) =>
  `<g transform="translate(${x} ${y}) rotate(${r})"><ellipse rx="14" ry="17" fill="#fff" ${outline}/><path ${stroke(INK, 3.5)} d="M-5-15v7M5-15v7"/></g>`;
const cEye = (x, { look = 0, lid = false, pupil = 6 } = {}) =>
  `<ellipse cx="${x}" cy="86" rx="16" ry="14" fill="#ffe27a" ${outline}/><ellipse cx="${x + look}" cy="${lid ? 91 : 86}" rx="${pupil * 0.7}" ry="${pupil}" fill="${INK}"/>` +
  (lid ? `<path d="M${x - 16} 87a16 14 0 0 1 32 0z" fill="${SLATE_DARK}" ${outline}/>` : '');
const eyeBags = `<path ${stroke(SLATE_DARK, 3.5)} d="M62 106q9 5 18 2M138 106q-9 5-18 2"/>`;
const C_EYES = {
  tired: cEye(72, { lid: true }) + cEye(128, { lid: true }) + eyeBags,
  side: cEye(72, { look: 8 }) + cEye(128, { look: 8 }),
  sideLid: cEye(72, { look: -7, lid: true }) + cEye(128, { look: -7, lid: true }) + eyeBags,
  round: cEye(72, { pupil: 11 }) + cEye(128, { pupil: 11 }) + `<g fill="#fff"><circle cx="75" cy="81" r="3"/><circle cx="131" cy="81" r="3"/></g>`,
  shock: cEye(72, { pupil: 3 }) + cEye(128, { pupil: 3 }),
  happy: `<path ${line} d="M58 92q14-18 28 0M114 92q14-18 28 0"/>`,
  dead: `<path ${stroke(INK, 6)} d="M62 78l18 18M80 78l-18 18M120 78l18 18M138 78l-18 18"/>`,
  cry: `<path ${line} d="M58 86q14 12 28 0M114 86q14 12 28 0"/><path d="M65 96h14v36q-7 9-14 0zM121 96h14v36q-7 9-14 0z" fill="#6cc5f0"/>`,
  wink: cEye(72, { pupil: 9 }) + `<path ${line} d="M114 90q14-14 28 0"/>`,
};
const C_MOUTHS = {
  cat: `<path ${line} d="M84 112q8 9 16 0 8 9 16 0"/>`,
  flat: `<path ${line} d="M88 117h24"/>`,
  sad: `<path ${line} d="M86 121q14-11 28 0"/>`,
  open: `<path d="M83 112h34q0 22-17 22t-17-22z" fill="#8e2a45" ${outline}/><path d="M87 114l4 7 4-7zM105 114l4 7 4-7z" fill="#fff"/>`,
  scream: `<ellipse cx="100" cy="122" rx="12" ry="15" fill="#8e2a45" ${outline}/>`,
  tongue: `<path d="M100 117h14v10q-7 10-14 0z" fill="#ff8fa3" ${outline}/><path ${line} d="M86 116h30"/>`,
};
const cDown = cPaw(74, 162) + cPaw(126, 162);

const CAT_DESIGNS = {
  'cat-nowork': { eyes: 'tired', mouth: 'flat', paws: '', pose: 'translate(0 24)', extra: `<path d="M14 160h172v24H14z" fill="#a9744a" ${outline}/>` + cPaw(38, 154, -80) + cPaw(162, 154, 80) + `<path ${stroke('#9fb4d0')} d="M88 34q-8-8 0-15t0-14M112 34q-8-8 0-15t0-14"/>` },
  'cat-salary': { eyes: 'round', mouth: 'sad', paws: '', extra: `<path d="M62 152h76q-4 30-22 32H84q-18-2-22-32z" fill="#4c9bd6" ${outline}/><ellipse cx="100" cy="152" rx="38" ry="9" fill="#2f6f9f" ${outline}/>` + cPaw(58, 160, 14) + cPaw(142, 160, -14) },
  'cat-offwork': { eyes: 'happy', mouth: 'open', paws: cPaw(46, 136, -45) + cPaw(152, 156, 30), pose: 'rotate(9 100 120)', extra: `<path ${stroke('#9fb4d0')} d="M4 84h24M2 108h18M6 172h30"/><path d="M152 158v-9h20v9" ${stroke(INK, 5)}/><path d="M138 158h48v28h-48z" fill="#a9744a" ${outline}/><path ${stroke('#ffd54a', 5)} d="M162 168v7"/>` },
  'cat-seen': { eyes: 'sideLid', mouth: 'flat', paws: cPaw(74, 162), extra: `<g transform="rotate(10 152 146)"><path d="M134 114h36v62h-36z" fill="#26222f" ${outline}/><path d="M139 122h26v44h-26z" fill="#8fd3a8"/><path d="M143 128h14v8h-14zM147 142h14v8h-14z" fill="#fff"/></g>` + cPaw(146, 168, -20) },
  'cat-dead': { eyes: 'dead', mouth: 'tongue', paws: cDown, pose: 'translate(4 188) rotate(-90) scale(.84)', extra: `<path d="M152 66q-4-42 18-42t18 42q-5-7-9 0-5-7-9 0-5-7-9 0-5-7-9 0z" fill="#fff" ${stroke(INK, 4).replace('fill="none" ', '')}/><g fill="${INK}"><circle cx="164" cy="43" r="3"/><circle cx="176" cy="43" r="3"/></g>` },
  'cat-what': { eyes: 'shock', mouth: 'scream', paws: cPaw(44, 138, -14) + cPaw(156, 138, 14), extra: `<path ${stroke('#ffd54a', 6)} d="M100 22V6M76 26l-7-14M124 26l7-14"/>` },
  'cat-nono': { eyes: 'tired', mouth: 'sad', paws: cPaw(74, 162) + cPaw(168, 128, 12), extra: `<path ${stroke('#f2b134')} d="M146 112q-5 12 0 24M190 112q5 12 0 24"/>` },
  'cat-hard': { eyes: 'cry', mouth: 'sad', paws: cPaw(40, 66, 24) + cPaw(160, 66, -24), extra: '' },
  'cat-eat': { eyes: 'happy', mouth: 'open', paws: '', extra: `<path d="M72 42l-5-31 19 13 14-20 14 20 19-13-5 31z" fill="#ffd54a" ${outline}/><path d="M64 154q4-24 36-24t36 24z" fill="#fff" ${outline}/><path d="M60 153h80q-4 31-26 32H86q-22-1-26-32z" fill="#d8344f" ${outline}/><path ${stroke('#a9744a', 5)} d="M120 138l38-34M128 143l40-30"/>` + cPaw(58, 166, 14) + cPaw(144, 162, -14) },
  'cat-boss': { eyes: 'side', mouth: 'flat', paws: '', extra: `<path d="M50 134h100l8 50H42z" fill="#b4c3d6" ${outline}/><circle cx="100" cy="158" r="7" fill="#fff"/>` + cPaw(46, 170) + cPaw(154, 170) + `<path d="M172 54q-12 17 0 21 12-4 0-21z" fill="#6cc5f0"/>` },
  'cat-friday': { eyes: 'happy', mouth: 'open', paws: cPaw(32, 126, -22) + cPaw(168, 126, 22), extra: `<path d="M78 46L102 4l20 42q-22 8-44 0z" fill="#e8678a" ${outline}/><path ${stroke('#ffd54a', 5)} d="M90 32l22 6"/><circle cx="102" cy="6" r="6" fill="#ffd54a"/><g fill="#6cc5f0"><circle cx="22" cy="46" r="5"/><circle cx="180" cy="84" r="5"/></g><g fill="#ffd54a"><circle cx="38" cy="22" r="5"/><circle cx="172" cy="28" r="5"/></g><g fill="#7ed6a0"><circle cx="14" cy="82" r="5"/><circle cx="150" cy="12" r="5"/></g>` },
  'cat-great': { eyes: 'wink', mouth: 'cat', paws: cPaw(74, 162), extra: `<path d="M150 138v-24q0-10 8-10t8 10v14h12q8 0 7 8l-4 22q-2 7-9 7h-22z" fill="#fff" ${outline}/><path ${stroke(INK, 3.5)} d="M168 140h14M167 152h13"/><path ${stroke('#f2b134')} d="M180 96l7-8M186 110l9-3"/>` },
};

function renderCat({ id, label }) {
  const d = CAT_DESIGNS[id];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 220" width="200" height="220" role="img" aria-label="社畜貓貼圖：${label}">
<g transform="${d.pose || 'translate(0 0)'}">
<path d="M56 182q-5-54 44-54t44 54z" fill="#dce8f5" ${outline}/>
<path d="M92 136h16l-3 10 8 26-13 10-13-10 8-26z" fill="#3f74c9" ${stroke(INK, 4).replace('fill="none" ', '')}/>
<path d="M42 78L38 24q24 4 42 24zM158 78l4-54-14 9-3 8-8-4q-10 5-17 11z" fill="${SLATE}" ${outline}/>
<path d="M50 58l-2-22q12 4 20 14zM148 58l1-14-12 6z" fill="#f4a9bd"/>
<path d="M100 42c42 0 66 20 66 49 0 31-28 45-66 45s-66-14-66-45c0-29 24-49 66-49z" fill="${SLATE}" ${outline}/>
<path d="M100 62q7 28 22 38 20 8 17 23-16 10-39 10t-39-10q-3-15 17-23 15-10 22-38z" fill="#fff"/>
<path ${stroke(SLATE_DARK, 6)} d="M86 50v9M100 48v9M114 50v9"/>
<path ${stroke(INK, 3.5)} d="M44 108l-24-5M45 117l-23 5M156 108l24-5M155 117l23 5"/>
${C_EYES[d.eyes]}
<path d="M93 101h14l-7 8z" fill="#e8678a" ${stroke(INK, 3).replace('fill="none" ', '')}/>
${C_MOUTHS[d.mouth]}
${d.paws}
</g>
${d.extra}
${caption(label)}
</svg>
`;
}

function renderShiba({ id, label }) {
  const d = DESIGNS[id];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 220" width="200" height="220" role="img" aria-label="柴柴貼圖：${label}">
<path d="M58 178q-8-52 42-52t42 52z" fill="${FUR}" ${outline}/>
<path d="M78 178q-2-38 22-38t22 38z" fill="${CREAM}"/>
<path d="M46 76L49 24q27 5 40 27zM154 76l-3-52q-27 5-40 27z" fill="${FUR}" ${outline}/>
<path d="M57 58l2-21q12 4 18 14zM143 58l-2-21q-12 4-18 14z" fill="#7d4527"/>
<path d="M100 42c38 0 61 23 61 54 0 30-27 46-61 46s-61-16-61-46c0-31 23-54 61-54z" fill="${FUR}" ${outline}/>
<path d="M42 102c12-8 26-5 34 3 6-10 15-13 24-13s18 3 24 13c8-8 22-11 34-3-3 24-27 37.500-58 37.500S45 126 42 102z" fill="${CREAM}"/>
<g fill="${CREAM}"><ellipse cx="80" cy="70" rx="8" ry="5"/><ellipse cx="120" cy="70" rx="8" ry="5"/></g>
<g fill="#ff9f8f" opacity=".6"><ellipse cx="57" cy="113" rx="9" ry="6"/><ellipse cx="143" cy="113" rx="9" ry="6"/></g>
${EYES[d.eyes]}
<path d="M91 102q9-5 18 0-2 9-9 10-7-1-9-10z" fill="${INK}"/>
${MOUTHS[d.mouth]}
${d.paws}
${d.extra}
${caption(label)}
</svg>
`;
}

fs.mkdirSync(OUT, { recursive: true });
STICKERS.forEach((s) => {
  const render = BUNNY_DESIGNS[s.id] ? renderBunny : CAT_DESIGNS[s.id] ? renderCat : renderShiba;
  fs.writeFileSync(path.join(OUT, `${s.id}.svg`), render(s));
});
console.log(`Wrote ${STICKERS.length} stickers to ${OUT}`);
