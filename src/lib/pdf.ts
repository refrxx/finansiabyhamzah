/**
 * Mini PDF writer tanpa dependensi. Cukup untuk laporan tabel A4:
 * font base14 (Helvetica/Courier), teks, garis, dan blok abu-abu.
 * Semua teks disanitasi ke ASCII agar aman dengan WinAnsiEncoding.
 */

export type PdfFont = 'regular' | 'bold' | 'mono' | 'monoBold';
export type PdfAlign = 'left' | 'right' | 'center';

export type PdfTextOptions = {
  font?: PdfFont;
  size?: number;
  align?: PdfAlign;
  /** Skala abu-abu 0..1 untuk warna teks. */
  gray?: number;
};

export type PdfPageOptions = {
  width?: number;
  height?: number;
  margin?: number;
};

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;
const FONT_RESOURCE: Record<PdfFont, string> = {
  regular: 'F1',
  bold: 'F2',
  mono: 'F3',
  monoBold: 'F4',
};
const MONO_FONTS: PdfFont[] = ['mono', 'monoBold'];

const encoder = new TextEncoder();

function sanitize(value: string): string {
  return String(value ?? '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u00b7\u2022]/g, '-')
    .replace(/[^\x20-\x7e]/g, '?');
}

function escapePdfText(value: string): string {
  return sanitize(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/** Perkiraan lebar Helvetica (1/1000 em) — cukup akurat untuk wrap & rata kanan. */
function glyphWidth(code: number): number {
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

function measure(value: string, font: PdfFont, size: number): number {
  if (MONO_FONTS.includes(font)) return sanitize(value).length * size * 0.6;
  let units = 0;
  for (const char of sanitize(value)) units += glyphWidth(char.charCodeAt(0));
  return (units / 1000) * size * (font === 'bold' ? 1.04 : 1);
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

  constructor(options: PdfPageOptions = {}) {
    this.width = options.width ?? A4_WIDTH;
    this.height = options.height ?? A4_HEIGHT;
    this.margin = options.margin ?? 40;
    this.contentWidth = this.width - this.margin * 2;
    this.yValue = this.height - this.margin;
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

  /** Turunkan kursor sebesar `height` tanpa menggambar apa pun. */
  advance(height: number): void {
    this.yValue -= height;
  }

  newPage(): void {
    if (this.pageOpen) this.pages.push(this.current.join(''));
    this.current = [];
    this.yValue = this.height - this.margin;
    this.pageOpen = true;
  }

  /** Sisipkan halaman baru bila ruang kurang. Return true kalau pindah halaman. */
  ensureSpace(needed: number): boolean {
    if (this.yValue - needed >= this.bottom) return false;
    this.newPage();
    return true;
  }

  textWidth(value: string, font: PdfFont = 'regular', size = 9): number {
    return measure(value, font, size);
  }

  wrap(value: string, maxWidth: number, font: PdfFont = 'regular', size = 9): string[] {
    const words = sanitize(value).split(/\s+/).filter(Boolean);
    if (!words.length) return [''];
    const lines: string[] = [];
    let line = '';
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next, font, size) <= maxWidth) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      if (measure(word, font, size) <= maxWidth) {
        line = word;
        continue;
      }
      let chunk = '';
      for (const char of word) {
        if (measure(chunk + char, font, size) > maxWidth && chunk) {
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

  /** Teks pada posisi baseline `y`. Untuk align right/center, `x` jadi titik acuan. */
  text(value: string, x: number, y: number, options: PdfTextOptions = {}): void {
    const font = options.font ?? 'regular';
    const size = options.size ?? 9;
    const raw = sanitize(value);
    if (!raw) return;
    const width = measure(raw, font, size);
    let left = x;
    if (options.align === 'right') left = x - width;
    if (options.align === 'center') left = x - width / 2;
    const gray = options.gray ?? 0.13;
    this.current.push(
      `${gray} ${gray} ${gray} rg BT /${FONT_RESOURCE[font]} ${size} Tf 1 0 0 1 ${left.toFixed(2)} ${y.toFixed(2)} Tm (${escapePdfText(raw)}) Tj ET`,
    );
  }

  line(x1: number, y1: number, x2: number, y2: number, options: { width?: number; gray?: number } = {}): void {
    const gray = options.gray ?? 0.75;
    this.current.push(
      `${options.width ?? 0.5} w ${gray} ${gray} ${gray} RG ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`,
    );
  }

  /** Kotak terisi. `y` adalah sisi bawah. */
  rect(x: number, y: number, width: number, height: number, options: { gray?: number } = {}): void {
    const gray = options.gray ?? 0.95;
    this.current.push(`${gray} ${gray} ${gray} rg ${x.toFixed(2)} ${y.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re f`);
  }

  save(): ArrayBuffer {
    if (this.pageOpen) {
      this.pages.push(this.current.join(''));
      this.pageOpen = false;
    }
    const pages = this.pages.length ? this.pages : [''];

    const pageObjects: string[] = [];
    const contentObjects: string[] = [];
    const firstPageId = 7;

    pages.forEach((stream, index) => {
      const pageId = firstPageId + index * 2;
      const contentId = pageId + 1;
      const footer = `0.45 0.45 0.45 rg BT /F1 8 Tf 1 0 0 1 ${(this.width / 2).toFixed(2)} ${(this.margin - 12).toFixed(2)} Tm (Hal. ${index + 1} / ${pages.length}) Tj ET`;
      const body = `${stream}${stream ? '\n' : ''}${footer}`;
      pageObjects.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.width.toFixed(2)} ${this.height.toFixed(2)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >> >> /Contents ${contentId} 0 R >>`,
      );
      contentObjects.push(`<< /Length ${encoder.encode(body).length} >>\nstream\n${body}\nendstream`);
    });

    const kids = pages.map((_, index) => `${firstPageId + index * 2} 0 R`).join(' ');
    const objects: string[] = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>',
    ];
    for (let index = 0; index < pages.length; index++) {
      objects.push(pageObjects[index], contentObjects[index]);
    }

    let out = '%PDF-1.4\n';
    let bytes = encoder.encode(out).length;
    const offsets: number[] = [];
    objects.forEach((object, index) => {
      offsets.push(bytes);
      const chunk = `${index + 1} 0 obj\n${object}\nendobj\n`;
      out += chunk;
      bytes += encoder.encode(chunk).length;
    });

    const xrefOffset = bytes;
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (const offset of offsets) {
      out += `${String(offset).padStart(10, '0')} 00000 n \n`;
    }
    out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
    return encoder.encode(out).buffer as ArrayBuffer;
  }
}
