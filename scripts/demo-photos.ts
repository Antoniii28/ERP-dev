/**
 * Fotografías ORIGINALES de productos ficticios para la demostración.
 * Se dibujan como ilustraciones de estudio (SVG paramétrico: tipo de calzado + color) y se
 * rasterizan localmente con Chromium (Playwright). Sin marcas, logotipos ni recursos de terceros.
 * Licencia: generadas por el propio proyecto (mismas condiciones que el código de JAFORA).
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

export type ShoeKind = 'sneaker' | 'canvas' | 'platform' | 'running' | 'boot' | 'western' | 'chelsea' | 'heelboot' | 'oxford' | 'loafer' | 'sandal' | 'sportsandal' | 'flat' | 'school' | 'maryjane' | 'kids';
export type PhotoSpec = { key: string; kind: ShoeKind; color: string; accent?: string };

export const COLORS: Record<string, string> = {
  Negro: '#23262b',
  Blanco: '#eef0f2',
  Gris: '#8b9199',
  Marino: '#1f3150',
  Azul: '#2f6fd0',
  Rojo: '#c23a32',
  Rosa: '#e58fae',
  Verde: '#3f8a5a',
  Café: '#6b4028',
  Miel: '#b9772f',
  Arena: '#d9bf94',
  Beige: '#e2cfb2',
  Vino: '#6e1f2e',
  Morado: '#7b4bb3',
};
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const shade = (h: string, f: number) =>
  '#' +
  hex(h)
    .map((v) => Math.max(0, Math.min(255, Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f))))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('');

/** Ilustración 1200×900 (perfil lateral, puntera a la derecha). */
export const shoeSvg = ({ kind, color, accent }: PhotoSpec) => {
  const c = COLORS[color] ?? color;
  const light = shade(c, 0.28),
    dark = shade(c, -0.35),
    deep = shade(c, -0.55);
  const isLight = hex(c).reduce((a, b) => a + b, 0) > 560;
  const stitch = isLight ? shade(c, -0.25) : shade(c, 0.45);
  const acc = accent ?? (isLight ? '#2f6fd0' : '#f2f3f5');
  const soleWhite = '#f7f7f5',
    soleDark = '#2a2b2e',
    soleGum = '#b98a55';
  const parts: string[] = [];
  const up = (d: string) => `<path d="${d}" fill="url(#upper)" stroke="${deep}" stroke-width="3" stroke-linejoin="round"/>`;
  const p = (d: string, fill: string, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
  const stitchLine = (d: string) => `<path d="${d}" fill="none" stroke="${stitch}" stroke-width="3" stroke-dasharray="9 8" stroke-linecap="round" opacity=".8"/>`;
  const laces = (x0: number, y0: number, x1: number, y1: number, n: number, col = isLight ? '#fafafa' : '#e9e9e9') => {
    let s = '';
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const x = x0 + (x1 - x0) * t,
        y = y0 + (y1 - y0) * t;
      s += `<circle cx="${x - 14}" cy="${y + 12}" r="6" fill="${deep}"/><path d="M${x - 30} ${y + 2} L${x + 22} ${y + 22}" stroke="${col}" stroke-width="9" stroke-linecap="round"/><path d="M${x - 30} ${y + 2} L${x + 22} ${y + 22}" stroke="${shade(col, -0.2)}" stroke-width="2" stroke-linecap="round" opacity=".5"/>`;
    }
    return s;
  };
  switch (kind) {
    case 'sneaker':
    case 'canvas':
    case 'platform': {
      const lift = kind === 'platform' ? 40 : 0;
      const y = (v: number) => v - lift;
      parts.push(
        up(`M200 ${y(650)} L195 ${y(520)} C195 ${y(462)} 220 ${y(432)} 262 ${y(428)} C335 ${y(442)} 425 ${y(446)} 500 ${y(422)} C530 ${y(412)} 548 ${y(396)} 562 ${y(382)} L604 ${y(388)} C684 ${y(432)} 764 ${y(472)} 862 ${y(500)} C962 ${y(526)} 1022 ${y(562)} 1032 ${y(616)} L1034 ${y(650)} Z`),
        p(`M890 ${y(516)} C968 ${y(532)} 1024 ${y(568)} 1032 ${y(616)} L1034 ${y(650)} L872 ${y(650)} C862 ${y(602)} 866 ${y(552)} 890 ${y(516)} Z`, kind === 'canvas' ? soleWhite : light, `stroke="${deep}" stroke-width="2"`),
        p(`M197 ${y(470)} C214 ${y(444)} 246 ${y(432)} 272 ${y(432)} L276 ${y(606)} L198 ${y(606)} Z`, kind === 'canvas' ? dark : acc, 'opacity=".92"'),
        kind === 'canvas' ? '' : p(`M420 ${y(600)} C520 ${y(540)} 640 ${y(520)} 780 ${y(540)} C700 ${y(560)} 560 ${y(590)} 470 ${y(640)} Z`, acc, 'opacity=".85"'),
        stitchLine(`M276 ${y(470)} C380 ${y(480)} 470 ${y(470)} 560 ${y(420)}`),
        laces(612, y(398), 846, y(492), 6),
        p(`M180 ${y(650)} L1048 ${y(650)} C1054 ${y(688)} 1034 ${y(716)} 992 ${y(720)} L232 ${y(720) + lift} C196 ${y(720) + lift} 176 ${y(700) + lift} 180 ${y(650)} Z`, soleWhite, `stroke="#c9c9c4" stroke-width="2"`),
        lift ? p(`M184 ${y(700)} L1040 ${y(690)} L1030 700 L230 712 Z`, '#e6e6e2') : '',
        `<path d="M186 ${y(668)} L1046 ${y(668)}" stroke="${kind === 'canvas' ? '#c23a32' : '#d5d5d0'}" stroke-width="5"/>`,
        p('M222 712 L1000 712 L990 724 L232 724 Z', kind === 'canvas' ? soleGum : '#bdbdb7'),
      );
      break;
    }
    case 'running': {
      parts.push(
        up('M215 640 L205 530 C200 470 230 440 272 440 C340 458 420 455 500 430 C535 418 552 402 566 390 L610 396 C700 446 800 486 900 510 C985 530 1036 566 1040 612 L1036 640 Z'),
        p('M600 400 C700 452 800 490 900 512 C870 470 780 430 700 410 Z', light, 'opacity=".55"'),
        p('M360 620 C470 520 640 470 900 520 C760 520 600 560 430 650 Z', acc),
        p('M205 480 C222 452 250 442 280 444 L300 600 L212 610 Z', dark),
        laces(620, 404, 852, 498, 6),
        p('M190 640 C260 630 420 640 560 655 C700 668 900 650 1046 632 C1060 668 1040 704 990 712 C850 730 600 720 420 726 C300 730 220 726 196 700 C184 684 184 660 190 640 Z', soleWhite, 'stroke="#c9c9c4" stroke-width="2"'),
        `<path d="M220 690 C420 680 640 700 1010 680" stroke="${acc}" stroke-width="7" fill="none" opacity=".9"/>`,
        p('M230 716 C400 722 700 716 990 708 L980 726 C700 736 400 740 240 732 Z', '#3a3b3f'),
      );
      break;
    }
    case 'boot':
    case 'western': {
      const w = kind === 'western';
      parts.push(
        up(w ? 'M236 640 L226 250 C226 226 240 212 262 214 C330 226 420 200 520 186 C540 184 556 196 556 220 L566 440 C640 480 740 506 880 528 C990 546 1040 586 1044 626 L1040 640 Z' : 'M232 640 L226 262 C226 232 246 218 276 218 L520 218 C546 218 556 238 556 262 L562 432 C624 472 724 502 862 522 C964 538 1028 574 1032 622 L1032 640 Z'),
        w ? stitchLine('M262 300 C330 360 420 330 520 290 M262 380 C330 440 420 410 520 370 M600 470 C700 500 800 520 900 540') : stitchLine('M256 262 L536 262 M560 440 C640 480 760 508 880 526'),
        w ? '' : laces(574, 258, 600, 430, 6, '#d8b27a'),
        w ? p('M248 236 L540 206 L546 236 L250 264 Z', dark) : p('M880 528 C964 540 1030 576 1032 622 L1032 640 L860 640 C850 600 852 560 880 528 Z', dark, 'opacity=".55"'),
        p('M210 640 L1050 640 L1050 668 C1050 690 1036 700 1010 700 L420 700 L420 720 L220 720 Z', w ? '#5a3a24' : soleDark),
        p('M220 700 L420 700 L420 726 L224 726 Z', '#1b1c1e'),
        w ? '' : `<path d="M440 694 L1006 694" stroke="#555" stroke-width="6" stroke-dasharray="26 16"/>`,
      );
      break;
    }
    case 'chelsea':
    case 'heelboot': {
      const heel = kind === 'heelboot';
      parts.push(
        up(heel ? 'M262 600 L250 330 C250 306 266 292 290 292 L520 292 C544 292 556 308 556 330 L566 450 C650 500 760 540 880 566 C980 588 1036 616 1040 640 L1040 660 L560 660 C470 640 380 620 300 620 Z' : 'M236 640 L228 330 C228 304 246 290 272 290 L516 290 C540 290 552 306 552 330 L560 450 C640 494 744 520 870 540 C972 556 1030 590 1034 628 L1034 640 Z'),
        p(heel ? 'M420 300 L500 300 L510 470 L430 470 Z' : 'M410 292 L496 292 L506 470 C480 486 440 486 418 470 Z', dark, 'opacity=".8"'),
        p(heel ? 'M262 300 L262 260 L300 262 L298 300 Z' : 'M240 290 L240 248 L282 248 L282 292 Z', dark),
        stitchLine(heel ? 'M570 470 C660 520 780 556 900 578' : 'M566 466 C650 506 760 532 880 552'),
        heel ? p('M560 660 L1042 660 C1046 676 1030 690 1000 690 L600 690 C570 684 556 672 560 660 Z M262 600 L330 620 L320 720 L282 720 Z', soleDark) : p('M214 640 L1048 640 C1052 666 1034 690 1002 694 L400 694 L400 716 L222 716 Z', soleDark),
      );
      break;
    }
    case 'oxford':
    case 'loafer': {
      const loafer = kind === 'loafer';
      parts.push(
        up('M214 640 C206 566 228 524 270 512 C360 524 452 524 522 504 L604 492 C706 520 822 542 924 562 C994 578 1042 602 1046 630 L1046 648 L214 648 Z'),
        p('M232 520 C300 530 360 532 420 528 L410 640 L226 640 C216 600 218 556 232 520 Z', dark, 'opacity=".55"'),
        loafer
          ? p('M640 520 C720 528 800 540 860 552 C840 580 760 590 650 572 Z', dark) + p('M700 548 L790 556', 'none', `stroke="${light}" stroke-width="6"`) + stitchLine('M610 508 C700 498 820 520 900 556')
          : laces(640, 506, 760, 530, 4, deep) + stitchLine('M600 500 C640 560 700 600 760 620') + stitchLine('M900 560 C930 590 940 620 940 646'),
        p('M876 556 C960 568 1028 590 1040 616', 'none', `stroke="#ffffff" stroke-width="10" opacity=".35" stroke-linecap="round"`),
        p('M200 648 L1052 648 C1056 664 1040 672 1010 674 L340 672 L340 704 L206 704 Z', loafer ? '#4a2c1b' : '#1d1d1f'),
        p('M206 704 L340 704 L340 718 L210 718 Z', '#111'),
      );
      break;
    }
    case 'sandal':
    case 'sportsandal': {
      const sport = kind === 'sportsandal';
      parts.push(
        p('M190 640 C300 628 600 636 900 628 C990 626 1046 632 1050 652 C1052 672 1030 684 990 686 L240 690 C200 690 186 668 190 640 Z', sport ? soleDark : '#e8d6b8', `stroke="${sport ? '#111' : '#bfa47c'}" stroke-width="2"`),
        p('M196 660 C320 650 620 656 1046 652 L1044 672 C700 676 400 680 200 680 Z', sport ? '#45464a' : '#c9ae84'),
        `<path d="M700 636 C720 540 860 540 900 630" fill="none" stroke="${c}" stroke-width="${sport ? 44 : 30}" stroke-linecap="round"/>`,
        `<path d="M520 636 C540 520 700 500 760 610" fill="none" stroke="${c}" stroke-width="${sport ? 44 : 30}" stroke-linecap="round"/>`,
        `<path d="M250 640 C240 560 300 520 380 560 C420 580 450 610 470 636" fill="none" stroke="${c}" stroke-width="${sport ? 38 : 26}" stroke-linecap="round"/>`,
        sport ? p('M640 566 L700 590 L690 610 L630 588 Z', acc) : `<circle cx="300" cy="560" r="12" fill="#caa25a" stroke="${deep}" stroke-width="3"/>`,
      );
      break;
    }
    case 'flat':
    case 'maryjane':
    case 'school': {
      const strap = kind !== 'flat';
      const school = kind === 'school';
      parts.push(
        up(school ? 'M220 640 C212 560 236 510 282 498 C380 510 470 506 540 480 L600 476 C700 504 820 526 920 548 C992 566 1040 596 1044 628 L1044 644 L220 644 Z' : 'M224 640 C218 600 240 576 282 580 C450 596 600 590 700 560 C820 556 980 576 1032 616 L1036 644 L224 644 Z'),
        school ? laces(620, 488, 740, 516, 4, deep) + stitchLine('M590 482 C640 540 700 590 760 618') : '',
        strap && !school ? `<path d="M560 590 C580 520 640 500 690 520" fill="none" stroke="${dark}" stroke-width="24" stroke-linecap="round"/><rect x="600" y="500" width="30" height="26" rx="5" fill="#d9d9d9" stroke="#888"/>` : '',
        kind === 'flat' ? `<path d="M900 586 C930 560 960 560 960 590 C960 620 930 616 900 596 C870 616 840 620 840 590 C840 560 870 560 900 586 Z" fill="${dark}"/>` : '',
        p('M876 566 C960 576 1028 598 1040 620', 'none', 'stroke="#ffffff" stroke-width="9" opacity=".3" stroke-linecap="round"'),
        p(school ? 'M206 644 L1052 644 C1058 670 1040 686 1000 690 L240 694 C214 694 204 672 206 644 Z' : 'M214 644 L1044 644 C1048 660 1034 668 1006 670 L300 670 L300 690 L220 690 Z', school ? '#1c1c1e' : shade(c, -0.6)),
      );
      break;
    }
    case 'kids': {
      parts.push(
        up('M250 640 L242 500 C240 452 268 428 306 428 C380 444 450 440 520 416 L580 412 C660 450 760 486 860 514 C960 540 1016 580 1018 628 L1014 640 Z'),
        p('M860 514 C954 540 1014 580 1018 628 L1014 640 L840 640 C830 590 836 546 860 514 Z', light, `stroke="${deep}" stroke-width="2"`),
        `<rect x="560" y="440" width="230" height="46" rx="20" transform="rotate(22 560 440)" fill="${acc}" stroke="${deep}" stroke-width="3"/>`,
        `<rect x="520" y="510" width="230" height="46" rx="20" transform="rotate(22 520 510)" fill="${acc}" stroke="${deep}" stroke-width="3"/>`,
        `<circle cx="350" cy="540" r="34" fill="${light}" stroke="${deep}" stroke-width="3"/><path d="M335 540 L350 522 L365 540 L350 558 Z" fill="${acc}"/>`,
        p('M230 640 L1030 640 C1036 680 1014 706 970 710 L280 714 C244 714 226 690 230 640 Z', '#fafafa', 'stroke="#ccc" stroke-width="2"'),
        `<path d="M240 690 L1010 684" stroke="${acc}" stroke-width="10" stroke-linecap="round"/>`,
      );
      break;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900" width="100%" height="100%" preserveAspectRatio="xMidYMid slice">
  <defs>
    <radialGradient id="bg" cx="50%" cy="38%" r="75%"><stop offset="0" stop-color="#fbfaf8"/><stop offset="1" stop-color="#e4e1dc"/></radialGradient>
    <linearGradient id="upper" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${light}"/><stop offset=".55" stop-color="${c}"/><stop offset="1" stop-color="${dark}"/></linearGradient>
    <filter id="blur" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="18"/></filter>
  </defs>
  <rect width="1200" height="900" fill="url(#bg)"/>
  <rect y="690" width="1200" height="210" fill="#000" opacity=".03"/>
  <ellipse cx="620" cy="728" rx="460" ry="26" fill="#000" opacity=".28" filter="url(#blur)"/>
  <g transform="translate(600 460) scale(1.14) translate(-620 -500)">${parts.join('')}</g>
</svg>`;
};

/** Genera los JPEG (1200×900 y miniatura 400×300) que falten. Devuelve rutas por clave. */
export const ensureDemoPhotos = async (dir: string, specs: PhotoSpec[]) => {
  mkdirSync(dir, { recursive: true });
  const out = new Map<string, { full: string; thumb: string }>();
  const missing = specs.filter((s) => !existsSync(join(dir, s.key + '.jpg')) || !existsSync(join(dir, s.key + '-t.jpg')));
  if (missing.length) {
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      for (const spec of missing) {
        await page.setContent(`<html><body style="margin:0">${shoeSvg(spec)}</body></html>`);
        for (const [w, h, suffix, quality] of [
          [1200, 900, '', 86],
          [400, 300, '-t', 80],
        ] as const) {
          await page.setViewportSize({ width: w, height: h });
          writeFileSync(join(dir, spec.key + suffix + '.jpg'), await page.screenshot({ type: 'jpeg', quality, fullPage: false }));
        }
      }
    } finally {
      await browser.close();
    }
  }
  for (const s of specs) out.set(s.key, { full: join(dir, s.key + '.jpg'), thumb: join(dir, s.key + '-t.jpg') });
  return out;
};

// Vista previa manual: npx tsx scripts/demo-photos.ts <carpeta>
if (process.argv[1]?.endsWith('demo-photos.ts')) {
  const dir = process.argv[2] ?? '.qa-android/demo/photo-preview';
  const kinds: ShoeKind[] = ['sneaker', 'canvas', 'platform', 'running', 'boot', 'western', 'chelsea', 'heelboot', 'oxford', 'loafer', 'sandal', 'sportsandal', 'flat', 'school', 'maryjane', 'kids'];
  const colors = Object.keys(COLORS);
  await ensureDemoPhotos(
    dir,
    kinds.map((kind, i) => ({ key: kind, kind, color: colors[i % colors.length]! })),
  );
  console.warn('Vista previa en ' + dir);
}
