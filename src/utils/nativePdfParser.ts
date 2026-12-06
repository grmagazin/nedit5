/**
 * nativePdfParser.ts
 * 100% browser-native, zero-worker pure TypeScript PDF text, formatting, image & metadata extractor.
 * Uses Web-standard DecompressionStream ('deflate' / 'deflate-raw') with no Web Workers,
 * no external script fetches, and zero Node polyfills.
 */

import { uint8ArrayToBase64 } from './htmlSanitizer';

export interface NativePdfTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  hasEOL: boolean;
  bold?: boolean;
  italic?: boolean;
  color?: string;
  fontFamily?: 'serif' | 'sans' | 'mono';
}

export interface NativePdfImageItem {
  dataUrl: string;
  x: number;
  y: number;
  yTop: number;
  width: number;
  height: number;
}

export interface NativePdfPage {
  pageWidth: number;
  pageHeight: number;
  items: NativePdfTextItem[];
  images: NativePdfImageItem[];
  hasUnsupportedImages?: boolean;
}

export interface NativePdfDocument {
  pdfVersion: string;
  pageCount: number;
  title?: string;
  author?: string;
  creator?: string;
  producer?: string;
  isEncrypted: boolean;
  pages: NativePdfPage[];
}

interface PdfRef {
  kind: 'ref';
  obj: number;
  gen: number;
}

interface PdfName {
  kind: 'name';
  value: string;
}

interface PdfString {
  kind: 'string';
  bytes: Uint8Array;
  isHex: boolean;
}

interface PdfStream {
  kind: 'stream';
  dict: Record<string, PdfValue>;
  rawBytes: Uint8Array;
}

type PdfValue =
  | null
  | boolean
  | number
  | PdfRef
  | PdfName
  | PdfString
  | PdfValue[]
  | Record<string, any>
  | PdfStream;

interface FontMapEntry {
  toUnicode: Map<number, string> | null;
  codeByteLength: 1 | 2;
  baseEncoding: 'winansi' | 'macroman' | 'standard' | 'pdfdoc';
  differences: Map<number, string>;
  isTwoByte: boolean;
  isBold: boolean;
  isItalic: boolean;
  fontFamily: 'serif' | 'sans' | 'mono';
}

const WIN_ANSI_EXT: Record<number, number> = {
  0x80: 0x20ac,
  0x82: 0x201a,
  0x83: 0x0192,
  0x84: 0x201e,
  0x85: 0x2026,
  0x86: 0x2020,
  0x87: 0x2021,
  0x88: 0x02c6,
  0x89: 0x2030,
  0x8a: 0x0160,
  0x8b: 0x2039,
  0x8c: 0x0152,
  0x8e: 0x017d,
  0x91: 0x2018,
  0x92: 0x2019,
  0x93: 0x201c,
  0x94: 0x201d,
  0x95: 0x2022,
  0x96: 0x2013,
  0x97: 0x2014,
  0x98: 0x02dc,
  0x99: 0x2122,
  0x9a: 0x0161,
  0x9b: 0x203a,
  0x9c: 0x0153,
  0x9e: 0x017e,
  0x9f: 0x0178,
};

const MAC_ROMAN_HIGH: number[] = [
  0x00c4, 0x00c5, 0x00c7, 0x00c9, 0x00d1, 0x00d6, 0x00dc, 0x00e1,
  0x00e0, 0x00e2, 0x00e4, 0x00e3, 0x00e5, 0x00e7, 0x00e9, 0x00e8,
  0x00ea, 0x00eb, 0x00ed, 0x00ec, 0x00ee, 0x00ef, 0x00f1, 0x00f3,
  0x00f2, 0x00f4, 0x00f6, 0x00f5, 0x00fa, 0x00f9, 0x00fb, 0x00fc,
  0x2020, 0x00b0, 0x00a2, 0x00a3, 0x00a7, 0x2022, 0x00b6, 0x00df,
  0x00ae, 0x00a9, 0x2122, 0x00b4, 0x00a8, 0x2260, 0x00c6, 0x00d8,
  0x221e, 0x00b1, 0x2264, 0x2265, 0x00a5, 0x00b5, 0x2202, 0x2211,
  0x220f, 0x03c0, 0x222b, 0x00aa, 0x00ba, 0x03a9, 0x00e6, 0x00f8,
  0x00bf, 0x00a1, 0x00ac, 0x221a, 0x0192, 0x2248, 0x2206, 0x00ab,
  0x00bb, 0x2026, 0x00a0, 0x00c0, 0x00c3, 0x00d5, 0x0152, 0x0153,
  0x2013, 0x2014, 0x201c, 0x201d, 0x2018, 0x2019, 0x00f7, 0x25ca,
  0x00ff, 0x0178, 0x2044, 0x20ac, 0x2039, 0x203a, 0xfb01, 0xfb02,
  0x2021, 0x00b7, 0x201a, 0x201e, 0x2030, 0x00c2, 0x00ca, 0x00c1,
  0x00cb, 0x00c8, 0x00cd, 0x00ce, 0x00cf, 0x00cc, 0x00d3, 0x00d4,
  0xf8ff, 0x00d2, 0x00da, 0x00db, 0x00d9, 0x0131, 0x02c6, 0x02dc,
  0x00af, 0x02d8, 0x02d9, 0x02da, 0x00b8, 0x02dd, 0x02db, 0x02c7,
];

const GLYPH_NAME_TO_CHAR: Record<string, string> = {
  space: ' ',
  nbspace: ' ',
  exclam: '!',
  quotedbl: '"',
  numbersign: '#',
  dollar: '$',
  percent: '%',
  ampersand: '&',
  quotesingle: "'",
  quoteright: '’',
  quoteleft: '‘',
  quotedblleft: '“',
  quotedblright: '”',
  quotedblbase: '„',
  quotesinglbase: '‚',
  parenleft: '(',
  parenright: ')',
  asterisk: '*',
  plus: '+',
  comma: ',',
  hyphen: '-',
  minus: '-',
  endash: '–',
  emdash: '—',
  period: '.',
  slash: '/',
  colon: ':',
  semicolon: ';',
  less: '<',
  equal: '=',
  greater: '>',
  question: '?',
  at: '@',
  bracketleft: '[',
  backslash: '\\',
  bracketright: ']',
  asciicircum: '^',
  underscore: '_',
  grave: '`',
  braceleft: '{',
  bar: '|',
  braceright: '}',
  asciitilde: '~',
  bullet: '•',
  ellipsis: '…',
  Euro: '€',
  trademark: '™',
  copyright: '©',
  registered: '®',
  degree: '°',
  plusminus: '±',
  multiply: '×',
  divide: '÷',
  fi: 'fi',
  fl: 'fl',
  ff: 'ff',
  ffi: 'ffi',
  ffl: 'ffl',
  guillemotleft: '«',
  guillemotright: '»',
  guilsinglleft: '‹',
  guilsinglright: '›',
  dagger: '†',
  daggerdbl: '‡',
  section: '§',
  paragraph: '¶',
  Alpha: 'Α', Beta: 'Β', Gamma: 'Γ', Delta: 'Δ', Epsilon: 'Ε', Zeta: 'Ζ',
  Eta: 'Η', Theta: 'Θ', Iota: 'Ι', Kappa: 'Κ', Lambda: 'Λ', Mu: 'Μ',
  Nu: 'Ν', Xi: 'Ξ', Omicron: 'Ο', Pi: 'Π', Rho: 'Ρ', Sigma: 'Σ',
  Tau: 'Τ', Upsilon: 'Υ', Phi: 'Φ', Chi: 'Χ', Psi: 'Ψ', Omega: 'Ω',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ',
  eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ',
  nu: 'ν', xi: 'ξ', omicron: 'ο', pi: 'π', rho: 'ρ', sigma: 'σ',
  sigma1: 'ς', final: 'ς', tau: 'τ', upsilon: 'υ', phi: 'φ', chi: 'χ',
  psi: 'ψ', omega: 'ω',
  Alphatonos: 'Ά', Epsilontonos: 'Έ', Etatonos: 'Ή', Iotatonos: 'Ί',
  Omicrontonos: 'Ό', Upsilontonos: 'Ύ', Omegatonos: 'Ώ',
  alphatonos: 'ά', epsilontonos: 'έ', etatonos: 'ή', iotatonos: 'ί',
  omicrontonos: 'ό', upsilontonos: 'ύ', omegatonos: 'ώ',
  iotadieresis: 'ϊ', upsilondieresis: 'ϋ', iotadieresistonos: 'ΐ', upsilondieresistonos: 'ΰ',
  zero: '0', one: '1', two: '2', three: '3', four: '4',
  five: '5', six: '6', seven: '7', eight: '8', nine: '9',
};

function bytesToRawString(bytes: Uint8Array): string {
  const CHUNK = 0x8000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += CHUNK) {
    parts.push(String.fromCharCode(...bytes.subarray(i, Math.min(bytes.length, i + CHUNK))));
  }
  return parts.join('');
}

function isWhitespace(ch: number): boolean {
  return ch === 0x00 || ch === 0x09 || ch === 0x0a || ch === 0x0c || ch === 0x0d || ch === 0x20;
}

function isDelimiter(ch: number): boolean {
  return (
    ch === 0x28 ||
    ch === 0x29 ||
    ch === 0x3c ||
    ch === 0x3e ||
    ch === 0x5b ||
    ch === 0x5d ||
    ch === 0x7b ||
    ch === 0x7d ||
    ch === 0x2f ||
    ch === 0x25
  );
}

function isPdfRef(val: any): val is PdfRef {
  return Boolean(val && typeof val === 'object' && val.kind === 'ref');
}

function isPdfName(val: any): val is PdfName {
  return Boolean(val && typeof val === 'object' && val.kind === 'name');
}

function isPdfString(val: any): val is PdfString {
  return Boolean(val && typeof val === 'object' && val.kind === 'string');
}

function isPdfStream(val: any): val is PdfStream {
  return Boolean(val && typeof val === 'object' && val.kind === 'stream');
}

function isPlainDict(val: any): val is Record<string, PdfValue> {
  return Boolean(
    val &&
      typeof val === 'object' &&
      !Array.isArray(val) &&
      !isPdfRef(val) &&
      !isPdfName(val) &&
      !isPdfString(val) &&
      !isPdfStream(val)
  );
}

function decodeHexBytes(hexStr: string): Uint8Array {
  const clean = hexStr.replace(/\s+/g, '');
  const padded = clean.length % 2 === 1 ? clean + '0' : clean;
  const out = new Uint8Array(padded.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(padded.slice(i * 2, i * 2 + 2), 16) || 0;
  }
  return out;
}

function decodeTextStringBytes(bytes: Uint8Array): string {
  if (bytes.length === 0) return '';
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let out = '';
    for (let i = 2; i + 1 < bytes.length; i += 2) {
      const code = (bytes[i] << 8) | bytes[i + 1];
      if (code !== 0) out += String.fromCharCode(code);
    }
    return out;
  }
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(3));
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b >= 0x80 && b <= 0x9f && WIN_ANSI_EXT[b]) {
      out += String.fromCharCode(WIN_ANSI_EXT[b]);
    } else {
      out += String.fromCharCode(b);
    }
  }
  return out;
}

function decodePdfNameEscapes(rawName: string): string {
  return rawName.replace(/#([0-9a-fA-F]{2})/g, (_, hex) =>
    String.fromCharCode(parseInt(hex, 16))
  );
}

class ByteReader {
  pos: number;
  constructor(
    public readonly bytes: Uint8Array,
    pos: number = 0
  ) {
    this.pos = pos;
  }

  skipWhitespaceAndComments(): void {
    const { bytes } = this;
    while (this.pos < bytes.length) {
      const ch = bytes[this.pos];
      if (isWhitespace(ch)) {
        this.pos++;
      } else if (ch === 0x25) {
        while (this.pos < bytes.length && bytes[this.pos] !== 0x0a && bytes[this.pos] !== 0x0d) {
          this.pos++;
        }
      } else {
        break;
      }
    }
  }

  readWord(): string {
    this.skipWhitespaceAndComments();
    const start = this.pos;
    const { bytes } = this;
    while (this.pos < bytes.length) {
      const ch = bytes[this.pos];
      if (isWhitespace(ch) || isDelimiter(ch)) break;
      this.pos++;
    }
    return bytesToRawString(bytes.subarray(start, this.pos));
  }

  readLiteralString(): PdfString {
    const { bytes } = this;
    this.pos++;
    const out: number[] = [];
    let depth = 1;
    while (this.pos < bytes.length && depth > 0) {
      const ch = bytes[this.pos++];
      if (ch === 0x28) {
        depth++;
        out.push(ch);
      } else if (ch === 0x29) {
        depth--;
        if (depth > 0) out.push(ch);
      } else if (ch === 0x5c) {
        if (this.pos >= bytes.length) break;
        const next = bytes[this.pos++];
        if (next === 0x6e) out.push(0x0a);
        else if (next === 0x72) out.push(0x0d);
        else if (next === 0x74) out.push(0x09);
        else if (next === 0x62) out.push(0x08);
        else if (next === 0x66) out.push(0x0c);
        else if (next === 0x28 || next === 0x29 || next === 0x5c) out.push(next);
        else if (next === 0x0d) {
          if (bytes[this.pos] === 0x0a) this.pos++;
        } else if (next === 0x0a) {
          // line continuation
        } else if (next >= 0x30 && next <= 0x37) {
          let oct = String.fromCharCode(next);
          for (let k = 0; k < 2 && this.pos < bytes.length; k++) {
            const d = bytes[this.pos];
            if (d >= 0x30 && d <= 0x37) {
              oct += String.fromCharCode(d);
              this.pos++;
            } else {
              break;
            }
          }
          out.push(parseInt(oct, 8) & 0xff);
        } else {
          out.push(next);
        }
      } else {
        out.push(ch);
      }
    }
    return { kind: 'string', bytes: new Uint8Array(out), isHex: false };
  }

  readHexString(): PdfString {
    const { bytes } = this;
    this.pos++;
    let hex = '';
    while (this.pos < bytes.length) {
      const ch = bytes[this.pos++];
      if (ch === 0x3e) break;
      if (!isWhitespace(ch)) {
        hex += String.fromCharCode(ch);
      }
    }
    return { kind: 'string', bytes: decodeHexBytes(hex), isHex: true };
  }

  readName(): PdfName {
    const { bytes } = this;
    this.pos++;
    const start = this.pos;
    while (this.pos < bytes.length) {
      const ch = bytes[this.pos];
      if (isWhitespace(ch) || isDelimiter(ch)) break;
      this.pos++;
    }
    const raw = bytesToRawString(bytes.subarray(start, this.pos));
    return { kind: 'name', value: decodePdfNameEscapes(raw) };
  }

  readArray(): PdfValue[] {
    this.pos++;
    const arr: PdfValue[] = [];
    while (this.pos < this.bytes.length) {
      this.skipWhitespaceAndComments();
      if (this.pos >= this.bytes.length) break;
      if (this.bytes[this.pos] === 0x5d) {
        this.pos++;
        break;
      }
      const val = this.readValue();
      if (val !== undefined) arr.push(val);
    }
    return arr;
  }

  readDict(): Record<string, PdfValue> {
    this.pos += 2;
    const dict: Record<string, PdfValue> = {};
    while (this.pos < this.bytes.length) {
      this.skipWhitespaceAndComments();
      if (this.pos >= this.bytes.length) break;
      if (this.bytes[this.pos] === 0x3e && this.bytes[this.pos + 1] === 0x3e) {
        this.pos += 2;
        break;
      }
      const keyVal = this.readValue();
      if (!isPdfName(keyVal)) {
        if (keyVal === undefined) break;
        continue;
      }
      const val = this.readValue();
      if (val !== undefined) {
        dict[keyVal.value] = val;
      }
    }
    return dict;
  }

  readValue(): PdfValue | undefined {
    this.skipWhitespaceAndComments();
    if (this.pos >= this.bytes.length) return undefined;
    const ch = this.bytes[this.pos];

    if (ch === 0x3c) {
      if (this.bytes[this.pos + 1] === 0x3c) {
        return this.readDict();
      }
      return this.readHexString();
    }
    if (ch === 0x28) return this.readLiteralString();
    if (ch === 0x2f) return this.readName();
    if (ch === 0x5b) return this.readArray();
    if (ch === 0x5d || ch === 0x3e) {
      this.pos++;
      return undefined;
    }

    const token = this.readWord();
    if (!token) return undefined;
    if (token === 'true') return true;
    if (token === 'false') return false;
    if (token === 'null') return null;

    if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(token)) {
      const num = Number(token);
      if (Number.isInteger(num) && num >= 0) {
        const saved = this.pos;
        const w2 = this.readWord();
        if (/^\d+$/.test(w2)) {
          const w3 = this.readWord();
          if (w3 === 'R') {
            return { kind: 'ref', obj: num, gen: parseInt(w2, 10) };
          }
        }
        this.pos = saved;
      }
      return num;
    }

    return { kind: 'name', value: token };
  }
}

async function decompressDeflate(raw: Uint8Array, format: 'deflate' | 'deflate-raw'): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser DecompressionStream API is unavailable.');
  }
  const ds = new DecompressionStream(format);
  const writer = ds.writable.getWriter();
  const writePromise = writer.write(new Uint8Array(raw)).then(() => writer.close());
  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  const readAll = (async () => {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        total += value.byteLength;
      }
    }
  })();

  await Promise.all([writePromise, readAll]);
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return merged;
}

function decodeAsciiHex(raw: Uint8Array): Uint8Array {
  const out: number[] = [];
  let hi = -1;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === 0x3e) break;
    if (isWhitespace(ch)) continue;
    const hex = parseInt(String.fromCharCode(ch), 16);
    if (Number.isNaN(hex)) continue;
    if (hi < 0) hi = hex;
    else {
      out.push((hi << 4) | hex);
      hi = -1;
    }
  }
  if (hi >= 0) out.push(hi << 4);
  return new Uint8Array(out);
}

function decodeAscii85(raw: Uint8Array): Uint8Array {
  const out: number[] = [];
  let tuple: number[] = [];
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === 0x7e && raw[i + 1] === 0x3e) break;
    if (isWhitespace(ch)) continue;
    if (ch === 0x7a && tuple.length === 0) {
      out.push(0, 0, 0, 0);
      continue;
    }
    if (ch < 33 || ch > 117) continue;
    tuple.push(ch - 33);
    if (tuple.length === 5) {
      let v = 0;
      for (let k = 0; k < 5; k++) v = v * 85 + tuple[k];
      out.push((v >>> 24) & 0xff, (v >>> 16) & 0xff, (v >>> 8) & 0xff, v & 0xff);
      tuple = [];
    }
  }
  if (tuple.length > 1) {
    const count = tuple.length;
    while (tuple.length < 5) tuple.push(84);
    let v = 0;
    for (let k = 0; k < 5; k++) v = v * 85 + tuple[k];
    for (let k = 0; k < count - 1; k++) {
      out.push((v >>> (24 - k * 8)) & 0xff);
    }
  }
  return new Uint8Array(out);
}

function decodeRunLength(raw: Uint8Array): Uint8Array {
  const out: number[] = [];
  let i = 0;
  while (i < raw.length) {
    const len = raw[i++];
    if (len === 128) break;
    if (len < 128) {
      const count = len + 1;
      for (let k = 0; k < count && i < raw.length; k++) out.push(raw[i++]);
    } else {
      const count = 257 - len;
      const val = raw[i++] ?? 0;
      for (let k = 0; k < count; k++) out.push(val);
    }
  }
  return new Uint8Array(out);
}

function applyPredictor(data: Uint8Array, predictor: number, columns: number, colors: number, bpc: number): Uint8Array {
  if (predictor <= 1) return data;
  const bpp = Math.max(1, Math.ceil((colors * bpc) / 8));
  const rowLen = Math.max(1, Math.ceil((columns * colors * bpc) / 8));

  if (predictor === 2) {
    const out = new Uint8Array(data.length);
    for (let offset = 0; offset < data.length; offset += rowLen) {
      for (let x = 0; x < rowLen && offset + x < data.length; x++) {
        const left = x >= bpp ? out[offset + x - bpp] : 0;
        out[offset + x] = (data[offset + x] + left) & 0xff;
      }
    }
    return out;
  }

  if (predictor >= 10) {
    const stride = rowLen + 1;
    const rows = Math.floor(data.length / stride);
    const out = new Uint8Array(rows * rowLen);

    for (let r = 0; r < rows; r++) {
      const inOff = r * stride;
      const outOff = r * rowLen;
      const filterType = data[inOff];

      for (let c = 0; c < rowLen; c++) {
        const rawByte = data[inOff + 1 + c];
        const left = c >= bpp ? out[outOff + c - bpp] : 0;
        const up = r > 0 ? out[outOff - rowLen + c] : 0;
        const upLeft = r > 0 && c >= bpp ? out[outOff - rowLen + c - bpp] : 0;

        let val = rawByte;
        if (filterType === 1) val = (rawByte + left) & 0xff;
        else if (filterType === 2) val = (rawByte + up) & 0xff;
        else if (filterType === 3) val = (rawByte + ((left + up) >> 1)) & 0xff;
        else if (filterType === 4) {
          const p = left + up - upLeft;
          const pa = Math.abs(p - left);
          const pb = Math.abs(p - up);
          const pc = Math.abs(p - upLeft);
          const pr = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
          val = (rawByte + pr) & 0xff;
        }
        out[outOff + c] = val;
      }
    }
    return out;
  }

  return data;
}

class PdfObjectStore {
  private readonly rawStr: string;
  private readonly directOffsets = new Map<number, number>();
  private readonly objStreamLocs = new Map<number, { stmObjNum: number; index: number }>();
  private readonly objStreamCache = new Map<number, Map<number, PdfValue>>();
  private readonly parsedCache = new Map<number, PdfValue>();
  public trailer: Record<string, PdfValue> = {};
  public pdfVersion: string = '1.7';
  public isEncrypted: boolean = false;

  constructor(private readonly bytes: Uint8Array) {
    this.rawStr = bytesToRawString(bytes);
    const verMatch = this.rawStr.slice(0, 1024).match(/%PDF-(\d\.\d)/);
    if (verMatch) {
      this.pdfVersion = verMatch[1];
    }
  }

  async init(): Promise<void> {
    const objRegex = /(?:^|[\r\n])\s*(\d+)\s+\d+\s+obj\b/g;
    let m: RegExpExecArray | null;
    while ((m = objRegex.exec(this.rawStr)) !== null) {
      const objNum = parseInt(m[1], 10);
      this.directOffsets.set(objNum, m.index + m[0].length);
    }

    const startXrefIdx = this.rawStr.lastIndexOf('startxref');
    if (startXrefIdx !== -1) {
      const tail = this.rawStr.slice(startXrefIdx + 9, startXrefIdx + 80);
      const offMatch = tail.match(/\s*(\d+)/);
      if (offMatch) {
        const xrefOffset = parseInt(offMatch[1], 10);
        await this.readXrefAt(xrefOffset, new Set<number>());
      }
    }

    if (!this.trailer.Root) {
      const trailerIdx = this.rawStr.lastIndexOf('trailer');
      if (trailerIdx !== -1) {
        const reader = new ByteReader(this.bytes, trailerIdx + 7);
        const val = reader.readValue();
        if (isPlainDict(val)) {
          this.trailer = val;
        }
      }
    }

    if (!this.trailer.Root) {
      for (const [objNum, bodyOff] of this.directOffsets.entries()) {
        const snippet = this.rawStr.slice(bodyOff, bodyOff + 220);
        if (/\/Type\s*\/XRef\b/.test(snippet)) {
          const val = this.parseObjectAtOffset(bodyOff);
          if (isPdfStream(val)) {
            if (!this.trailer.Root && val.dict.Root) {
              this.trailer = { ...val.dict, ...this.trailer };
            }
            await this.parseXRefStream(val);
          }
        } else if (/\/Type\s*\/Catalog\b/.test(snippet) && !this.trailer.Root) {
          this.trailer.Root = { kind: 'ref', obj: objNum, gen: 0 };
        }
      }
    }

    if (!this.trailer.Info) {
      for (const [objNum, bodyOff] of this.directOffsets.entries()) {
        const snippet = this.rawStr.slice(bodyOff, bodyOff + 240);
        if (/\/(Title|Author|Producer|Creator)\s*[<(]/.test(snippet) && !/\/Type\s*\//.test(snippet)) {
          this.trailer.Info = { kind: 'ref', obj: objNum, gen: 0 };
          break;
        }
      }
    }

    this.isEncrypted = Boolean(this.trailer.Encrypt);
  }

  private async readXrefAt(offset: number, visited: Set<number>): Promise<void> {
    if (offset < 0 || offset >= this.bytes.length || visited.has(offset)) return;
    visited.add(offset);

    const head = this.rawStr.slice(offset, offset + 24).trimStart();
    if (head.startsWith('xref')) {
      const trailerPos = this.rawStr.indexOf('trailer', offset);
      if (trailerPos !== -1) {
        const reader = new ByteReader(this.bytes, trailerPos + 7);
        const tDict = reader.readValue();
        if (isPlainDict(tDict)) {
          if (!this.trailer.Root) this.trailer = { ...tDict, ...this.trailer };
          if (typeof tDict.Prev === 'number') {
            await this.readXrefAt(tDict.Prev, visited);
          }
          if (typeof tDict.XRefStm === 'number') {
            await this.readXrefAt(tDict.XRefStm, visited);
          }
        }
      }
      return;
    }

    const objHeadMatch = this.rawStr.slice(offset, offset + 64).match(/^\s*(\d+)\s+\d+\s+obj\b/);
    if (objHeadMatch) {
      const bodyOffset = offset + objHeadMatch[0].length;
      const val = this.parseObjectAtOffset(bodyOffset);
      if (isPdfStream(val) && isPdfName(val.dict.Type) && val.dict.Type.value === 'XRef') {
        if (!this.trailer.Root) {
          this.trailer = { ...val.dict, ...this.trailer };
        }
        await this.parseXRefStream(val);
        if (typeof val.dict.Prev === 'number') {
          await this.readXrefAt(val.dict.Prev, visited);
        }
      }
    }
  }

  private async parseXRefStream(stream: PdfStream): Promise<void> {
    const data = await this.decodeStream(stream);
    const wArr = Array.isArray(stream.dict.W) ? stream.dict.W.map((n) => Number(n) || 0) : [];
    if (wArr.length < 3) return;
    const [w1, w2, w3] = wArr;
    const entrySize = w1 + w2 + w3;
    if (entrySize <= 0) return;

    const size = typeof stream.dict.Size === 'number' ? stream.dict.Size : 0;
    const indexArr = Array.isArray(stream.dict.Index)
      ? stream.dict.Index.map((n) => Number(n) || 0)
      : [0, size];

    const readInt = (pos: number, width: number): number => {
      let v = 0;
      for (let i = 0; i < width; i++) {
        v = v * 256 + (data[pos + i] || 0);
      }
      return v;
    };

    let dataPos = 0;
    for (let i = 0; i + 1 < indexArr.length; i += 2) {
      const firstObj = indexArr[i];
      const count = indexArr[i + 1];
      for (let j = 0; j < count && dataPos + entrySize <= data.length; j++) {
        const type = w1 === 0 ? 1 : readInt(dataPos, w1);
        const field2 = readInt(dataPos + w1, w2);
        const field3 = readInt(dataPos + w1 + w2, w3);
        const objNum = firstObj + j;

        if (type === 1 && field2 > 0 && !this.directOffsets.has(objNum)) {
          const slice = this.rawStr.slice(field2, field2 + 40);
          const m = slice.match(/^\s*\d+\s+\d+\s+obj\b/);
          if (m) {
            this.directOffsets.set(objNum, field2 + m[0].length);
          }
        } else if (type === 2 && !this.objStreamLocs.has(objNum)) {
          this.objStreamLocs.set(objNum, { stmObjNum: field2, index: field3 });
        }
        dataPos += entrySize;
      }
    }
  }

  private parseObjectAtOffset(bodyOffset: number): PdfValue {
    const reader = new ByteReader(this.bytes, bodyOffset);
    const val = reader.readValue();
    if (isPlainDict(val)) {
      reader.skipWhitespaceAndComments();
      const maybeStream = this.rawStr.slice(reader.pos, reader.pos + 8);
      if (maybeStream.startsWith('stream')) {
        let sStart = reader.pos + 6;
        if (this.bytes[sStart] === 0x0d && this.bytes[sStart + 1] === 0x0a) sStart += 2;
        else if (this.bytes[sStart] === 0x0a || this.bytes[sStart] === 0x0d) sStart += 1;

        let sEnd = -1;
        if (typeof val.Length === 'number' && val.Length >= 0 && sStart + val.Length <= this.bytes.length) {
          const check = this.rawStr.slice(sStart + val.Length, sStart + val.Length + 24);
          if (/^\s*endstream/.test(check)) {
            sEnd = sStart + val.Length;
          }
        }
        if (sEnd === -1) {
          const endIdx = this.rawStr.indexOf('endstream', sStart);
          if (endIdx !== -1) {
            sEnd = endIdx;
            if (sEnd > sStart && this.bytes[sEnd - 1] === 0x0a) sEnd--;
            if (sEnd > sStart && this.bytes[sEnd - 1] === 0x0d) sEnd--;
          } else {
            sEnd = sStart;
          }
        }
        return {
          kind: 'stream',
          dict: val,
          rawBytes: this.bytes.subarray(sStart, sEnd),
        };
      }
    }
    return val ?? null;
  }

  async getObject(objNum: number): Promise<PdfValue> {
    if (this.parsedCache.has(objNum)) {
      return this.parsedCache.get(objNum)!;
    }

    const offset = this.directOffsets.get(objNum);
    if (offset !== undefined) {
      const val = this.parseObjectAtOffset(offset);
      this.parsedCache.set(objNum, val);
      return val;
    }

    const stmLoc = this.objStreamLocs.get(objNum);
    if (stmLoc) {
      let map = this.objStreamCache.get(stmLoc.stmObjNum);
      if (!map) {
        map = await this.unpackObjectStream(stmLoc.stmObjNum);
        this.objStreamCache.set(stmLoc.stmObjNum, map);
      }
      const val = map.get(objNum) ?? null;
      this.parsedCache.set(objNum, val);
      return val;
    }

    return null;
  }

  private async unpackObjectStream(stmObjNum: number): Promise<Map<number, PdfValue>> {
    const out = new Map<number, PdfValue>();
    const stmObj = await this.getObject(stmObjNum);
    if (!isPdfStream(stmObj)) return out;

    const data = await this.decodeStream(stmObj);
    const n = typeof stmObj.dict.N === 'number' ? stmObj.dict.N : 0;
    const first = typeof stmObj.dict.First === 'number' ? stmObj.dict.First : 0;
    if (n <= 0 || first > data.length) return out;

    const headerStr = bytesToRawString(data.subarray(0, first));
    const nums = headerStr.trim().split(/\s+/).map((s) => parseInt(s, 10));

    for (let i = 0; i < n && i * 2 + 1 < nums.length; i++) {
      const id = nums[i * 2];
      const relOff = nums[i * 2 + 1];
      const absOff = first + relOff;
      if (absOff >= 0 && absOff < data.length) {
        const reader = new ByteReader(data, absOff);
        const val = reader.readValue();
        if (val !== undefined) {
          out.set(id, val);
        }
      }
    }
    return out;
  }

  async resolve(val: PdfValue | undefined, depth = 0): Promise<PdfValue> {
    if (val === undefined || val === null) return null;
    if (depth > 12) return val;
    if (isPdfRef(val)) {
      const target = await this.getObject(val.obj);
      return this.resolve(target, depth + 1);
    }
    return val;
  }

  async getFilterNames(stream: PdfStream): Promise<string[]> {
    const filterVal = await this.resolve(stream.dict.Filter);
    const filters: string[] = [];
    if (isPdfName(filterVal)) filters.push(filterVal.value);
    else if (Array.isArray(filterVal)) {
      for (const f of filterVal) {
        const rf = await this.resolve(f);
        if (isPdfName(rf)) filters.push(rf.value);
      }
    }
    return filters;
  }

  async decodeStream(stream: PdfStream): Promise<Uint8Array> {
    let data = stream.rawBytes;
    const filters = await this.getFilterNames(stream);

    const decodeParmsRaw = await this.resolve(stream.dict.DecodeParms);
    const decodeParms = Array.isArray(decodeParmsRaw)
      ? await this.resolve(decodeParmsRaw[0])
      : decodeParmsRaw;

    for (const f of filters) {
      if (f === 'ASCIIHexDecode' || f === 'AHx') {
        data = decodeAsciiHex(data);
      } else if (f === 'ASCII85Decode' || f === 'A85') {
        data = decodeAscii85(data);
      } else if (f === 'RunLengthDecode' || f === 'RL') {
        data = decodeRunLength(data);
      } else if (f === 'FlateDecode' || f === 'Fl') {
        try {
          data = await decompressDeflate(data, 'deflate');
        } catch {
          try {
            data = await decompressDeflate(data, 'deflate-raw');
          } catch {
            if (data.length > 2) {
              data = await decompressDeflate(data.subarray(2), 'deflate-raw');
            }
          }
        }
        if (isPlainDict(decodeParms)) {
          const predictor = typeof decodeParms.Predictor === 'number' ? decodeParms.Predictor : 1;
          const columns = typeof decodeParms.Columns === 'number' ? decodeParms.Columns : 1;
          const colors = typeof decodeParms.Colors === 'number' ? decodeParms.Colors : 1;
          const bpc = typeof decodeParms.BitsPerComponent === 'number' ? decodeParms.BitsPerComponent : 8;
          if (predictor > 1) {
            data = applyPredictor(data, predictor, columns, colors, bpc);
          }
        }
      }
    }

    return data;
  }
}

function hexToUtf16String(hex: string): string {
  const clean = hex.replace(/\s+/g, '');
  if (!clean) return '';
  const padded = clean.length % 2 === 1 ? '0' + clean : clean;
  if (padded.length <= 2) {
    const code = parseInt(padded, 16);
    return code > 0 ? String.fromCharCode(code) : '';
  }
  let out = '';
  for (let i = 0; i + 3 < padded.length; i += 4) {
    const code = parseInt(padded.slice(i, i + 4), 16);
    if (code > 0) out += String.fromCharCode(code);
  }
  return out;
}

function parseToUnicodeCMap(cmapBytes: Uint8Array): { map: Map<number, string>; byteLen: 1 | 2 } {
  const text = bytesToRawString(cmapBytes);
  const map = new Map<number, string>();
  let detectedTwoByte = false;

  const csMatch = text.match(/begincodespacerange\s*([\s\S]*?)endcodespacerange/);
  if (csMatch && /<[0-9a-fA-F]{4}>/.test(csMatch[1])) {
    detectedTwoByte = true;
  }

  const bfCharRegex = /beginbfchar\s*([\s\S]*?)endbfchar/g;
  let m: RegExpExecArray | null;
  while ((m = bfCharRegex.exec(text)) !== null) {
    const pairRegex = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g;
    let p: RegExpExecArray | null;
    while ((p = pairRegex.exec(m[1])) !== null) {
      if (p[1].length > 2) detectedTwoByte = true;
      const src = parseInt(p[1], 16);
      const dst = hexToUtf16String(p[2]);
      if (dst) map.set(src, dst);
    }
  }

  const bfRangeRegex = /beginbfrange\s*([\s\S]*?)endbfrange/g;
  while ((m = bfRangeRegex.exec(text)) !== null) {
    const body = m[1];
    const lineTokensRegex = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:\[([\s\S]*?)\]|<([0-9a-fA-F]+)>)/g;
    let r: RegExpExecArray | null;
    while ((r = lineTokensRegex.exec(body)) !== null) {
      if (r[1].length > 2 || r[2].length > 2) detectedTwoByte = true;
      const startCode = parseInt(r[1], 16);
      const endCode = parseInt(r[2], 16);
      const span = Math.min(512, Math.max(0, endCode - startCode));

      if (r[3] !== undefined) {
        const items = r[3].match(/<([0-9a-fA-F]+)>/g) || [];
        for (let i = 0; i <= span && i < items.length; i++) {
          const dst = hexToUtf16String(items[i].slice(1, -1));
          if (dst) map.set(startCode + i, dst);
        }
      } else if (r[4] !== undefined) {
        const baseStr = hexToUtf16String(r[4]);
        if (baseStr.length >= 1) {
          const prefix = baseStr.slice(0, -1);
          const lastCode = baseStr.charCodeAt(baseStr.length - 1);
          for (let i = 0; i <= span; i++) {
            map.set(startCode + i, prefix + String.fromCharCode(lastCode + i));
          }
        }
      }
    }
  }

  return { map, byteLen: detectedTwoByte ? 2 : 1 };
}

function decodeSingleByte(code: number, enc: FontMapEntry['baseEncoding']): string {
  if (code >= 0x20 && code <= 0x7e) return String.fromCharCode(code);
  if (code < 0x20) return '';
  if (enc === 'macroman' && code >= 0x80) {
    return String.fromCharCode(MAC_ROMAN_HIGH[code - 0x80] || code);
  }
  if (code >= 0x80 && code <= 0x9f && WIN_ANSI_EXT[code]) {
    return String.fromCharCode(WIN_ANSI_EXT[code]);
  }
  return String.fromCharCode(code);
}

function decodePdfTextBytesWithFont(bytes: Uint8Array, font: FontMapEntry | undefined): string {
  if (!bytes.length) return '';

  if (font?.toUnicode && font.toUnicode.size > 0) {
    const step = font.codeByteLength;
    let out = '';
    if (step === 2 && bytes.length % 2 === 0) {
      for (let i = 0; i + 1 < bytes.length; i += 2) {
        const code = (bytes[i] << 8) | bytes[i + 1];
        const mapped = font.toUnicode.get(code);
        if (mapped !== undefined) {
          out += mapped;
        } else if (code >= 0x20 && code <= 0x7e) {
          out += String.fromCharCode(code);
        }
      }
      return out;
    }
    for (let i = 0; i < bytes.length; i++) {
      const code = bytes[i];
      const mapped = font.toUnicode.get(code);
      if (mapped !== undefined) {
        out += mapped;
      } else if (font.differences.has(code)) {
        out += font.differences.get(code)!;
      } else if (code >= 0x20 && code <= 0x7e) {
        out += String.fromCharCode(code);
      } else if (code >= 0x80) {
        out += decodeSingleByte(code, font.baseEncoding);
      }
    }
    return out;
  }

  if (font?.isTwoByte && bytes.length >= 2 && bytes.length % 2 === 0) {
    let asciiPairs = 0;
    for (let i = 0; i < Math.min(bytes.length, 20); i += 2) {
      if (bytes[i] === 0x00 && bytes[i + 1] >= 0x20 && bytes[i + 1] <= 0x7e) asciiPairs++;
    }
    if (asciiPairs > 0) {
      let out = '';
      for (let i = 0; i + 1 < bytes.length; i += 2) {
        const code = (bytes[i] << 8) | bytes[i + 1];
        if (code >= 0x20) out += String.fromCharCode(code);
      }
      return out;
    }
  }

  let out = '';
  const enc = font?.baseEncoding || 'winansi';
  for (let i = 0; i < bytes.length; i++) {
    const code = bytes[i];
    if (font?.differences.has(code)) {
      out += font.differences.get(code)!;
    } else {
      out += decodeSingleByte(code, enc);
    }
  }
  return out;
}

type Matrix6 = [number, number, number, number, number, number];

function multiplyMatrices(a: Matrix6, b: Matrix6): Matrix6 {
  return [
    a[0] * b[0] + a[1] * b[2],
    a[0] * b[1] + a[1] * b[3],
    a[2] * b[0] + a[3] * b[2],
    a[2] * b[1] + a[3] * b[3],
    a[4] * b[0] + a[5] * b[2] + b[4],
    a[4] * b[1] + a[5] * b[3] + b[5],
  ];
}

function rgbToCleanHex(r: number, g: number, b: number): string | undefined {
  const rr = Math.max(0, Math.min(255, Math.round(r * 255)));
  const gg = Math.max(0, Math.min(255, Math.round(g * 255)));
  const bb = Math.max(0, Math.min(255, Math.round(b * 255)));
  // Skip near-black / very dark ink so Light/Dark/Sepia themes adapt naturally
  if (rr < 45 && gg < 45 && bb < 45) return undefined;
  return (
    '#' +
    [rr, gg, bb]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function tokenizeContentStream(bytes: Uint8Array): Array<PdfValue | { op: string }> {
  const tokens: Array<PdfValue | { op: string }> = [];
  const reader = new ByteReader(bytes, 0);

  while (reader.pos < bytes.length) {
    reader.skipWhitespaceAndComments();
    if (reader.pos >= bytes.length) break;
    const ch = bytes[reader.pos];

    if (ch === 0x28) {
      tokens.push(reader.readLiteralString());
    } else if (ch === 0x3c) {
      if (bytes[reader.pos + 1] === 0x3c) {
        tokens.push(reader.readDict());
      } else {
        tokens.push(reader.readHexString());
      }
    } else if (ch === 0x2f) {
      tokens.push(reader.readName());
    } else if (ch === 0x5b) {
      tokens.push(reader.readArray());
    } else if (ch === 0x5d || ch === 0x3e) {
      reader.pos++;
    } else {
      const word = reader.readWord();
      if (!word) continue;
      if (word === 'BI') {
        const raw = bytesToRawString(bytes.subarray(reader.pos));
        const eiMatch = raw.match(/[\s\r\n]EI(?:[\s\r\n]|$)/);
        if (eiMatch && eiMatch.index !== undefined) {
          reader.pos += eiMatch.index + eiMatch[0].length;
        } else {
          break;
        }
        continue;
      }
      if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(word)) {
        tokens.push(Number(word));
      } else {
        tokens.push({ op: word });
      }
    }
  }

  return tokens;
}

function isOperator(tok: any): tok is { op: string } {
  return Boolean(tok && typeof tok === 'object' && typeof tok.op === 'string');
}

function encodeRgbaToCanvasDataUrl(rgba: Uint8ClampedArray, width: number, height: number): string | null {
  if (typeof document === 'undefined' || width <= 0 || height <= 0) return null;
  try {
    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = width;
    srcCanvas.height = height;
    const srcCtx = srcCanvas.getContext('2d');
    if (!srcCtx) return null;
    const imgData = new ImageData(new Uint8ClampedArray(rgba), width, height);
    srcCtx.putImageData(imgData, 0, 0);

    // Downscale huge raster scans cleanly for lightweight localStorage/IndexedDB persistence
    const maxDim = 960;
    if (width > maxDim || height > maxDim) {
      const scale = Math.min(maxDim / width, maxDim / height);
      const dstW = Math.max(1, Math.round(width * scale));
      const dstH = Math.max(1, Math.round(height * scale));
      const dstCanvas = document.createElement('canvas');
      dstCanvas.width = dstW;
      dstCanvas.height = dstH;
      const dstCtx = dstCanvas.getContext('2d');
      if (dstCtx) {
        dstCtx.drawImage(srcCanvas, 0, 0, dstW, dstH);
        return dstCanvas.toDataURL('image/png');
      }
    }
    return srcCanvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

async function compositeJpegWithSMask(jpegDataUrl: string, alphaMask: Uint8Array, width: number, height: number): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return jpegDataUrl;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(jpegDataUrl);
        ctx.drawImage(img, 0, 0, width, height);
        const imgData = ctx.getImageData(0, 0, width, height);
        const px = imgData.data;
        const n = Math.min(width * height, alphaMask.length);
        for (let i = 0; i < n; i++) {
          px[i * 4 + 3] = alphaMask[i];
        }
        ctx.putImageData(imgData, 0, 0);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(jpegDataUrl);
      }
    };
    img.onerror = () => resolve(jpegDataUrl);
    img.src = jpegDataUrl;
  });
}

async function decodeImageXObject(
  store: PdfObjectStore,
  imgStream: PdfStream
): Promise<{ dataUrl: string | null; unsupported: boolean }> {
  const width = typeof imgStream.dict.Width === 'number' ? imgStream.dict.Width : 0;
  const height = typeof imgStream.dict.Height === 'number' ? imgStream.dict.Height : 0;
  if (width <= 1 || height <= 1 || width > 5000 || height > 5000) {
    return { dataUrl: null, unsupported: false };
  }

  // Skip tiny 1-bit stencil masks unless readable
  const isImageMask = imgStream.dict.ImageMask === true;
  const bpc = typeof imgStream.dict.BitsPerComponent === 'number' ? imgStream.dict.BitsPerComponent : 8;
  const filters = await store.getFilterNames(imgStream);
  const lastFilter = filters[filters.length - 1] || '';

  // Optional SMask (alpha channel)
  let sMaskBytes: Uint8Array | null = null;
  const sMaskObj = await store.resolve(imgStream.dict.SMask);
  if (isPdfStream(sMaskObj)) {
    try {
      sMaskBytes = await store.decodeStream(sMaskObj);
    } catch {
      sMaskBytes = null;
    }
  }

  // Color space analysis
  const csVal = await store.resolve(imgStream.dict.ColorSpace);
  let csName = isPdfName(csVal) ? csVal.value : '';
  let indexedBase = 'DeviceRGB';
  let indexedLookup: Uint8Array | null = null;
  let iccComponents = 3;

  if (Array.isArray(csVal) && csVal.length > 0) {
    const first = await store.resolve(csVal[0]);
    if (isPdfName(first)) {
      csName = first.value;
      if (csName === 'ICCBased' && csVal.length >= 2) {
        const prof = await store.resolve(csVal[1]);
        if (isPdfStream(prof) && typeof prof.dict.N === 'number') {
          iccComponents = prof.dict.N;
        }
      } else if (csName === 'Indexed' && csVal.length >= 4) {
        const baseCs = await store.resolve(csVal[1]);
        if (isPdfName(baseCs)) indexedBase = baseCs.value;
        const lookupVal = await store.resolve(csVal[3]);
        if (isPdfStream(lookupVal)) indexedLookup = await store.decodeStream(lookupVal);
        else if (isPdfString(lookupVal)) indexedLookup = lookupVal.bytes;
      }
    }
  }

  // Case 1: JPEG (DCTDecode)
  if (lastFilter === 'DCTDecode' || lastFilter === 'DCT') {
    const isCmyk = csName === 'DeviceCMYK' || (csName === 'ICCBased' && iccComponents === 4);
    if (isCmyk) {
      return { dataUrl: null, unsupported: true };
    }
    let jpegBytes = imgStream.rawBytes;
    if (filters.length > 1) {
      // Unwrap outer filter (e.g. FlateDecode or ASCII85Decode wrapping DCTDecode)
      let tmp = imgStream.rawBytes;
      for (let i = 0; i < filters.length - 1; i++) {
        const f = filters[i];
        if (f === 'ASCII85Decode' || f === 'A85') tmp = decodeAscii85(tmp);
        else if (f === 'ASCIIHexDecode' || f === 'AHx') tmp = decodeAsciiHex(tmp);
        else if (f === 'FlateDecode' || f === 'Fl') {
          try {
            tmp = await decompressDeflate(tmp, 'deflate');
          } catch {
            tmp = await decompressDeflate(tmp, 'deflate-raw');
          }
        }
      }
      jpegBytes = tmp;
    }
    const base64 = uint8ArrayToBase64(jpegBytes);
    let dataUrl = `data:image/jpeg;base64,${base64}`;
    if (sMaskBytes && sMaskBytes.length >= width * height) {
      dataUrl = await compositeJpegWithSMask(dataUrl, sMaskBytes, width, height);
    }
    return { dataUrl, unsupported: false };
  }

  // Unsupported compressed formats natively -> signal legacy PDF.js image extractor fallback
  if (['JPXDecode', 'JBIG2Decode', 'CCITTFaxDecode', 'CCF', 'LZWDecode', 'LZW'].includes(lastFilter)) {
    return { dataUrl: null, unsupported: true };
  }

  // Case 2: Raw / FlateDecode / RunLength raster bitmap
  try {
    const decoded = await store.decodeStream(imgStream);
    const totalPixels = width * height;
    const rgba = new Uint8ClampedArray(totalPixels * 4);

    if (isImageMask || bpc === 1) {
      const rowBytes = Math.ceil(width / 8);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const byte = decoded[y * rowBytes + (x >> 3)] ?? 0;
          const bit = (byte >> (7 - (x & 7))) & 1;
          const idx = (y * width + x) * 4;
          const v = bit ? 255 : 0;
          rgba[idx] = v;
          rgba[idx + 1] = v;
          rgba[idx + 2] = v;
          rgba[idx + 3] = isImageMask ? (bit ? 0 : 255) : 255;
        }
      }
    } else if (csName === 'Indexed' && indexedLookup && bpc === 8) {
      const stride = indexedBase === 'DeviceGray' ? 1 : 3;
      for (let i = 0; i < totalPixels; i++) {
        const palIdx = decoded[i] ?? 0;
        const pOff = palIdx * stride;
        const idx = i * 4;
        if (stride === 1) {
          const g = indexedLookup[pOff] ?? 0;
          rgba[idx] = g;
          rgba[idx + 1] = g;
          rgba[idx + 2] = g;
        } else {
          rgba[idx] = indexedLookup[pOff] ?? 0;
          rgba[idx + 1] = indexedLookup[pOff + 1] ?? 0;
          rgba[idx + 2] = indexedLookup[pOff + 2] ?? 0;
        }
        rgba[idx + 3] = sMaskBytes ? (sMaskBytes[i] ?? 255) : 255;
      }
    } else if (
      (csName === 'DeviceGray' || csName === 'CalGray' || (csName === 'ICCBased' && iccComponents === 1)) &&
      bpc === 8
    ) {
      for (let i = 0; i < totalPixels; i++) {
        const g = decoded[i] ?? 0;
        const idx = i * 4;
        rgba[idx] = g;
        rgba[idx + 1] = g;
        rgba[idx + 2] = g;
        rgba[idx + 3] = sMaskBytes ? (sMaskBytes[i] ?? 255) : 255;
      }
    } else if (
      (csName === 'DeviceCMYK' || (csName === 'ICCBased' && iccComponents === 4)) &&
      bpc === 8
    ) {
      for (let i = 0; i < totalPixels; i++) {
        const c = (decoded[i * 4] ?? 0) / 255;
        const m = (decoded[i * 4 + 1] ?? 0) / 255;
        const y = (decoded[i * 4 + 2] ?? 0) / 255;
        const k = (decoded[i * 4 + 3] ?? 0) / 255;
        const idx = i * 4;
        rgba[idx] = Math.round(255 * (1 - c) * (1 - k));
        rgba[idx + 1] = Math.round(255 * (1 - m) * (1 - k));
        rgba[idx + 2] = Math.round(255 * (1 - y) * (1 - k));
        rgba[idx + 3] = sMaskBytes ? (sMaskBytes[i] ?? 255) : 255;
      }
    } else if (bpc === 8 && decoded.length >= totalPixels * 3) {
      // DeviceRGB / CalRGB / ICCBased(3)
      for (let i = 0; i < totalPixels; i++) {
        const idx = i * 4;
        rgba[idx] = decoded[i * 3] ?? 0;
        rgba[idx + 1] = decoded[i * 3 + 1] ?? 0;
        rgba[idx + 2] = decoded[i * 3 + 2] ?? 0;
        rgba[idx + 3] = sMaskBytes ? (sMaskBytes[i] ?? 255) : 255;
      }
    } else {
      return { dataUrl: null, unsupported: true };
    }

    const dataUrl = encodeRgbaToCanvasDataUrl(rgba, width, height);
    return { dataUrl, unsupported: !dataUrl };
  } catch {
    return { dataUrl: null, unsupported: true };
  }
}

export async function parsePdfWithNativeEngine(buffer: ArrayBuffer | Uint8Array): Promise<NativePdfDocument> {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const store = new PdfObjectStore(bytes);
  await store.init();

  let title: string | undefined;
  let author: string | undefined;
  let creator: string | undefined;
  let producer: string | undefined;

  const infoVal = await store.resolve(store.trailer.Info);
  if (isPlainDict(infoVal)) {
    const readStr = (v: PdfValue | undefined) =>
      isPdfString(v) ? decodeTextStringBytes(v.bytes).trim() || undefined : undefined;
    title = readStr(infoVal.Title);
    author = readStr(infoVal.Author);
    creator = readStr(infoVal.Creator);
    producer = readStr(infoVal.Producer);
  }

  const root = await store.resolve(store.trailer.Root);
  if (!isPlainDict(root) || !root.Pages) {
    return {
      pdfVersion: store.pdfVersion,
      pageCount: 0,
      title,
      author,
      creator,
      producer,
      isEncrypted: store.isEncrypted,
      pages: [],
    };
  }

  interface CollectedPage {
    dict: Record<string, PdfValue>;
    inheritedResources: Record<string, PdfValue>;
    pageWidth: number;
    pageHeight: number;
  }

  const pageNodes: CollectedPage[] = [];
  const visitedNodes = new Set<string>();

  const parseMediaBoxSize = async (
    boxVal: PdfValue | undefined,
    fallbackW: number,
    fallbackH: number
  ): Promise<{ w: number; h: number }> => {
    const resolved = await store.resolve(boxVal);
    if (Array.isArray(resolved) && resolved.length >= 4) {
      const w = Math.abs((Number(resolved[2]) || 0) - (Number(resolved[0]) || 0));
      const h = Math.abs((Number(resolved[3]) || 0) - (Number(resolved[1]) || 0));
      if (w > 100 && h > 100) return { w, h };
    }
    return { w: fallbackW, h: fallbackH };
  };

  const collectPages = async (
    nodeVal: PdfValue,
    parentResources: Record<string, PdfValue>,
    parentWidth: number,
    parentHeight: number
  ) => {
    const node = await store.resolve(nodeVal);
    if (!isPlainDict(node)) return;

    let mergedResources = { ...parentResources };
    const ownResources = await store.resolve(node.Resources);
    if (isPlainDict(ownResources)) {
      mergedResources = { ...mergedResources, ...ownResources };
    }

    const { w: pageWidth, h: pageHeight } = await parseMediaBoxSize(
      node.MediaBox || node.CropBox,
      parentWidth,
      parentHeight
    );

    const typeVal = await store.resolve(node.Type);
    const typeName = isPdfName(typeVal) ? typeVal.value : '';

    if (typeName === 'Page' || (!node.Kids && node.Contents)) {
      pageNodes.push({ dict: node, inheritedResources: mergedResources, pageWidth, pageHeight });
      return;
    }

    const kids = await store.resolve(node.Kids);
    if (Array.isArray(kids)) {
      for (const kid of kids) {
        const key = isPdfRef(kid) ? `${kid.obj}:${kid.gen}` : String(pageNodes.length);
        if (isPdfRef(kid)) {
          if (visitedNodes.has(key)) continue;
          visitedNodes.add(key);
        }
        await collectPages(kid, mergedResources, pageWidth, pageHeight);
      }
    }
  };

  await collectPages(root.Pages, {}, 595.28, 841.89);

  const fontCache = new Map<string, FontMapEntry>();
  const decodedImageCache = new Map<string, { dataUrl: string | null; unsupported: boolean }>();

  const loadFontEntry = async (fontVal: PdfValue, cacheKey?: string): Promise<FontMapEntry> => {
    if (cacheKey && fontCache.has(cacheKey)) {
      return fontCache.get(cacheKey)!;
    }

    const fontDict = await store.resolve(fontVal);
    const entry: FontMapEntry = {
      toUnicode: null,
      codeByteLength: 1,
      baseEncoding: 'winansi',
      differences: new Map(),
      isTwoByte: false,
      isBold: false,
      isItalic: false,
      fontFamily: 'sans',
    };

    if (!isPlainDict(fontDict)) return entry;

    const inspectFontName = (nameStr: string) => {
      if (/bold|black|heavy|demi|semibold|extrabold/i.test(nameStr)) entry.isBold = true;
      if (/italic|oblique|slant/i.test(nameStr)) entry.isItalic = true;
      if (/times|georgia|garamond|cambria|palatino|serif|minion|book/i.test(nameStr)) {
        entry.fontFamily = 'serif';
      } else if (/courier|consolas|mono|menlo/i.test(nameStr)) {
        entry.fontFamily = 'mono';
      }
    };

    const baseFont = await store.resolve(fontDict.BaseFont);
    if (isPdfName(baseFont)) {
      inspectFontName(baseFont.value);
    }

    const inspectDescriptor = async (descVal: PdfValue | undefined) => {
      const desc = await store.resolve(descVal);
      if (!isPlainDict(desc)) return;
      if (isPdfName(desc.FontName)) inspectFontName(desc.FontName.value);
      if (typeof desc.FontWeight === 'number' && desc.FontWeight >= 600) entry.isBold = true;
      if (typeof desc.ItalicAngle === 'number' && desc.ItalicAngle <= -3) entry.isItalic = true;
      if (typeof desc.Flags === 'number') {
        if ((desc.Flags & 1) !== 0) entry.fontFamily = 'mono';
        else if ((desc.Flags & 2) !== 0) entry.fontFamily = 'serif';
        if ((desc.Flags & 64) !== 0) entry.isItalic = true;
        if ((desc.Flags & 262144) !== 0) entry.isBold = true;
      }
    };

    await inspectDescriptor(fontDict.FontDescriptor);

    const subtype = await store.resolve(fontDict.Subtype);
    if (isPdfName(subtype) && subtype.value === 'Type0') {
      entry.isTwoByte = true;
      entry.codeByteLength = 2;
      const descFonts = await store.resolve(fontDict.DescendantFonts);
      if (Array.isArray(descFonts) && descFonts.length > 0) {
        const cidFont = await store.resolve(descFonts[0]);
        if (isPlainDict(cidFont)) {
          const cidBase = await store.resolve(cidFont.BaseFont);
          if (isPdfName(cidBase)) inspectFontName(cidBase.value);
          await inspectDescriptor(cidFont.FontDescriptor);
        }
      }
    }

    const encVal = await store.resolve(fontDict.Encoding);
    if (isPdfName(encVal)) {
      if (encVal.value.includes('Identity')) {
        entry.isTwoByte = true;
        entry.codeByteLength = 2;
      } else if (encVal.value === 'MacRomanEncoding') {
        entry.baseEncoding = 'macroman';
      }
    } else if (isPlainDict(encVal)) {
      const baseEnc = await store.resolve(encVal.BaseEncoding);
      if (isPdfName(baseEnc) && baseEnc.value === 'MacRomanEncoding') {
        entry.baseEncoding = 'macroman';
      }
      const diffs = await store.resolve(encVal.Differences);
      if (Array.isArray(diffs)) {
        let code = 0;
        for (const item of diffs) {
          if (typeof item === 'number') {
            code = item;
          } else if (isPdfName(item)) {
            const mapped = GLYPH_NAME_TO_CHAR[item.value];
            if (mapped) {
              entry.differences.set(code, mapped);
            }
            code++;
          }
        }
      }
    }

    const toUnicodeObj = await store.resolve(fontDict.ToUnicode);
    if (isPdfStream(toUnicodeObj)) {
      const cmapBytes = await store.decodeStream(toUnicodeObj);
      const parsed = parseToUnicodeCMap(cmapBytes);
      entry.toUnicode = parsed.map;
      entry.codeByteLength = parsed.byteLen;
    }

    if (cacheKey) fontCache.set(cacheKey, entry);
    return entry;
  };

  const resolveResourcesFontsAndXObjects = async (resDict: Record<string, PdfValue>) => {
    const fonts = new Map<string, FontMapEntry>();
    const xobjects = new Map<string, { stream: PdfStream; key: string }>();

    const fontTable = await store.resolve(resDict.Font);
    if (isPlainDict(fontTable)) {
      for (const [name, refOrDict] of Object.entries(fontTable)) {
        const key = isPdfRef(refOrDict) ? `${refOrDict.obj}:${refOrDict.gen}` : undefined;
        fonts.set(name, await loadFontEntry(refOrDict, key));
      }
    }

    const xobjTable = await store.resolve(resDict.XObject);
    if (isPlainDict(xobjTable)) {
      for (const [name, refOrObj] of Object.entries(xobjTable)) {
        const key = isPdfRef(refOrObj) ? `${refOrObj.obj}:${refOrObj.gen}` : name;
        const resolved = await store.resolve(refOrObj);
        if (isPdfStream(resolved)) {
          xobjects.set(name, { stream: resolved, key });
        }
      }
    }

    return { fonts, xobjects };
  };

  const extractContentItems = async (
    streamBytes: Uint8Array,
    resDict: Record<string, PdfValue>,
    initialCtm: Matrix6,
    items: NativePdfTextItem[],
    images: NativePdfImageItem[],
    stateFlags: { hasUnsupportedImages: boolean },
    depth: number
  ): Promise<void> => {
    if (depth > 6) return;
    const { fonts, xobjects } = await resolveResourcesFontsAndXObjects(resDict);
    const tokens = tokenizeContentStream(streamBytes);

    const gStack: Array<{
      ctm: Matrix6;
      fontSize: number;
      leading: number;
      fontName: string;
      hScale: number;
      fillColor?: string;
    }> = [];
    let ctm: Matrix6 = [...initialCtm] as Matrix6;
    let tm: Matrix6 = [1, 0, 0, 1, 0, 0];
    let tlm: Matrix6 = [1, 0, 0, 1, 0, 0];
    let inText = false;
    let fontSize = 11;
    let leading = 14;
    let fontName = '';
    let hScale = 1;
    let fillColor: string | undefined;

    const operands: PdfValue[] = [];

    const emitString = (pdfStr: PdfString, addEOL: boolean) => {
      const font = fonts.get(fontName);
      const decoded = decodePdfTextBytesWithFont(pdfStr.bytes, font);
      if (!decoded) return;

      const combined = multiplyMatrices(tm, ctm);
      const effSize = Math.hypot(combined[0], combined[1]) || Math.hypot(combined[2], combined[3]) || fontSize || 11;
      const height = Math.max(4, Math.abs(effSize > 1.5 ? effSize : fontSize));
      const estWidth = decoded.length * height * 0.48 * hScale;
      const isMatrixSkewedItalic = Math.abs(combined[2]) > Math.max(0.15, effSize * 0.12);

      items.push({
        str: decoded,
        x: combined[4],
        y: combined[5],
        width: estWidth,
        height,
        hasEOL: addEOL,
        bold: font?.isBold || false,
        italic: Boolean(font?.isItalic || isMatrixSkewedItalic),
        color: fillColor,
        fontFamily: font?.fontFamily || 'sans',
      });

      tm[4] += estWidth / Math.max(0.01, Math.hypot(ctm[0], ctm[1]) || 1);
    };

    for (const tok of tokens) {
      if (!isOperator(tok)) {
        operands.push(tok);
        continue;
      }

      const op = tok.op;

      if (op === 'q') {
        gStack.push({ ctm: [...ctm] as Matrix6, fontSize, leading, fontName, hScale, fillColor });
      } else if (op === 'Q') {
        const prev = gStack.pop();
        if (prev) {
          ctm = prev.ctm;
          fontSize = prev.fontSize;
          leading = prev.leading;
          fontName = prev.fontName;
          hScale = prev.hScale;
          fillColor = prev.fillColor;
        }
      } else if (op === 'cm' && operands.length >= 6) {
        const m: Matrix6 = [
          Number(operands[operands.length - 6]) || 0,
          Number(operands[operands.length - 5]) || 0,
          Number(operands[operands.length - 4]) || 0,
          Number(operands[operands.length - 3]) || 0,
          Number(operands[operands.length - 2]) || 0,
          Number(operands[operands.length - 1]) || 0,
        ];
        ctm = multiplyMatrices(m, ctm);
      } else if (op === 'rg' && operands.length >= 3) {
        fillColor = rgbToCleanHex(
          Number(operands[operands.length - 3]) || 0,
          Number(operands[operands.length - 2]) || 0,
          Number(operands[operands.length - 1]) || 0
        );
      } else if (op === 'g' && operands.length >= 1) {
        const g = Number(operands[operands.length - 1]) || 0;
        fillColor = rgbToCleanHex(g, g, g);
      } else if (op === 'k' && operands.length >= 4) {
        const c = Number(operands[operands.length - 4]) || 0;
        const m = Number(operands[operands.length - 3]) || 0;
        const y = Number(operands[operands.length - 2]) || 0;
        const k = Number(operands[operands.length - 1]) || 0;
        fillColor = rgbToCleanHex((1 - c) * (1 - k), (1 - m) * (1 - k), (1 - y) * (1 - k));
      } else if (op === 'BT') {
        inText = true;
        tm = [1, 0, 0, 1, 0, 0];
        tlm = [1, 0, 0, 1, 0, 0];
      } else if (op === 'ET') {
        inText = false;
      } else if (op === 'Tf' && operands.length >= 2) {
        const fn = operands[operands.length - 2];
        const sz = Number(operands[operands.length - 1]);
        if (isPdfName(fn)) fontName = fn.value;
        if (Number.isFinite(sz) && sz > 0) fontSize = sz;
      } else if (op === 'TL' && operands.length >= 1) {
        const ld = Number(operands[operands.length - 1]);
        if (Number.isFinite(ld)) leading = ld;
      } else if (op === 'Tz' && operands.length >= 1) {
        const sc = Number(operands[operands.length - 1]);
        if (Number.isFinite(sc) && sc > 0) hScale = sc / 100;
      } else if (op === 'Tm' && operands.length >= 6) {
        const m: Matrix6 = [
          Number(operands[operands.length - 6]) || 0,
          Number(operands[operands.length - 5]) || 0,
          Number(operands[operands.length - 4]) || 0,
          Number(operands[operands.length - 3]) || 0,
          Number(operands[operands.length - 2]) || 0,
          Number(operands[operands.length - 1]) || 0,
        ];
        tm = [...m] as Matrix6;
        tlm = [...m] as Matrix6;
      } else if ((op === 'Td' || op === 'TD') && operands.length >= 2) {
        const tx = Number(operands[operands.length - 2]) || 0;
        const ty = Number(operands[operands.length - 1]) || 0;
        if (op === 'TD') leading = -ty;
        const nextTlm = multiplyMatrices([1, 0, 0, 1, tx, ty], tlm);
        tlm = nextTlm;
        tm = [...nextTlm] as Matrix6;
      } else if (op === 'T*') {
        const nextTlm = multiplyMatrices([1, 0, 0, 1, 0, -leading], tlm);
        tlm = nextTlm;
        tm = [...nextTlm] as Matrix6;
      } else if (op === 'Tj' && inText && operands.length >= 1) {
        const s = operands[operands.length - 1];
        if (isPdfString(s)) emitString(s, false);
      } else if (op === "'" && inText && operands.length >= 1) {
        const nextTlm = multiplyMatrices([1, 0, 0, 1, 0, -leading], tlm);
        tlm = nextTlm;
        tm = [...nextTlm] as Matrix6;
        const s = operands[operands.length - 1];
        if (isPdfString(s)) emitString(s, true);
      } else if (op === '"' && inText && operands.length >= 3) {
        const nextTlm = multiplyMatrices([1, 0, 0, 1, 0, -leading], tlm);
        tlm = nextTlm;
        tm = [...nextTlm] as Matrix6;
        const s = operands[operands.length - 1];
        if (isPdfString(s)) emitString(s, true);
      } else if (op === 'TJ' && inText && operands.length >= 1) {
        const arr = operands[operands.length - 1];
        if (Array.isArray(arr)) {
          const font = fonts.get(fontName);
          let chunkBuf = '';
          const combined = multiplyMatrices(tm, ctm);
          const effSize =
            Math.hypot(combined[0], combined[1]) || Math.hypot(combined[2], combined[3]) || fontSize || 11;
          const height = Math.max(4, Math.abs(effSize > 1.5 ? effSize : fontSize));
          const isMatrixSkewedItalic = Math.abs(combined[2]) > Math.max(0.15, effSize * 0.12);

          for (const elem of arr) {
            if (isPdfString(elem)) {
              chunkBuf += decodePdfTextBytesWithFont(elem.bytes, font);
            } else if (typeof elem === 'number' && elem <= -125) {
              if (chunkBuf && !chunkBuf.endsWith(' ')) {
                chunkBuf += ' ';
              }
            }
          }

          if (chunkBuf) {
            const estWidth = chunkBuf.length * height * 0.48 * hScale;
            items.push({
              str: chunkBuf,
              x: combined[4],
              y: combined[5],
              width: estWidth,
              height,
              hasEOL: false,
              bold: font?.isBold || false,
              italic: Boolean(font?.isItalic || isMatrixSkewedItalic),
              color: fillColor,
              fontFamily: font?.fontFamily || 'sans',
            });
            tm[4] += estWidth / Math.max(0.01, Math.hypot(ctm[0], ctm[1]) || 1);
          }
        }
      } else if (op === 'Do' && operands.length >= 1) {
        const xName = operands[operands.length - 1];
        if (isPdfName(xName)) {
          const entry = xobjects.get(xName.value);
          if (entry) {
            const subtype = await store.resolve(entry.stream.dict.Subtype);
            if (isPdfName(subtype) && subtype.value === 'Form') {
              const formBytes = await store.decodeStream(entry.stream);
              const formRes = (await store.resolve(entry.stream.dict.Resources)) as Record<string, PdfValue>;
              const formMatrixArr = await store.resolve(entry.stream.dict.Matrix);
              let formCtm = [...ctm] as Matrix6;
              if (Array.isArray(formMatrixArr) && formMatrixArr.length === 6) {
                formCtm = multiplyMatrices(
                  [
                    Number(formMatrixArr[0]) || 1,
                    Number(formMatrixArr[1]) || 0,
                    Number(formMatrixArr[2]) || 0,
                    Number(formMatrixArr[3]) || 1,
                    Number(formMatrixArr[4]) || 0,
                    Number(formMatrixArr[5]) || 0,
                  ],
                  ctm
                );
              }
              await extractContentItems(
                formBytes,
                isPlainDict(formRes) ? { ...resDict, ...formRes } : resDict,
                formCtm,
                items,
                images,
                stateFlags,
                depth + 1
              );
            } else if (isPdfName(subtype) && subtype.value === 'Image') {
              const dispW = Math.hypot(ctm[0], ctm[1]);
              const dispH = Math.hypot(ctm[2], ctm[3]);
              if (dispW >= 18 && dispH >= 18) {
                let decoded = decodedImageCache.get(entry.key);
                if (!decoded) {
                  decoded = await decodeImageXObject(store, entry.stream);
                  decodedImageCache.set(entry.key, decoded);
                }
                if (decoded.unsupported) {
                  stateFlags.hasUnsupportedImages = true;
                }
                if (decoded.dataUrl) {
                  const cornersY = [
                    ctm[5],
                    ctm[5] + ctm[1],
                    ctm[5] + ctm[3],
                    ctm[5] + ctm[1] + ctm[3],
                  ];
                  const cornersX = [
                    ctm[4],
                    ctm[4] + ctm[0],
                    ctm[4] + ctm[2],
                    ctm[4] + ctm[0] + ctm[2],
                  ];
                  const minX = Math.min(...cornersX);
                  const minY = Math.min(...cornersY);
                  const maxY = Math.max(...cornersY);
                  images.push({
                    dataUrl: decoded.dataUrl,
                    x: minX,
                    y: minY,
                    yTop: maxY,
                    width: dispW,
                    height: dispH,
                  });
                }
              }
            }
          }
        }
      }

      operands.length = 0;
    }
  };

  const pages: NativePdfPage[] = [];
  for (const pageNode of pageNodes) {
    const contentsVal = await store.resolve(pageNode.dict.Contents);
    const streamChunks: Uint8Array[] = [];

    if (isPdfStream(contentsVal)) {
      streamChunks.push(await store.decodeStream(contentsVal));
    } else if (Array.isArray(contentsVal)) {
      for (const item of contentsVal) {
        const resolved = await store.resolve(item);
        if (isPdfStream(resolved)) {
          streamChunks.push(await store.decodeStream(resolved));
        }
      }
    }

    const items: NativePdfTextItem[] = [];
    const images: NativePdfImageItem[] = [];
    const stateFlags = { hasUnsupportedImages: false };

    if (streamChunks.length > 0) {
      let combinedStream: Uint8Array;
      if (streamChunks.length === 1) {
        combinedStream = streamChunks[0];
      } else {
        const total = streamChunks.reduce((acc, c) => acc + c.length + 1, 0);
        combinedStream = new Uint8Array(total);
        let pos = 0;
        for (const chunk of streamChunks) {
          combinedStream.set(chunk, pos);
          pos += chunk.length;
          combinedStream[pos++] = 0x0a;
        }
      }
      await extractContentItems(
        combinedStream,
        pageNode.inheritedResources,
        [1, 0, 0, 1, 0, 0],
        items,
        images,
        stateFlags,
        0
      );
    }

    pages.push({
      pageWidth: pageNode.pageWidth,
      pageHeight: pageNode.pageHeight,
      items,
      images,
      hasUnsupportedImages: stateFlags.hasUnsupportedImages,
    });
  }

  return {
    pdfVersion: store.pdfVersion,
    pageCount: pages.length || (pageNodes.length || 1),
    title,
    author,
    creator,
    producer,
    isEncrypted: store.isEncrypted,
    pages,
  };
}
