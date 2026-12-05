import { boldWidth } from './metrics.ts'
import { placeCells, type Align, type DCell, type DocModel } from './model.ts'

const FONT = 'Times New Roman'

/** docx: альбомна A4, таблиця з об'єднаннями; ширини — у відсотках від робочої ширини. */
export async function renderDocx(m: DocModel): Promise<Blob> {
  const D = await import('docx')
  const jc = (a: Align) => (a === 'center' ? D.AlignmentType.CENTER : a === 'right' ? D.AlignmentType.RIGHT : D.AlignmentType.LEFT)
  const W = 15400 // 29.7см − поля 1.2 см ×2, у twips ≈ 15400
  const total = m.colWidths.reduce((a, b) => a + b, 0)
  const widths = m.colWidths.map((w) => Math.round((w / total) * W))
  const run = (text: string, size: number, bold = false) => new D.TextRun({ text, font: FONT, size: size * 2, bold })
  const para = (text: string, o: { align?: Align; bold?: boolean; size?: number; after?: number } = {}) =>
    new D.Paragraph({ alignment: jc(o.align ?? 'left'), spacing: { after: o.after ?? 60 }, children: [run(text, o.size ?? 10, o.bold)] })
  const border = { style: D.BorderStyle.SINGLE, size: 4, color: '000000' }
  const borders = { top: border, bottom: border, left: border, right: border }

  const fs = m.fontSize ?? 9
  const VH = m.verticalHeaderHeight ?? 0
  /** Рядки вертикального заголовка: перенос задаємо самі (за ширинами літер), щоб блок рядків мав відому товщину. */
  const wrapVertical = (text: string, lenPt: number): string[] => {
    const out: string[] = []
    for (const para of text.split('\n')) {
      let cur = ''
      for (const word of para.split(' ')) {
        const t = cur ? `${cur} ${word}` : word
        if (!cur || boldWidth(t, fs) <= lenPt) cur = t
        else { out.push(cur); cur = word }
      }
      out.push(cur)
    }
    return out
  }
  const LINE = 210 // крок рядка вертикального тексту, twips
  const mkRows = (rows: DCell[][], header: boolean, info = false) => {
    const placed = placeCells(rows, widths.length)
    return rows.map((_, ri) =>
      new D.TableRow({
        tableHeader: header,
        cantSplit: true,
        // Рядок заголовка з вертикальним текстом: перший рядок невисокий, другий добирає висоту.
        height: header && VH && ri < 2 ? { value: Math.round((ri === 0 ? 14 : VH - 14) * 20), rule: D.HeightRule.ATLEAST } : undefined,
        children: placed.filter((p) => p.row === ri).map((p) => {
          const w = widths.slice(p.col, p.col + p.colSpan).reduce((a, b) => a + b, 0)
          // Вертикальна клітинка: бічні поля підганяємо під товщину блоку рядків, тож блок стоїть по центру незалежно від того,
          // від якого краю програма (Word, LibreOffice, перегляд) його «притискає».
          const vLines = p.cell.vertical ? wrapVertical(p.cell.text, ((p.rowSpan > 1 ? VH : VH - 14) - 2) * 0.96) : []
          const side = p.cell.vertical ? Math.max(20, Math.floor((w - vLines.length * LINE) / 2)) : 60
          return new D.TableCell({
            columnSpan: p.colSpan > 1 ? p.colSpan : undefined,
            rowSpan: p.rowSpan > 1 ? p.rowSpan : undefined,
            width: { size: w, type: D.WidthType.DXA },
            borders,
            textDirection: p.cell.vertical ? D.TextDirection.BOTTOM_TO_TOP_LEFT_TO_RIGHT : undefined,
            verticalAlign: D.VerticalAlign.CENTER,
            margins: { top: 20, bottom: 20, left: side, right: side },
            children: [new D.Paragraph({
              // Вертикальний текст іде знизу вгору: вирівнювання «вліво» = початок від нижнього краю клітинки.
              alignment: jc(p.cell.vertical ? 'left' : header || info ? 'center' : (p.cell.align ?? m.bodyAlign[p.col])),
              // Одинарний інтервал без відступів: заголовок не «розтягується» на всю висоту клітинки.
              spacing: { before: 0, after: 0, line: LINE, lineRule: D.LineRuleType.EXACT },
              // Перший рядок групи з об'єднаними клітинками (напр. «л» над «кг») не відривається від наступного при розриві сторінки.
              keepNext: !header && !info && rows.length > ri + 1 && placed.some((q) => q.row === ri && q.rowSpan > 1),
              children: p.cell.vertical
                ? vLines.map((t, i) => new D.TextRun({ text: t, font: FONT, size: fs * 2, bold: p.cell.bold !== false, break: i ? 1 : undefined }))
                : [run(p.cell.text, fs, info ? ri === 0 : header ? p.cell.bold !== false : !!p.cell.bold)],
            })],
          })
        }),
      }),
    )
  }

  const children: (InstanceType<typeof D.Paragraph> | InstanceType<typeof D.Table>)[] = [
    ...m.before.map((l) => para(l.text, { align: l.align, bold: l.bold, size: l.size, after: 80 })),
    para('', { after: 60 }),
    ...(m.infoRows?.length ? [new D.Table({ columnWidths: widths, layout: D.TableLayoutType.FIXED, width: { size: W, type: D.WidthType.DXA }, rows: mkRows(m.infoRows, false, true) }), para('', { after: 60 })] : []),
    new D.Table({ columnWidths: widths, layout: D.TableLayoutType.FIXED, width: { size: W, type: D.WidthType.DXA }, rows: [...mkRows(m.header, true), ...mkRows(m.body, false)] }),
    para('', { after: 120 }),
    ...m.after.map((l) => para(l.text, { align: l.align, bold: l.bold, size: l.size })),
    para('', { after: 120 }),
  ]
  for (const s of m.signatures) {
    if (s.heading) children.push(para(s.heading, { bold: true }))
    const nb = { style: D.BorderStyle.NONE, size: 0, color: 'FFFFFF' }
    // З підписом під лінією: нижня межа рядка підписанта (як у зразку), інакше без меж.
    const ul = { style: D.BorderStyle.SINGLE, size: 4, color: '000000' }
    const nob = { top: nb, bottom: m.signCaption ? ul : nb, left: nb, right: nb }
    const cw = [Math.round(W * 0.55), Math.round(W * 0.23), Math.round(W * 0.22)]
    children.push(new D.Table({
      columnWidths: cw, width: { size: W, type: D.WidthType.DXA },
      rows: [new D.TableRow({ cantSplit: true, children: [s.title, s.rank, s.name].map((t, i) =>
        new D.TableCell({ width: { size: cw[i], type: D.WidthType.DXA }, borders: nob, children: [para(t, { align: i === 2 ? 'right' : 'left' })] })) })],
    }))
    if (m.signCaption) children.push(para(m.signCaption, { align: 'right', size: 7, after: 80 }))
    else children.push(para('', { after: 80 }))
  }

  const doc = new D.Document({
    // Явні значення за замовчуванням: Word, Pages і перегляд не підставляють власні відступи.
    styles: { default: { document: { run: { font: FONT, size: 18 }, paragraph: { spacing: { before: 0, after: 0, line: 240, lineRule: D.LineRuleType.AUTO } } } } },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838, orientation: D.PageOrientation.LANDSCAPE }, margin: { top: 700, bottom: 700, left: 680, right: 680 } } },
      children,
    }],
  })
  return D.Packer.toBlob(doc)
}
