import test from 'node:test';
import assert from 'node:assert/strict';
import { PdfBuilder } from '../src/lib/pdf';

function decode(bytes: ArrayBuffer): string {
  return new TextDecoder('latin1').decode(bytes);
}

test('pdf builder: dokumen valid, teks aman, xref benar', () => {
  const pdf = new PdfBuilder();
  pdf.text('Laporan Laba Rugi', 40, pdf.y - 10, { font: 'bold', size: 16 });
  pdf.advance(24);
  pdf.rect(40, pdf.y - 18, 300, 18, { gray: 0.9 });
  pdf.text('Potongan Biaya Admin Marketplace (rincian)', 44, pdf.y - 12);
  pdf.advance(18);
  pdf.text('Rp 1.234.567 - catatan – uji', 500, pdf.y, { font: 'mono', align: 'right' });

  const text = decode(pdf.save());
  const xref = Number(text.match(/startxref\n(\d+)/)?.[1]);

  assert.ok(text.startsWith('%PDF-1.4'));
  assert.ok(text.trimEnd().endsWith('%%EOF'));
  assert.ok(text.includes('Laporan Laba Rugi'));
  assert.ok(text.includes('Potongan Biaya Admin Marketplace \\(rincian\\)'));
  assert.ok(text.includes('catatan - uji'));
  assert.ok(text.includes('/Count 1'));
  assert.equal(text.slice(xref, xref + 4), 'xref');
});

test('pdf builder: page break dan nomor halaman', () => {
  const pdf = new PdfBuilder();
  for (let index = 0; index < 80; index++) {
    if (pdf.ensureSpace(18)) pdf.text('Header lanjutan', 40, pdf.y - 10, { size: 8 });
    pdf.text(`Baris ${index}`, 40, pdf.y - 10);
    pdf.advance(18);
  }
  const total = pdf.pageCount;
  const text = decode(pdf.save());

  assert.ok(total >= 2);
  assert.ok(text.includes(`(Hal. 1 / ${total})`));
  assert.ok(text.includes(`(Hal. ${total} / ${total})`));
  assert.ok(text.includes('/Count ' + total));
  assert.ok(text.includes('Baris 79'));
});
