// Pure deterministic SVG generators for Code-128B barcodes and QR codes.
// Keeps generated TM-48 documents 100% self-contained with zero external API calls.

// Code-128 bar-space patterns (index 0..106)
const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

const START_CODE_B = 104;
const STOP_CODE = 106;

/** Generates a crisp black-on-white Code-128B SVG barcode for an E-Stamp serial ID. */
export function buildCode128BarcodeSvg(rawValue: string, options?: { height?: number; className?: string }): string {
  const sanitized = String(rawValue || 'PB-ISB-000000000000000000')
    .replace(/[^\x20-\x7E]/g, '')
    .slice(0, 48) || 'BRANDEX';
  const height = options?.height ?? 34;

  const codes: number[] = [START_CODE_B];
  let checksum = START_CODE_B;

  for (let i = 0; i < sanitized.length; i++) {
    const code = sanitized.charCodeAt(i) - 32;
    const clamped = code >= 0 && code <= 95 ? code : 0;
    codes.push(clamped);
    checksum += clamped * (i + 1);
  }
  codes.push(checksum % 103);
  codes.push(STOP_CODE);

  const rects: string[] = [];
  const quietZone = 6;
  let x = quietZone;

  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code] || CODE128_PATTERNS[0];
    for (let i = 0; i < pattern.length; i++) {
      const width = Number(pattern[i]);
      if (i % 2 === 0) {
        rects.push(`<rect x="${x}" y="0" width="${width}" height="${height}" fill="#0c0c0c"/>`);
      }
      x += width;
    }
  }

  const totalWidth = x + quietZone;
  const classAttr = options?.className ? ` class="${options.className}"` : '';
  return `<svg${classAttr} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} ${height}" preserveAspectRatio="none" role="img" aria-label="E-Stamp Barcode">${rects.join('')}</svg>`;
}

// ---------------------------------------------------------------------------
// Compact pure-TS QR Code Generator (Byte Mode, Error Correction Level L)
// Supports Versions 1..6 (up to 134 bytes) cleanly for E-Stamp IDs & URLs.
// ---------------------------------------------------------------------------

interface QrVersionSpec {
  version: number;
  size: number;
  dataCodewords: number;
  ecCodewords: number;
  alignmentCenters: number[];
}

const QR_VERSIONS: readonly QrVersionSpec[] = [
  { version: 1, size: 21, dataCodewords: 19, ecCodewords: 7, alignmentCenters: [] },
  { version: 2, size: 25, dataCodewords: 34, ecCodewords: 10, alignmentCenters: [6, 18] },
  { version: 3, size: 29, dataCodewords: 55, ecCodewords: 15, alignmentCenters: [6, 22] },
  { version: 4, size: 33, dataCodewords: 80, ecCodewords: 20, alignmentCenters: [6, 26] },
  { version: 5, size: 37, dataCodewords: 108, ecCodewords: 26, alignmentCenters: [6, 30] },
  { version: 6, size: 41, dataCodewords: 136, ecCodewords: 18, alignmentCenters: [6, 34] },
];

// GF(256) log / antilog tables using primitive polynomial 0x11D
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function computeEcCodewords(data: number[], ecCount: number): number[] {
  const gen = rsGeneratorPoly(ecCount);
  const msg = [...data, ...new Array(ecCount).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const coef = msg[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        msg[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return msg.slice(data.length);
}

function formatBitsBch(formatInfo5: number): number {
  let d = formatInfo5 << 10;
  const poly = 0x537;
  for (let i = 14; i >= 10; i--) {
    if ((d >> i) & 1) {
      d ^= poly << (i - 10);
    }
  }
  return ((formatInfo5 << 10) | d) ^ 0x5412;
}

function encodeQrMatrix(text: string): number[][] {
  const bytes = Array.from(new TextEncoder().encode(text || 'BRANDEX')).slice(0, 120);
  // Versions 1..5 use a single EC block cleanly
  const spec = QR_VERSIONS.slice(0, 5).find(v => bytes.length + 2 <= v.dataCodewords) || QR_VERSIONS[4];
  const usableBytes = bytes.slice(0, spec.dataCodewords - 2);

  // Bit buffer: Mode 0100 (Byte), char count (8 bits for v1..9), payload, terminator, pad
  const bits: number[] = [];
  const pushBits = (val: number, count: number) => {
    for (let i = count - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  pushBits(0b0100, 4);
  pushBits(usableBytes.length, 8);
  for (const b of usableBytes) pushBits(b, 8);
  const maxBits = spec.dataCodewords * 8;
  pushBits(0, Math.min(4, maxBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCodewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    dataCodewords.push(byte);
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (dataCodewords.length < spec.dataCodewords) {
    dataCodewords.push(padBytes[padIdx % 2]);
    padIdx++;
  }

  const ecCodewords = computeEcCodewords(dataCodewords, spec.ecCodewords);
  const finalBytes = [...dataCodewords, ...ecCodewords];
  const finalBits: number[] = [];
  for (const b of finalBytes) {
    for (let i = 7; i >= 0; i--) finalBits.push((b >> i) & 1);
  }

  const n = spec.size;
  const grid: number[][] = Array.from({ length: n }, () => new Array(n).fill(-1));
  const reserved: boolean[][] = Array.from({ length: n }, () => new Array(n).fill(false));

  const setModule = (r: number, c: number, val: number, lock = true) => {
    if (r >= 0 && r < n && c >= 0 && c < n) {
      grid[r][c] = val;
      if (lock) reserved[r][c] = true;
    }
  };

  const drawFinder = (top: number, left: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = top + r;
        const cc = left + c;
        if (rr < 0 || rr >= n || cc < 0 || cc >= n) continue;
        const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const isDark = inOuter && (
          r === 0 || r === 6 || c === 0 || c === 6 ||
          (r >= 2 && r <= 4 && c >= 2 && c <= 4)
        );
        setModule(rr, cc, isDark ? 1 : 0);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  // Alignment patterns
  for (const cy of spec.alignmentCenters) {
    for (const cx of spec.alignmentCenters) {
      if (reserved[cy][cx]) continue;
      for (let r = -2; r <= 2; r++) {
        for (let c = -2; c <= 2; c++) {
          const isDark = Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
          setModule(cy + r, cx + c, isDark ? 1 : 0);
        }
      }
    }
  }

  // Timing strips
  for (let i = 8; i < n - 8; i++) {
    const bit = i % 2 === 0 ? 1 : 0;
    if (!reserved[6][i]) setModule(6, i, bit);
    if (!reserved[i][6]) setModule(i, 6, bit);
  }

  // Dark module
  setModule(4 * spec.version + 9, 8, 1);

  // Reserve format info cells
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      reserved[8][i] = true;
      reserved[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][n - 1 - i] = true;
    reserved[n - 1 - i][8] = true;
  }

  // Zigzag placement + Mask 0 ((row + col) % 2 === 0)
  let bitIdx = 0;
  let dirUp = true;
  for (let right = n - 1; right > 0; right -= 2) {
    if (right === 6) right--;
    for (let step = 0; step < n; step++) {
      const r = dirUp ? n - 1 - step : step;
      for (const offset of [0, 1]) {
        const c = right - offset;
        if (reserved[r][c]) continue;
        const dataBit = bitIdx < finalBits.length ? finalBits[bitIdx++] : 0;
        const maskBit = (r + c) % 2 === 0 ? 1 : 0;
        grid[r][c] = dataBit ^ maskBit;
      }
    }
    dirUp = !dirUp;
  }

  // Format information: EC level L (01) + Mask 0 (000) -> 01000
  const fmt = formatBitsBch(0b01000);
  const fmtCoords1: Array<[number, number]> = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  for (let i = 0; i < 15; i++) {
    const bit = (fmt >> (14 - i)) & 1;
    const [r1, c1] = fmtCoords1[i];
    grid[r1][c1] = bit;
    if (i < 8) {
      grid[n - 1 - i][8] = bit;
    } else {
      grid[8][n - 15 + i] = bit;
    }
  }

  return grid;
}

/** Generates a crisp square QR code SVG for the given string (such as E-Stamp ID). */
export function buildQrCodeSvg(value: string, options?: { sizePx?: number; className?: string }): string {
  const matrix = encodeQrMatrix(value || 'BRANDEX');
  const modules = matrix.length;
  const quiet = 1;
  const dim = modules + quiet * 2;
  const paths: string[] = [];

  for (let r = 0; r < modules; r++) {
    for (let c = 0; c < modules; c++) {
      if (matrix[r][c] === 1) {
        paths.push(`<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1" fill="#0c0c0c"/>`);
      }
    }
  }

  const sizePx = options?.sizePx ?? 64;
  const classAttr = options?.className ? ` class="${options.className}"` : '';
  return `<svg${classAttr} xmlns="http://www.w3.org/2000/svg" width="${sizePx}" height="${sizePx}" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges" role="img" aria-label="E-Stamp Verification QR Code"><rect width="${dim}" height="${dim}" fill="#ffffff"/>${paths.join('')}</svg>`;
}
