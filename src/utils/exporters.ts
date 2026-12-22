import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';

export interface ExportSlotRow {
  dayOfWeek: string;
  slotIndex: number;
  startTime: string;
  endTime: string;
  subjectCode: string | null;
  subjectName: string | null;
  facultyName: string | null;
  roomNumber: string | null;
  classType: string;
}

export async function generateTimetablePdfBuffer(
  title: string,
  subtitle: string,
  days: string[],
  slots: ExportSlotRow[]
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ layout: 'landscape', margin: 36, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header
    doc.fillColor('#0F172A').fontSize(18).font('Helvetica-Bold').text('UniSchedule', 36, 32);
    doc.fillColor('#2563EB').fontSize(13).font('Helvetica-Bold').text(title, 36, 54);
    doc.fillColor('#64748B').fontSize(10).font('Helvetica').text(subtitle, 36, 72);
    doc
      .fillColor('#94A3B8')
      .fontSize(8)
      .text(`Generated on ${new Date().toLocaleDateString('en-US', { dateStyle: 'medium' })}`, 36, 86);

    const timeKeys = Array.from(
      new Set(slots.map((s) => `${s.startTime}-${s.endTime}`))
    ).sort();

    const startX = 36;
    const startY = 108;
    const pageW = doc.page.width - 72;
    const dayColW = 78;
    const colW = timeKeys.length > 0 ? (pageW - dayColW) / timeKeys.length : pageW - dayColW;
    const rowH = 62;
    const headerH = 28;

    // Header row
    doc.rect(startX, startY, dayColW, headerH).fill('#EFF6FF').stroke('#CBD5E1');
    doc
      .fillColor('#1E3A8A')
      .fontSize(9)
      .font('Helvetica-Bold')
      .text('Day / Time', startX + 8, startY + 9, { width: dayColW - 12 });

    timeKeys.forEach((tk, idx) => {
      const x = startX + dayColW + idx * colW;
      doc.rect(x, startY, colW, headerH).fill('#EFF6FF').stroke('#CBD5E1');
      doc
        .fillColor('#1E3A8A')
        .fontSize(8)
        .font('Helvetica-Bold')
        .text(tk.replace('-', ' – '), x + 4, startY + 9, { width: colW - 8, align: 'center' });
    });

    // Body rows
    days.forEach((day, rIdx) => {
      const y = startY + headerH + rIdx * rowH;
      doc.rect(startX, y, dayColW, rowH).fill('#F8FAFC').stroke('#E2E8F0');
      doc
        .fillColor('#0F172A')
        .fontSize(9)
        .font('Helvetica-Bold')
        .text(day, startX + 8, y + rowH / 2 - 5, { width: dayColW - 12 });

      timeKeys.forEach((tk, cIdx) => {
        const [st, et] = tk.split('-');
        const cellSlot = slots.find(
          (s) => s.dayOfWeek === day && s.startTime === st && s.endTime === et
        );
        const x = startX + dayColW + cIdx * colW;

        let fill = '#FFFFFF';
        if (cellSlot?.classType === 'Lab') fill = '#F0FDF4';
        if (cellSlot?.classType === 'Lunch Break' || cellSlot?.classType === 'Short Break') fill = '#F1F5F9';

        doc.rect(x, y, colW, rowH).fill(fill).stroke('#E2E8F0');

        if (!cellSlot) {
          doc
            .fillColor('#94A3B8')
            .fontSize(8)
            .font('Helvetica')
            .text('Free', x + 4, y + rowH / 2 - 4, { width: colW - 8, align: 'center' });
          return;
        }

        if (cellSlot.classType === 'Lunch Break' || cellSlot.classType === 'Short Break') {
          doc
            .fillColor('#475569')
            .fontSize(8)
            .font('Helvetica-Bold')
            .text(cellSlot.classType, x + 4, y + rowH / 2 - 4, { width: colW - 8, align: 'center' });
          return;
        }

        doc
          .fillColor('#1D4ED8')
          .fontSize(7.5)
          .font('Helvetica-Bold')
          .text(cellSlot.subjectCode ?? '', x + 5, y + 6, { width: colW - 10, ellipsis: true });
        doc
          .fillColor('#0F172A')
          .fontSize(7.5)
          .font('Helvetica-Bold')
          .text(cellSlot.subjectName ?? '', x + 5, y + 17, {
            width: colW - 10,
            height: 22,
            ellipsis: true,
          });
        doc
          .fillColor('#475569')
          .fontSize(6.8)
          .font('Helvetica')
          .text(cellSlot.facultyName ?? '', x + 5, y + 39, { width: colW - 10, ellipsis: true });
        doc
          .fillColor('#15803D')
          .fontSize(7)
          .font('Helvetica-Bold')
          .text(
            `${cellSlot.roomNumber ? (/^\d/.test(cellSlot.roomNumber) ? `Class ${cellSlot.roomNumber}` : cellSlot.roomNumber) : 'TBD'} · ${cellSlot.classType}`,
            x + 5,
            y + 49,
            { width: colW - 10, ellipsis: true }
          );
      });
    });

    doc.end();
  });
}

export async function generateTimetableExcelBuffer(
  title: string,
  subtitle: string,
  days: string[],
  slots: ExportSlotRow[]
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'UniSchedule';
  const ws = wb.addWorksheet('Weekly Timetable');

  const timeKeys = Array.from(
    new Set(slots.map((s) => `${s.startTime}-${s.endTime}`))
  ).sort();

  ws.mergeCells(1, 1, 1, Math.max(2, timeKeys.length + 1));
  const titleCell = ws.getCell(1, 1);
  titleCell.value = title;
  titleCell.font = { bold: true, size: 15, color: { argb: 'FF0F172A' } };

  ws.mergeCells(2, 1, 2, Math.max(2, timeKeys.length + 1));
  const subCell = ws.getCell(2, 1);
  subCell.value = subtitle;
  subCell.font = { size: 10, color: { argb: 'FF475569' } };

  ws.addRow([]);

  const headerRow = ws.addRow(['Day', ...timeKeys.map((t) => t.replace('-', ' – '))]);
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FF1E3A8A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });
  headerRow.height = 24;

  for (const day of days) {
    const rowValues: string[] = [day];
    for (const tk of timeKeys) {
      const [st, et] = tk.split('-');
      const slot = slots.find(
        (s) => s.dayOfWeek === day && s.startTime === st && s.endTime === et
      );
      if (!slot) {
        rowValues.push('Free');
      } else if (slot.classType === 'Lunch Break' || slot.classType === 'Short Break') {
        rowValues.push(slot.classType);
      } else {
        rowValues.push(
          `${slot.subjectCode ?? ''} - ${slot.subjectName ?? ''}\n${slot.facultyName ?? ''}\n${slot.roomNumber ? (/^\d/.test(slot.roomNumber) ? `Class ${slot.roomNumber}` : slot.roomNumber) : 'TBD'} (${slot.classType})`
        );
      }
    }
    const row = ws.addRow(rowValues);
    row.height = 54;
    row.eachCell((cell, colNumber) => {
      cell.alignment = { vertical: 'middle', horizontal: colNumber === 1 ? 'left' : 'center', wrapText: true };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
      if (colNumber === 1) {
        cell.font = { bold: true, color: { argb: 'FF0F172A' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      } else if (String(cell.value).includes('(Lab)')) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDF4' } };
      } else if (cell.value === 'Lunch Break' || cell.value === 'Short Break') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
      }
    });
  }

  ws.getColumn(1).width = 16;
  for (let i = 2; i <= timeKeys.length + 1; i++) {
    ws.getColumn(i).width = 28;
  }

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export async function generateReportPdfBuffer(
  reportTitle: string,
  headers: string[],
  rows: Array<Array<string | number>>
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ layout: 'landscape', margin: 36, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.fillColor('#0F172A').fontSize(17).font('Helvetica-Bold').text('UniSchedule Reports', 36, 32);
    doc.fillColor('#2563EB').fontSize(13).font('Helvetica-Bold').text(reportTitle, 36, 54);
    doc
      .fillColor('#64748B')
      .fontSize(9)
      .font('Helvetica')
      .text(`Generated ${new Date().toLocaleString('en-US')}`, 36, 72);

    const startX = 36;
    let y = 100;
    const tableW = doc.page.width - 72;
    const colW = tableW / Math.max(1, headers.length);

    // Header
    headers.forEach((h, idx) => {
      doc.rect(startX + idx * colW, y, colW, 24).fill('#EFF6FF').stroke('#CBD5E1');
      doc
        .fillColor('#1E3A8A')
        .fontSize(8.5)
        .font('Helvetica-Bold')
        .text(h, startX + idx * colW + 6, y + 7, { width: colW - 12, ellipsis: true });
    });
    y += 24;

    for (const r of rows) {
      if (y > doc.page.height - 60) {
        doc.addPage();
        y = 40;
      }
      r.forEach((val, idx) => {
        doc.rect(startX + idx * colW, y, colW, 22).fill('#FFFFFF').stroke('#E2E8F0');
        doc
          .fillColor('#0F172A')
          .fontSize(8)
          .font('Helvetica')
          .text(String(val ?? ''), startX + idx * colW + 6, y + 6, {
            width: colW - 12,
            ellipsis: true,
          });
      });
      y += 22;
    }

    doc.end();
  });
}

export async function generateReportExcelBuffer(
  reportTitle: string,
  headers: string[],
  rows: Array<Array<string | number>>
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Report');
  ws.mergeCells(1, 1, 1, Math.max(1, headers.length));
  ws.getCell(1, 1).value = reportTitle;
  ws.getCell(1, 1).font = { bold: true, size: 14 };
  ws.addRow([]);

  const headerRow = ws.addRow(headers);
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: 'FF1E3A8A' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
  });

  for (const r of rows) ws.addRow(r);
  headers.forEach((_, idx) => {
    ws.getColumn(idx + 1).width = 22;
  });

  const buffer = await wb.xlsx.writeBuffer();
  return Buffer.from(buffer);
}
