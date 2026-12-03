/**
 * Mini PDF writer tanpa dependensi.
 * Mendukung font Base14 (fallback) maupun TrueType (.ttf) yang di-embed (WinAnsiEncoding),
 * teks, garis, dan blok warna/abu-abu.
 */

export type PdfFont = 'regular' | 'bold' | 'heading' | 'mono' | 'monoBold';
export type PdfAlign = 'left' | 'right' | 'center';

export type PdfTextOptions = {
  font?: PdfFont;
  size?: number;
  align?: PdfAlign;
  /** Skala abu-abu 0..1 untuk warna teks (diabaikan jika `rgb` diisi). */
  gray?: number;
  /** Warna RGB 0..1, misal [0.06, 0.30, 0.51] untuk #0f4c81. */
  rgb?: [number, number, number];
};

export type PdfEmbeddedFonts = {
  regular?: Uint8Array;
  bold?: Uint8Array;
  heading?: Uint8Array;
};

export type PdfPageOptions = {
  width?: number;
  height?: number;
  margin?: number;
  fonts?: PdfEmbeddedFonts;
};

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const FONT_RESOURCE: Record<PdfFont, string> = {
  regular: 'F1',
  bold: 'F2',
  heading: 'F5',
  mono: 'F3',
  monoBold: 'F4',
};
const MONO_FONTS: PdfFont[] = ['mono', 'monoBold'];

const encoder = new TextEncoder();

// Mapping Unicode -> kode WinAnsi (0x80..0x9F)
const WINANSI_EXTRA: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85,
  0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a,
  0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92,
  0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
  0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c,
  0x017e: 0x9e, 0x0178: 0x9f,
};

function sanitize(value: string): string {
  return String(value ?? '')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/[\u00b7\u2022]/g, '-')
    .replace(/[^\x20-\x7e\xa0-\xff]/g, '?');
}

function encodeWinAnsiBytes(value: string): number[] {
  const clean = sanitize(value);
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    if (code <= 0xff) {
      bytes.push(code);
    } else if (WINANSI_EXTRA[code] !== undefined) {
      bytes.push(WINANSI_EXTRA[code]);
    } else {
      bytes.push(0x3f); // '?'
    }
  }
  return bytes;
}

function escapePdfLiteral(bytes: number[]): string {
  let out = '';
  for (const b of bytes) {
    if (b === 0x5c) out += '\\\\';
    else if (b === 0x28) out += '\\(';
    else if (b === 0x29) out += '\\)';
    else if (b >= 0x20 && b <= 0x7e) out += String.fromCharCode(b);
    else out += `\\${b.toString(8).padStart(3, '0')}`;
  }
  return out;
}

/** Perkiraan lebar Helvetica (1/1000 em) untuk fallback Base14. */
function fallbackGlyphWidth(code: number): number {
  if (code === 32) return 278;
  if (code >= 48 && code <= 57) return 556;
  if (code >= 65 && code <= 90) return 667;
  if (code >= 97 && code <= 122) {
    if ('ijl'.includes(String.fromCharCode(code))) return 222;
    if ('mw'.includes(String.fromCharCode(code))) return 833;
    return 500;
  }
  if (code === 46 || code === 44 || code === 58 || code === 59) return 278;
  if (code === 45 || code === 40 || code === 41) return 333;
  if (code === 38) return 667;
  return 556;
}

type ParsedTtf = {
  data: Uint8Array;
  psName: string;
  unitsPerEm: number;
  bbox: [number, number, number, number];
  ascender: number;
  descender: number;
  capHeight: number;
  italicAngle: number;
  stemV: number;
  flags: number;
  widths: number[]; // index 0..223 untuk charCode 32..255
};

function parseTrueType(ttf: Uint8Array, fallbackName: string): ParsedTtf | null {
  try {
    const view = new DataView(ttf.buffer, ttf.byteOffset, ttf.byteLength);
    const numTables = view.getUint16(4, false);
    const tables = new Map<string, { offset: number; length: number }>();

    for (let i = 0; i < numTables; i++) {
      const p = 12 + i * 16;
      const tag = String.fromCharCode(ttf[p], ttf[p + 1], ttf[p + 2], ttf[p + 3]);
      tables.set(tag, {
        offset: view.getUint32(p + 8, false),
        length: view.getUint32(p + 12, false),
      });
    }

    const head = tables.get('head');
    const hhea = tables.get('hhea');
    const maxp = tables.get('maxp');
    const hmtx = tables.get('hmtx');
    const cmap = tables.get('cmap');
    if (!head || !hhea || !maxp || !hmtx || !cmap) return null;

    const unitsPerEm = view.getUint16(head.offset + 18, false) || 1000;
    const scale = 1000 / unitsPerEm;
    const bbox: [number, number, number, number] = [
      Math.round(view.getInt16(head.offset + 36, false) * scale),
      Math.round(view.getInt16(head.offset + 38, false) * scale),
      Math.round(view.getInt16(head.offset + 40, false) * scale),
      Math.round(view.getInt16(head.offset + 42, false) * scale),
    ];

    const ascender = Math.round(view.getInt16(hhea.offset + 4, false) * scale);
    const descender = Math.round(view.getInt16(hhea.offset + 6, false) * scale);
    const numberOfHMetrics = view.getUint16(hhea.offset + 34, false);
    const numGlyphs = view.getUint16(maxp.offset + 4, false);

    // Baca advanceWidth tiap glyphId
    const advanceWidths = new Uint16Array(numGlyphs);
    let lastAdvance = 0;
    for (let g = 0; g < numGlyphs; g++) {
      if (g < numberOfHMetrics) {
        lastAdvance = view.getUint16(hmtx.offset + g * 4, false);
      }
      advanceWidths[g] = lastAdvance;
    }

    // Cari subtable cmap format 4 (Unicode BMP)
    const numSubtables = view.getUint16(cmap.offset + 2, false);
    let fmt4Offset = 0;
    for (let i = 0; i < numSubtables; i++) {
      const rec = cmap.offset + 4 + i * 8;
      const platformID = view.getUint16(rec, false);
      const encodingID = view.getUint16(rec + 2, false);
      const subOffset = cmap.offset + view.getUint32(rec + 4, false);
      const format = view.getUint16(subOffset, false);
      if (format === 4 && (platformID === 3 || platformID === 0)) {
        fmt4Offset = subOffset;
        if (platformID === 3 && encodingID === 1) break;
      }
    }
    if (!fmt4Offset) return null;

    const segCount = view.getUint16(fmt4Offset + 6, false) / 2;
    const endCodesOff = fmt4Offset + 14;
    const startCodesOff = endCodesOff + segCount * 2 + 2;
    const idDeltasOff = startCodesOff + segCount * 2;
    const idRangeOffsOff = idDeltasOff + segCount * 2;

    const unicodeToGlyph = (code: number): number => {
      for (let s = 0; s < segCount; s++) {
        const endCode = view.getUint16(endCodesOff + s * 2, false);
        if (code > endCode) continue;
        const startCode = view.getUint16(startCodesOff + s * 2, false);
        if (code < startCode) return 0;
        const idDelta = view.getInt16(idDeltasOff + s * 2, false);
        const idRangeOff = view.getUint16(idRangeOffsOff + s * 2, false);
        if (idRangeOff === 0) {
          return (code + idDelta) & 0xffff;
        }
        const glyphIdxAddr = idRangeOffsOff + s * 2 + idRangeOff + (code - startCode) * 2;
        const glyphId = view.getUint16(glyphIdxAddr, false);
        return glyphId === 0 ? 0 : (glyphId + idDelta) & 0xffff;
      }
      return 0;
    };

    // Hitung lebar karakter WinAnsi 32..255 (224 karakter)
    const widths: number[] = [];
    for (let code = 32; code <= 255; code++) {
      const gid = unicodeToGlyph(code);
      const rawW = gid < advanceWidths.length ? advanceWidths[gid] : advanceWidths[0] || 500;
      widths.push(Math.round(rawW * scale));
    }

    // Baca PostScript name dari tabel `name` (nameID = 6)
    let psName = fallbackName;
    const nameTbl = tables.get('name');
    if (nameTbl) {
      const count = view.getUint16(nameTbl.offset + 2, false);
      const strStorage = nameTbl.offset + view.getUint16(nameTbl.offset + 4, false);
      for (let i = 0; i < count; i++) {
        const rec = nameTbl.offset + 6 + i * 12;
        const platformID = view.getUint16(rec, false);
        const nameID = view.getUint16(rec + 6, false);
        const len = view.getUint16(rec + 8, false);
        const off = strStorage + view.getUint16(rec + 10, false);
        if (nameID === 6 && len > 0) {
          if (platformID === 1 || platformID === 3) {
            let s = '';
            if (platformID === 3) {
              for (let k = 0; k < len; k += 2) {
                s += String.fromCharCode(view.getUint16(off + k, false));
              }
            } else {
              for (let k = 0; k < len; k++) {
                s += String.fromCharCode(ttf[off + k]);
              }
            }
            const cleanPs = s.replace(/[^A-Za-z0-9_-]/g, '');
            if (cleanPs) {
              psName = cleanPs;
              break;
            }
          }
        }
      }
    }

    // CapHeight dari OS/2 jika tersedia
    let capHeight = Math.round(ascender * 0.72);
    let stemV = 80;
    const os2 = tables.get('OS/2');
    if (os2 && os2.length >= 90) {
      const ch = view.getInt16(os2.offset + 88, false);
      if (ch > 0) capHeight = Math.round(ch * scale);
      const weight = view.getUint16(os2.offset + 4, false);
      if (weight >= 600) stemV = 130;
    }

    return {
      data: ttf,
      psName,
      unitsPerEm,
      bbox,
      ascender,
      descender,
      capHeight,
      italicAngle: 0,
      stemV,
      flags: 32, // Nonsymbolic
      widths,
    };
  } catch {
    return null;
  }
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

export class PdfBuilder {
  readonly width: number;
  readonly height: number;
  readonly margin: number;
  readonly contentWidth: number;

  private pages: string[] = [];
  private current: string[] = [];
  private yValue: number;
  private pageOpen = false;
  private ttfRegular: ParsedTtf | null;
  private ttfBold: ParsedTtf | null;
  private ttfHeading: ParsedTtf | null;

  constructor(options: PdfPageOptions = {}) {
    this.width = options.width ?? A4_WIDTH;
    this.height = options.height ?? A4_HEIGHT;
    this.margin = options.margin ?? 40;
    this.contentWidth = this.width - this.margin * 2;
    this.yValue = this.height - this.margin;

    this.ttfRegular = options.fonts?.regular ? parseTrueType(options.fonts.regular, 'DMSans-Regular') : null;
    this.ttfBold = options.fonts?.bold ? parseTrueType(options.fonts.bold, 'DMSans-Bold') : null;
    this.ttfHeading = options.fonts?.heading
      ? parseTrueType(options.fonts.heading, 'Parkinsans-Bold')
      : this.ttfBold;

    this.newPage();
  }

  get y(): number {
    return this.yValue;
  }

  get bottom(): number {
    return this.margin + 22;
  }

  get pageCount(): number {
    return this.pages.length + (this.pageOpen ? 1 : 0);
  }

  private getParsedFont(font: PdfFont): ParsedTtf | null {
    if (font === 'regular') return this.ttfRegular;
    if (font === 'bold') return this.ttfBold ?? this.ttfRegular;
    if (font === 'heading') return this.ttfHeading ?? this.ttfBold ?? this.ttfRegular;
    return null;
  }

  private measure(value: string, font: PdfFont, size: number): number {
    if (MONO_FONTS.includes(font)) return sanitize(value).length * size * 0.6;
    const ttf = this.getParsedFont(font);
    const bytes = encodeWinAnsiBytes(value);
    if (ttf) {
      let units = 0;
      for (const b of bytes) {
        units += b >= 32 && b <= 255 ? ttf.widths[b - 32] : 500;
      }
      return (units / 1000) * size;
    }
    let units = 0;
    for (const b of bytes) units += fallbackGlyphWidth(b);
    return (units / 1000) * size * (font === 'bold' || font === 'heading' ? 1.04 : 1);
  }

  advance(height: number): void {
    this.yValue -= height;
  }

  newPage(): void {
    if (this.pageOpen) this.pages.push(this.current.join(''));
    this.current = [];
    this.yValue = this.height - this.margin;
    this.pageOpen = true;
  }

  ensureSpace(needed: number): boolean {
    if (this.yValue - needed >= this.bottom) return false;
    this.newPage();
    return true;
  }

  textWidth(value: string, font: PdfFont = 'regular', size = 9): number {
    return this.measure(value, font, size);
  }

  wrap(value: string, maxWidth: number, font: PdfFont = 'regular', size = 9): string[] {
    const words = sanitize(value).split(/\s+/).filter(Boolean);
    if (!words.length) return [''];
    const lines: string[] = [];
    let line = '';
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (this.measure(next, font, size) <= maxWidth) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      if (this.measure(word, font, size) <= maxWidth) {
        line = word;
        continue;
      }
      let chunk = '';
      for (const char of word) {
        if (this.measure(chunk + char, font, size) > maxWidth && chunk) {
          lines.push(chunk);
          chunk = char;
        } else {
          chunk += char;
        }
      }
      line = chunk;
    }
    if (line) lines.push(line);
    return lines;
  }

  text(value: string, x: number, y: number, options: PdfTextOptions = {}): void {
    const font = options.font ?? 'regular';
    const size = options.size ?? 9;
    const raw = sanitize(value);
    if (!raw) return;
    const width = this.measure(raw, font, size);
    let left = x;
    if (options.align === 'right') left = x - width;
    if (options.align === 'center') left = x - width / 2;

    const colorOp = options.rgb
      ? `${options.rgb[0].toFixed(3)} ${options.rgb[1].toFixed(3)} ${options.rgb[2].toFixed(3)} rg`
      : `${options.gray ?? 0.13} ${options.gray ?? 0.13} ${options.gray ?? 0.13} rg`;

    const bytes = encodeWinAnsiBytes(raw);
    this.current.push(
      `${colorOp} BT /${FONT_RESOURCE[font]} ${size} Tf 1 0 0 1 ${left.toFixed(2)} ${y.toFixed(2)} Tm (${escapePdfLiteral(bytes)}) Tj ET`,
    );
  }

  line(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    options: { width?: number; gray?: number; rgb?: [number, number, number] } = {},
  ): void {
    const strokeOp = options.rgb
      ? `${options.rgb[0].toFixed(3)} ${options.rgb[1].toFixed(3)} ${options.rgb[2].toFixed(3)} RG`
      : `${options.gray ?? 0.75} ${options.gray ?? 0.75} ${options.gray ?? 0.75} RG`;
    this.current.push(
      `${options.width ?? 0.5} w ${strokeOp} ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`,
    );
  }

  rect(
    x: number,
    y: number,
    width: number,
    height: number,
    options: { gray?: number; rgb?: [number, number, number] } = {},
  ): void {
    const fillOp = options.rgb
      ? `${options.rgb[0].toFixed(3)} ${options.rgb[1].toFixed(3)} ${options.rgb[2].toFixed(3)} rg`
      : `${options.gray ?? 0.95} ${options.gray ?? 0.95} ${options.gray ?? 0.95} rg`;
    this.current.push(`${fillOp} ${x.toFixed(2)} ${y.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re f`);
  }

  save(): ArrayBuffer {
    if (this.pageOpen) {
      this.pages.push(this.current.join(''));
      this.pageOpen = false;
    }
    const pages = this.pages.length ? this.pages : [''];

    // Susun object biner PDF agar mendukung embed stream TTF mentah
    const objChunks: Uint8Array[] = [];
    const addObj = (body: string | Uint8Array): number => {
      const id = objChunks.length + 1;
      const header = encoder.encode(`${id} 0 obj\n`);
      const footer = encoder.encode('\nendobj\n');
      const payload = typeof body === 'string' ? encoder.encode(body) : body;
      objChunks.push(concatBytes([header, payload, footer]));
      return id;
    };

    // 1: Catalog, 2: Pages (placeholder, diisi setelah semua page ID diketahui)
    addObj('<< /Type /Catalog /Pages 2 0 R >>');
    addObj(''); // placeholder Pages

    const buildTrueTypeObj = (ttf: ParsedTtf | null, baseFallback: string): number => {
      if (!ttf) {
        return addObj(`<< /Type /Font /Subtype /Type1 /BaseFont /${baseFallback} /Encoding /WinAnsiEncoding >>`);
      }
      const streamHeader = encoder.encode(`<< /Length ${ttf.data.length} /Length1 ${ttf.data.length} >>\nstream\n`);
      const streamFooter = encoder.encode('\nendstream');
      const fontFileId = addObj(concatBytes([streamHeader, ttf.data, streamFooter]));

      const descriptorId = addObj(
        `<< /Type /FontDescriptor /FontName /${ttf.psName} /Flags ${ttf.flags} /FontBBox [${ttf.bbox.join(' ')}] /ItalicAngle ${ttf.italicAngle} /Ascent ${ttf.ascender} /Descent ${ttf.descender} /CapHeight ${ttf.capHeight} /StemV ${ttf.stemV} /FontFile2 ${fontFileId} 0 R >>`,
      );

      const widthsId = addObj(`[${ttf.widths.join(' ')}]`);
      return addObj(
        `<< /Type /Font /Subtype /TrueType /BaseFont /${ttf.psName} /FirstChar 32 /LastChar 255 /Widths ${widthsId} 0 R /FontDescriptor ${descriptorId} 0 R /Encoding /WinAnsiEncoding >>`,
      );
    };

    const f1 = buildTrueTypeObj(this.ttfRegular, 'Helvetica');
    const f2 = buildTrueTypeObj(this.ttfBold ?? this.ttfRegular, 'Helvetica-Bold');
    const f3 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>');
    const f4 = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>');
    const f5 =
      this.ttfHeading === (this.ttfBold ?? this.ttfRegular)
        ? f2
        : buildTrueTypeObj(this.ttfHeading, 'Helvetica-Bold');

    const fontDict = `/Font << /F1 ${f1} 0 R /F2 ${f2} 0 R /F3 ${f3} 0 R /F4 ${f4} 0 R /F5 ${f5} 0 R >>`;

    const pageIds: number[] = [];
    pages.forEach((stream, index) => {
      const footer = `0.45 0.45 0.45 rg BT /F1 8 Tf 1 0 0 1 ${(this.width / 2).toFixed(2)} ${(this.margin - 12).toFixed(2)} Tm (Hal. ${index + 1} / ${pages.length}) Tj ET`;
      const body = `${stream}${stream ? '\n' : ''}${footer}`;
      const bodyBytes = encoder.encode(body);
      const contentId = addObj(
        concatBytes([
          encoder.encode(`<< /Length ${bodyBytes.length} >>\nstream\n`),
          bodyBytes,
          encoder.encode('\nendstream'),
        ]),
      );
      const pageId = addObj(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.width.toFixed(2)} ${this.height.toFixed(2)}] /Resources << ${fontDict} >> /Contents ${contentId} 0 R >>`,
      );
      pageIds.push(pageId);
    });

    // Isi object #2 (Pages)
    const kids = pageIds.map((id) => `${id} 0 R`).join(' ');
    objChunks[1] = encoder.encode(`2 0 obj\n<< /Type /Pages /Kids [${kids}] /Count ${pageIds.length} >>\nendobj\n`);

    const header = encoder.encode('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    let offset = header.length;
    const offsets: number[] = [];
    for (const chunk of objChunks) {
      offsets.push(offset);
      offset += chunk.length;
    }

    let xref = `xref\n0 ${objChunks.length + 1}\n0000000000 65535 f \n`;
    for (const off of offsets) {
      xref += `${String(off).padStart(10, '0')} 00000 n \n`;
    }
    xref += `trailer\n<< /Size ${objChunks.length + 1} /Root 1 0 R >>\nstartxref\n${offset}\n%%EOF\n`;

    const finalBytes = concatBytes([header, ...objChunks, encoder.encode(xref)]);
    return finalBytes.buffer as ArrayBuffer;
  }
}