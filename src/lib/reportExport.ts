import type { PublicReportPayload } from '../shared/types.ts';

function sanitizeFilename(base: string): string {
  return (
    base
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 64) || 'skyguard_report'
  );
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function toPdfSafeAscii(raw: string): string {
  return raw
    .replace(/°/g, ' deg ')
    .replace(/—|–/g, '-')
    .replace(/·/g, ' | ')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [''];
}

export function formatReportAsText(report: PublicReportPayload): string {
  const lines: string[] = [
    '====================================================================',
    'BATANES SKYGUARD AI 1.0 — Y & B TECHNOLOGY',
    report.title.toUpperCase(),
    '====================================================================',
    `Generated (Asia/Manila): ${report.generatedAtManila}`,
    `Locations: ${report.selectedLocations.join(', ')}`,
    `Forecast Scope / Dates: ${report.forecastDates}`,
    `Data Sources: ${report.dataSources.join(' | ')}`,
    `Freshness: ${report.dataFreshness}`,
    '',
    'EXECUTIVE SUMMARY',
    report.summary,
    '',
  ];

  for (const section of report.sections) {
    lines.push(`--- ${section.heading.toUpperCase()} ---`);
    for (const line of section.lines) {
      lines.push(`• ${line}`);
    }
    lines.push('');
  }

  if (report.tableHeaders && report.tableRows && report.tableRows.length > 0) {
    lines.push('--- TABULAR DATA ---');
    lines.push(report.tableHeaders.join(' | '));
    lines.push('-'.repeat(68));
    for (const row of report.tableRows) {
      lines.push(row.join(' | '));
    }
    lines.push('');
  }

  if (report.advisories.length > 0) {
    lines.push('--- ADVISORIES & MONITORING NOTES ---');
    for (const adv of report.advisories) {
      lines.push(`! ${adv}`);
    }
    lines.push('');
  }

  lines.push('--- COMPLIANCE & LIMITATIONS DISCLAIMER ---');
  lines.push(report.disclaimer);
  lines.push('====================================================================');
  return lines.join('\n');
}

export function downloadReportText(report: PublicReportPayload): void {
  const content = formatReportAsText(report);
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  triggerBlobDownload(blob, `${sanitizeFilename(report.title)}.txt`);
}

export function downloadReportCsv(report: PublicReportPayload): void {
  const escapeCsv = (val: string) => {
    const clean = val.replace(/"/g, '""');
    return /[",\n]/.test(clean) ? `"${clean}"` : clean;
  };
  const rows: string[][] = [
    ['Report Title', report.title],
    ['Generated (Asia/Manila)', report.generatedAtManila],
    ['Locations', report.selectedLocations.join('; ')],
    ['Forecast Scope', report.forecastDates],
    ['Data Sources', report.dataSources.join('; ')],
    ['Summary', report.summary],
    [],
  ];

  if (report.tableHeaders && report.tableRows && report.tableRows.length > 0) {
    rows.push(report.tableHeaders);
    for (const row of report.tableRows) {
      rows.push(row);
    }
  } else {
    rows.push(['Section', 'Detail']);
    for (const sec of report.sections) {
      for (const line of sec.lines) {
        rows.push([sec.heading, line]);
      }
    }
  }
  rows.push([]);
  rows.push(['Disclaimer', report.disclaimer]);

  const csv = rows.map((r) => r.map((c) => escapeCsv(String(c ?? ''))).join(',')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  triggerBlobDownload(blob, `${sanitizeFilename(report.title)}.csv`);
}

export function downloadReportHtml(report: PublicReportPayload): void {
  const tableHtml =
    report.tableHeaders && report.tableRows && report.tableRows.length > 0
      ? `<table>
          <thead><tr>${report.tableHeaders.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
          <tbody>${report.tableRows
            .map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`)
            .join('')}</tbody>
        </table>`
      : '';

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(report.title)}</title>
<style>
  body { font-family: system-ui, -apple-system, sans-serif; color: #08243B; max-width: 900px; margin: 24px auto; padding: 0 20px; line-height: 1.5; }
  header { border-bottom: 3px solid #0F4C81; padding-bottom: 12px; margin-bottom: 18px; }
  .brand { font-size: 12px; text-transform: uppercase; letter-spacing: 0.14em; color: #006E70; font-weight: 700; }
  h1 { margin: 4px 0 8px; font-size: 22px; color: #08243B; }
  .meta { font-size: 12px; color: #475569; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 16px; }
  .summary { background: #F0F5F6; border-left: 4px solid #006E70; padding: 12px 14px; margin: 16px 0; font-size: 14px; }
  h2 { font-size: 15px; color: #0F4C81; margin-top: 20px; border-bottom: 1px solid #cbd5e1; padding-bottom: 4px; }
  ul { padding-left: 18px; font-size: 13px; }
  table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 12px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; text-align: left; }
  th { background: #08243B; color: #ffffff; }
  .disclaimer { margin-top: 24px; padding: 12px; background: #fffbeb; border: 1px solid #f59e0b; font-size: 11.5px; color: #78350f; }
  @media print { body { margin: 0; } }
</style>
</head>
<body>
  <header>
    <div class="brand">Batanes SkyGuard AI 1.0 · Y &amp; B Technology</div>
    <h1>${escapeHtml(report.title)}</h1>
    <div class="meta">
      <div><strong>Generated (Asia/Manila):</strong> ${escapeHtml(report.generatedAtManila)}</div>
      <div><strong>Forecast Scope:</strong> ${escapeHtml(report.forecastDates)}</div>
      <div><strong>Locations:</strong> ${escapeHtml(report.selectedLocations.join(', '))}</div>
      <div><strong>Sources:</strong> ${escapeHtml(report.dataSources.join(' · '))}</div>
    </div>
  </header>
  <div class="summary">${escapeHtml(report.summary)}</div>
  ${report.sections
    .map(
      (s) =>
        `<h2>${escapeHtml(s.heading)}</h2><ul>${s.lines
          .map((l) => `<li>${escapeHtml(l)}</li>`)
          .join('')}</ul>`
    )
    .join('')}
  ${tableHtml}
  ${
    report.advisories.length > 0
      ? `<h2>Advisories &amp; Notices</h2><ul>${report.advisories
          .map((a) => `<li>${escapeHtml(a)}</li>`)
          .join('')}</ul>`
      : ''
  }
  <div class="disclaimer"><strong>Compliance &amp; Limitations Notice:</strong> ${escapeHtml(
    report.disclaimer
  )}</div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  triggerBlobDownload(blob, `${sanitizeFilename(report.title)}.html`);
}

/**
 * Generates a standards-compliant multi-page %PDF-1.4 document completely client-side
 * without requiring external binaries or window.open popups.
 */
export function downloadReportPdf(report: PublicReportPayload): void {
  interface PdfLine {
    text: string;
    bold?: boolean;
    size?: number;
  }

  const allLines: PdfLine[] = [
    { text: 'BATANES SKYGUARD AI 1.0 - Y & B TECHNOLOGY', bold: true, size: 11 },
    { text: report.title, bold: true, size: 14 },
    { text: `Generated (Asia/Manila): ${report.generatedAtManila}`, size: 9 },
    { text: `Locations: ${report.selectedLocations.join(', ')}`, size: 9 },
    { text: `Scope / Dates: ${report.forecastDates}`, size: 9 },
    { text: `Sources: ${report.dataSources.join(' | ')}`, size: 9 },
    { text: '--------------------------------------------------------------------------------', size: 9 },
    { text: 'EXECUTIVE SUMMARY', bold: true, size: 11 },
    ...wrapText(report.summary, 86).map((l) => ({ text: l, size: 10 })),
    { text: '', size: 8 },
  ];

  for (const section of report.sections) {
    allLines.push({ text: section.heading.toUpperCase(), bold: true, size: 10.5 });
    for (const line of section.lines) {
      for (const wrapped of wrapText(`- ${line}`, 86)) {
        allLines.push({ text: wrapped, size: 9.5 });
      }
    }
    allLines.push({ text: '', size: 7 });
  }

  if (report.tableHeaders && report.tableRows && report.tableRows.length > 0) {
    allLines.push({ text: 'TABULAR TELEMETRY DATA', bold: true, size: 10.5 });
    for (const wrapped of wrapText(report.tableHeaders.join(' | '), 90)) {
      allLines.push({ text: wrapped, bold: true, size: 8.5 });
    }
    for (const row of report.tableRows) {
      for (const wrapped of wrapText(row.join(' | '), 92)) {
        allLines.push({ text: wrapped, size: 8.5 });
      }
    }
    allLines.push({ text: '', size: 7 });
  }

  if (report.advisories.length > 0) {
    allLines.push({ text: 'ADVISORIES & MONITORING NOTES', bold: true, size: 10.5 });
    for (const adv of report.advisories) {
      for (const wrapped of wrapText(`* ${adv}`, 86)) {
        allLines.push({ text: wrapped, size: 9 });
      }
    }
    allLines.push({ text: '', size: 7 });
  }

  allLines.push({ text: 'COMPLIANCE & LIMITATIONS DISCLAIMER', bold: true, size: 10 });
  for (const wrapped of wrapText(report.disclaimer, 88)) {
    allLines.push({ text: wrapped, size: 8.5 });
  }

  // Paginate lines across Letter pages (612 x 792 pt)
  const pages: PdfLine[][] = [];
  let currentPage: PdfLine[] = [];
  let cursorY = 750;
  for (const line of allLines) {
    const step = (line.size ?? 10) + 4;
    if (cursorY - step < 52 && currentPage.length > 0) {
      pages.push(currentPage);
      currentPage = [];
      cursorY = 750;
    }
    currentPage.push(line);
    cursorY -= step;
  }
  if (currentPage.length > 0) pages.push(currentPage);

  // Build PDF objects: 1=Catalog, 2=Pages, 3=F1 Helvetica, 4=F2 Helvetica-Bold, then pairs of (Page, Content)
  const objects: string[] = [];
  const pageObjectIds: number[] = [];

  for (let p = 0; p < pages.length; p++) {
    pageObjectIds.push(5 + p * 2);
  }

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`
  );
  objects.push(
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'
  );
  objects.push(
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n'
  );

  pages.forEach((pageLines, idx) => {
    const pageId = 5 + idx * 2;
    const contentId = pageId + 1;
    let y = 750;
    const cmds: string[] = ['BT'];
    for (const line of pageLines) {
      const size = line.size ?? 10;
      const font = line.bold ? '/F2' : '/F1';
      cmds.push(`${font} ${size} Tf 44 ${y.toFixed(1)} Td (${toPdfSafeAscii(line.text)}) Tj`);
      // Reset text matrix for absolute positioning on next line
      cmds.push('1 0 0 1 0 0 Tm');
      y -= size + 4;
    }
    cmds.push(
      `/F1 8 Tf 44 28 Td (Batanes SkyGuard AI 1.0 | Y & B Technology | Page ${idx + 1} of ${pages.length}) Tj`
    );
    cmds.push('ET');
    const stream = cmds.join('\n');

    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  });

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  const blob = new Blob([pdf], { type: 'application/pdf' });
  triggerBlobDownload(blob, `${sanitizeFilename(report.title)}.pdf`);
}

export async function copyReportText(report: PublicReportPayload): Promise<boolean> {
  const text = formatReportAsText(report);
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function printCurrentView(): void {
  window.print();
}
