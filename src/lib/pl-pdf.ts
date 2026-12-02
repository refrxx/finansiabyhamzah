import { PdfBuilder } from './pdf';
import type { PlReport } from './queries';
import { formatDeltaSigned, formatPercent, formatRupiahSigned } from './money';
import { periodLabel, periodRange, shiftPeriod, todayISO } from './date';
import { formatDateShort } from './ui';

/** Render laporan laba rugi ke PDF A4 (satu/lebih halaman). */
export function renderPlPdf(report: PlReport, period: string): ArrayBuffer {
  const previous = shiftPeriod(period, -1);
  const { from, to } = periodRange(period);
  const pdf = new PdfBuilder();
  const left = pdf.margin;
  const right = pdf.width - pdf.margin;
  const columns = {
    label: left + 4,
    current: left + 330,
    previous: left + 425,
    delta: right - 4,
  };
  const labelWidth = columns.current - columns.label - 105;

  const drawTableHeader = () => {
    const height = 20;
    pdf.rect(left, pdf.y - height, pdf.contentWidth, height, { gray: 0.91 });
    const baseline = pdf.y - 13.5;
    pdf.text('Pos Akun Keuangan', columns.label, baseline, { font: 'bold', size: 9 });
    pdf.text(periodLabel(period), columns.current, baseline, { font: 'bold', size: 9, align: 'right' });
    pdf.text(periodLabel(previous), columns.previous, baseline, { font: 'bold', size: 9, align: 'right' });
    pdf.text('Selisih', columns.delta, baseline, { font: 'bold', size: 9, align: 'right' });
    pdf.advance(height);
  };

  pdf.text('Laporan Laba Rugi', left, pdf.y - 8, { font: 'bold', size: 18 });
  pdf.text('Dalam Rupiah (IDR)', right, pdf.y - 8, { size: 9, align: 'right', gray: 0.4 });
  pdf.text(`Periode ${periodLabel(period)} - ${formatDateShort(from)} s/d ${formatDateShort(to)}`, left, pdf.y - 26, { size: 10, gray: 0.35 });
  pdf.text(`Dibuat ${formatDateShort(todayISO())}`, right, pdf.y - 26, { size: 8, align: 'right', gray: 0.5 });
  pdf.line(left, pdf.y - 36, right, pdf.y - 36, { gray: 0.3, width: 1 });
  pdf.advance(48);

  drawTableHeader();

  for (const row of report.rows) {
    if (row.section) {
      if (pdf.ensureSpace(18)) drawTableHeader();
      const top = pdf.y;
      pdf.rect(left, top - 18, pdf.contentWidth, 18, { gray: 0.88 });
      pdf.text(row.label, columns.label, top - 12.5, { font: 'bold', size: 8.5 });
      pdf.advance(18);
      continue;
    }

    const lines = pdf.wrap(row.label, labelWidth, 'regular', 9);
    const details = (row.detailInPdf ? row.breakdown ?? [] : []).map((item) => ({
      amount: item.amount,
      lines: pdf.wrap(item.label, labelWidth - 22, 'regular', 8.5),
    }));
    const detailLineCount = details.reduce((sum, item) => sum + item.lines.length, 0);
    const height = lines.length * 11 + detailLineCount * 10 + 8;
    if (pdf.ensureSpace(height)) drawTableHeader();

    const top = pdf.y;
    const isNetProfit = row.label === 'LABA BERSIH USAHA';
    const fill = isNetProfit ? 0.9 : row.total ? 0.95 : undefined;
    if (fill !== undefined) pdf.rect(left, top - height, pdf.contentWidth, height, { gray: fill });

    const labelFont = row.total ? 'bold' : 'regular';
    lines.forEach((line, index) => {
      pdf.text(line, columns.label + (row.total || row.section ? 0 : 14), top - 12 - index * 11, {
        font: labelFont,
        size: 9,
        gray: isNetProfit ? 0.08 : 0.13,
      });
    });

    let detailY = top - 12 - lines.length * 11;
    for (const detail of details) {
      pdf.text(detail.lines[0], columns.label + 22, detailY, { size: 8.5, gray: 0.5 });
      pdf.text(formatRupiahSigned(detail.amount), columns.current, detailY, { font: 'mono', size: 8.5, align: 'right', gray: 0.4 });
      for (let index = 1; index < detail.lines.length; index++) {
        detailY -= 10;
        pdf.text(detail.lines[index], columns.label + 22, detailY, { size: 8.5, gray: 0.5 });
      }
      detailY -= 10;
    }

    const numberFont = row.total ? 'monoBold' : 'mono';
    pdf.text(formatRupiahSigned(row.current), columns.current, top - 12, { font: numberFont, size: 9, align: 'right' });
    pdf.text(formatRupiahSigned(row.previous), columns.previous, top - 12, { font: numberFont, size: 9, align: 'right', gray: row.total ? 0.13 : 0.35 });
    pdf.text(formatDeltaSigned(row.current, row.previous), columns.delta, top - 12, { font: 'mono', size: 9, align: 'right', gray: row.total ? 0.13 : 0.35 });

    pdf.line(left, top - height, right, top - height, { width: 0.3, gray: 0.85 });
    pdf.advance(height);
  }

  pdf.advance(20);
  pdf.text(
    `Margin bersih: ${formatPercent(report.metrics.margin)}   -   Gross profit: ${formatRupiahSigned(report.metrics.grossProfit)}   -   Total beban: ${formatRupiahSigned(report.metrics.totalOpex)}`,
    left,
    pdf.y,
    { size: 9, gray: 0.3 },
  );
  pdf.advance(16);

  if (!report.metrics.hppRecorded) {
    pdf.text('Catatan: HPP belum tercatat, isi HPP di Master HPP agar laba kotor akurat.', left, pdf.y, { size: 8.5, gray: 0.25 });
    pdf.advance(13);
  }
  if (report.metrics.unfinalizedOrders > 0) {
    const released = report.metrics.lastReleasedAt ? `, cair terakhir ${formatDateShort(report.metrics.lastReleasedAt)}` : '';
    pdf.text(`Catatan: ${report.metrics.unfinalizedOrders} order belum final (estimasi)${released}.`, left, pdf.y, { size: 8.5, gray: 0.25 });
  }

  return pdf.save();
}
