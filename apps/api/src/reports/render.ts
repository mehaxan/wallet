import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import PDFDocument from 'pdfkit';
import { formatDay, formatTaka, poishaToInput } from '@wallet/shared';
import type { Summary } from './reports.service';

const GROUP_LABEL: Record<string, string> = {
  category: 'Category', parent: 'Category group', account: 'Account', user: 'Person', item: 'Item', why: 'Why',
  occasion: 'Occasion', forWhom: 'For whom', type: 'Type',
};

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Amounts in CSV are plain taka with decimals ("1250.5"), so spreadsheets can sum them. */
export function reportCsv(s: Summary): string {
  const rows: (string | number)[][] = [
    [GROUP_LABEL[s.groupBy] ?? 'Group', 'Income (BDT)', 'Expense (BDT)', 'Entries', ...(s.groupBy === 'item' ? ['Average (BDT)'] : [])],
    ...s.groups.map((g) => [g.label, poishaToInput(g.income), poishaToInput(g.expense), g.count, ...(s.groupBy === 'item' ? [poishaToInput(g.average ?? 0)] : [])]),
    ['Total', poishaToInput(s.totals.income), poishaToInput(s.totals.expense), s.totals.count],
  ];
  return '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

function fontPath(file: string): string {
  const pkg = file.startsWith('noto') ? 'noto-sans-bengali' : 'manrope';
  const candidates = [join(__dirname, 'fonts', file), join(__dirname, 'assets', 'fonts', file)];
  // In development the fonts come straight from node_modules, wherever it is above us.
  for (let dir = process.cwd(), i = 0; i < 5; i++, dir = dirname(dir)) candidates.push(join(dir, 'node_modules/@fontsource', pkg, 'files', file));
  const found = candidates.find((p) => existsSync(p));
  if (!found) throw new Error(`Font ${file} not found`);
  return found;
}

/**
 * A one-page-per-section report. Manrope has no ৳ glyph, so the symbol is
 * drawn with a Noto Sans Bengali subset, as on screen.
 */
export async function reportPdf(input: { householdName: string; summary: Summary; byPerson: Summary; version: string }): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: `Wallet report ${input.summary.period.label}`, Producer: 'Wallet' } });
  doc.registerFont('body', fontPath('manrope-latin-400-normal.woff'));
  doc.registerFont('bold', fontPath('manrope-latin-700-normal.woff'));
  doc.registerFont('taka', fontPath('noto-sans-bengali-bengali-600-normal.woff'));
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));

  /** Draw text that may contain ৳ at (x, y), right-aligned to `right` when given. */
  const money = (text: string, x: number, y: number, opts: { right?: number; font?: string; size?: number } = {}) => {
    const size = opts.size ?? 10;
    const font = opts.font ?? 'body';
    const parts = text.split('৳');
    const width = parts.reduce((w, p, i) => w + doc.font(font).fontSize(size).widthOfString(p) + (i ? doc.font('taka').fontSize(size).widthOfString('৳') : 0), 0);
    let cx = opts.right !== undefined ? opts.right - width : x;
    parts.forEach((p, i) => {
      if (i) {
        doc.font('taka').fontSize(size).text('৳', cx, y, { lineBreak: false });
        cx += doc.widthOfString('৳');
      }
      doc.font(font).fontSize(size).text(p, cx, y, { lineBreak: false });
      cx += doc.font(font).fontSize(size).widthOfString(p);
    });
  };

  const s = input.summary;
  const left = doc.page.margins.left;
  const right = doc.page.width - doc.page.margins.right;
  doc.font('bold').fontSize(18).text('Wallet report', left, 48);
  doc.font('body').fontSize(11).fillColor('#444').text(`${input.householdName} · ${s.period.label} (${formatDay(s.period.start)} to ${formatDay(s.period.end)}, end not included)`);
  doc.moveDown(1);

  let y = doc.y;
  const stat = (label: string, value: string, x: number) => {
    doc.fillColor('#666').font('body').fontSize(9).text(label.toUpperCase(), x, y, { lineBreak: false });
    doc.fillColor('#111');
    money(value, x, y + 14, { font: 'bold', size: 14 });
  };
  const col = (right - left) / 4;
  stat('Income', formatTaka(s.totals.income), left);
  stat('Expenses', formatTaka(s.totals.expense), left + col);
  stat('Net', formatTaka(s.totals.net), left + col * 2);
  stat('Saved', `${s.totals.savingsRate}%`, left + col * 3);
  y += 48;

  const table = (title: string, sum: Summary) => {
    if (y > doc.page.height - 140) { doc.addPage(); y = 48; }
    doc.fillColor('#111').font('bold').fontSize(12).text(title, left, y);
    y += 20;
    doc.fillColor('#666').font('body').fontSize(9);
    doc.text(GROUP_LABEL[sum.groupBy] ?? 'Group', left, y, { lineBreak: false });
    doc.text('Entries', right - 230, y, { width: 50, align: 'right', lineBreak: false });
    doc.text('Income', right - 170, y, { width: 70, align: 'right', lineBreak: false });
    doc.text('Expense', right - 90, y, { width: 90, align: 'right', lineBreak: false });
    y += 14;
    doc.moveTo(left, y).lineTo(right, y).strokeColor('#ddd').stroke();
    y += 6;
    doc.fillColor('#111');
    for (const g of sum.groups) {
      if (y > doc.page.height - 72) { doc.addPage(); y = 48; }
      doc.font('body').fontSize(10).text(g.label, left, y, { width: right - left - 240, lineBreak: false, ellipsis: true });
      doc.text(String(g.count), right - 230, y, { width: 50, align: 'right', lineBreak: false });
      money(g.income ? formatTaka(g.income) : '–', 0, y, { right: right - 100 });
      money(g.expense ? formatTaka(g.expense) : '–', 0, y, { right });
      y += 18;
    }
    y += 16;
  };
  table('Where the money went', s);
  table('By person', input.byPerson);

  const footer = `Generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC · Wallet ${input.version} · Amounts in Bangladeshi taka`;
  doc.fillColor('#888').font('body').fontSize(8).text(footer, left, doc.page.height - 40, { lineBreak: false });
  doc.end();
  return done;
}
