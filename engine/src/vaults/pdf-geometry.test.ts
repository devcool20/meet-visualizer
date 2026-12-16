import { describe, expect, it } from 'vitest';
import { extractPdfGeometry } from './pdf-geometry.js';

function buildMinimalPdf(streamBody: string): Buffer {
  const objects = [
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj\n',
    '4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n',
    `5 0 obj << /Length ${Buffer.byteLength(streamBody, 'utf8')} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
  ];

  let body = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, 'utf8'));
    body += obj;
  }
  const xrefStart = Buffer.byteLength(body, 'utf8');
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) {
    body += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  body += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(body, 'utf8');
}

describe('PDF geometry extractor & visual triage', () => {
  it('flags pure-text pages as non-visual and pages with figures or many vector ops as visual', async () => {
    const textPagePdf = buildMinimalPdf(
      [
        'BT',
        '/F1 18 Tf 50 740 Td (Annual Strategy Memo) Tj',
        '/F1 11 Tf 0 -28 Td (This narrative document explains product roadmap milestones across four regions.) Tj',
        '0 -16 Td (Engineering velocity increased markedly in Q3 while cloud unit costs dropped steadily.) Tj',
        '0 -16 Td (No charts or diagrams appear anywhere on this introductory text page.) Tj',
        'ET',
      ].join('\n'),
    );

    const textResult = await extractPdfGeometry(new Uint8Array(textPagePdf));
    expect(textResult.pageCount).toBe(1);
    expect(textResult.visualPages).toEqual([]);
    expect(textResult.overview.title).toContain('Annual Strategy Memo');
    expect(textResult.pages[0].text).toContain('Annual Strategy Memo');

    const chartOps = Array.from({ length: 10 }, (_, idx) => `${60 + idx * 30} 400 18 ${50 + idx * 10} re S`).join('\n');
    const figurePdf = buildMinimalPdf(
      [
        chartOps,
        'BT',
        '/F1 12 Tf 50 360 Td (Figure 4: Task Representation in Gemini Interactions) Tj',
        'ET',
      ].join('\n'),
    );

    const visualResult = await extractPdfGeometry(new Uint8Array(figurePdf));
    expect(visualResult.visualPages).toEqual([1]);
    expect(visualResult.pages[0].figureCaptions[0]).toContain('Figure 4');

    const sectionPdf = buildMinimalPdf(
      [
        'BT',
        '/F1 13 Tf 50 730 Td (4.1 Model Inventory and Field Representation) Tj',
        '/F1 10.5 Tf 0 -22 Td (Scientists save nearly 7 hours per week using specialized models.) Tj',
        '/F1 7.5 Tf 0 -640 Td (17Depending on the model, details vary.) Tj',
        '0 -16 Td (15) Tj',
        'ET',
      ].join('\n'),
    );
    const secRes = await extractPdfGeometry(new Uint8Array(sectionPdf));
    expect(secRes.pages[0].headings).toContain('4.1 Model Inventory and Field Representation');
    expect(secRes.pages[0].footnotes.some((f) => f.includes('17Depending'))).toBe(true);
    expect(secRes.pages[0].text).not.toContain('17Depending');
    expect(secRes.pages[0].sections[0].path).toContain('4.1 Model Inventory');
  });
});
