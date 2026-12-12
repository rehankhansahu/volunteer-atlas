import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { loadEnv } from '../config/env.js';

export interface CertificatePdfInput {
  certificateCode: string;
  organizationName: string;
  volunteerName: string;
  volunteerDepartment: string;
  eventName: string;
  eventDate: Date | string;
  venue: string;
  issueDate: Date | string;
  verificationUrl?: string;
}

function formatDate(value: Date | string): string {
  const d = value instanceof Date ? value : new Date(value);
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

/**
 * Generates an A4 landscape participation certificate matching the original
 * DomPDF certificate design with Volunteer Atlas branding.
 */
export async function generateCertificatePdfBuffer(input: CertificatePdfInput): Promise<Buffer> {
  const verifyUrl =
    input.verificationUrl ??
    `${loadEnv().FRONTEND_URL.replace(/\/+$/, '')}/verify/${encodeURIComponent(input.certificateCode)}`;
  const qrBuffer = await QRCode.toBuffer(verifyUrl, {
    width: 150,
    margin: 1,
    color: { dark: '#1a365d', light: '#ffffff' },
  });

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 34,
      info: {
        Title: `Volunteer Atlas Certificate - ${input.volunteerName}`,
        Author: 'Volunteer Atlas',
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const pageW = doc.page.width;
    const pageH = doc.page.height;
    const navy = '#1a365d';
    const gold = '#c5a85c';
    const slate = '#4a5568';
    const muted = '#718096';

    // Double navy outer border + gold inner border
    doc
      .rect(28, 28, pageW - 56, pageH - 56)
      .lineWidth(3)
      .strokeColor(navy)
      .stroke();
    doc
      .rect(34, 34, pageW - 68, pageH - 68)
      .lineWidth(1)
      .strokeColor(navy)
      .stroke();
    doc
      .rect(42, 42, pageW - 84, pageH - 84)
      .lineWidth(1.2)
      .strokeColor(gold)
      .stroke();

    // Header: Volunteer Atlas + Organization
    doc
      .font('Helvetica-Bold')
      .fontSize(13)
      .fillColor(navy)
      .text(`VOLUNTEER ATLAS  •  ${input.organizationName.toUpperCase()}`, 60, 68, {
        align: 'center',
        width: pageW - 120,
        characterSpacing: 2,
      });

    doc
      .font('Times-BoldItalic')
      .fontSize(34)
      .fillColor(navy)
      .text('Certificate of Participation', 60, 98, {
        align: 'center',
        width: pageW - 120,
      });

    doc
      .font('Helvetica')
      .fontSize(10)
      .fillColor(gold)
      .text('VOLUNTEER RECOGNITION AWARD', 60, 142, {
        align: 'center',
        width: pageW - 120,
        characterSpacing: 3.5,
      });

    doc
      .font('Times-Italic')
      .fontSize(12)
      .fillColor('#5a6270')
      .text('This certificate is proudly presented to', 60, 174, {
        align: 'center',
        width: pageW - 120,
      });

    doc
      .font('Times-BoldItalic')
      .fontSize(28)
      .fillColor(navy)
      .text(input.volunteerName, 60, 198, {
        align: 'center',
        width: pageW - 120,
      });

    // Gold underline below recipient name
    const lineStart = pageW * 0.22;
    const lineEnd = pageW * 0.78;
    doc.moveTo(lineStart, 236).lineTo(lineEnd, 236).lineWidth(1).strokeColor(gold).stroke();

    doc
      .font('Helvetica')
      .fontSize(11)
      .fillColor(slate)
      .text(
        'in recognition of dedicated service and outstanding contribution as a volunteer at',
        60,
        252,
        {
          align: 'center',
          width: pageW - 120,
        }
      );

    doc
      .font('Helvetica-Bold')
      .fontSize(13)
      .fillColor(navy)
      .text(`"${input.eventName}"`, 60, 272, {
        align: 'center',
        width: pageW - 120,
      });

    // 4-column Metadata Grid
    const metaY = 312;
    const usableW = pageW - 140;
    const colW = usableW / 4;
    const startX = 70;
    const metaItems = [
      { label: 'EVENT DATE', value: formatDate(input.eventDate) },
      { label: 'VENUE', value: input.venue },
      { label: 'DEPARTMENT', value: input.volunteerDepartment || 'General' },
      { label: 'ISSUE DATE', value: formatDate(input.issueDate) },
    ];

    metaItems.forEach((item, idx) => {
      const cx = startX + idx * colW;
      if (idx > 0) {
        doc
          .moveTo(cx, metaY - 4)
          .lineTo(cx, metaY + 34)
          .lineWidth(0.75)
          .strokeColor('#e5e7eb')
          .stroke();
      }
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor('#9ca3af')
        .text(item.label, cx + 6, metaY, { align: 'center', width: colW - 12 });
      doc
        .font('Helvetica-Bold')
        .fontSize(10)
        .fillColor('#2d3748')
        .text(item.value, cx + 6, metaY + 13, { align: 'center', width: colW - 12 });
    });

    // Footer signatures + central gold seal
    const sigY = 440;
    const leftSigCenter = pageW * 0.23;
    const rightSigCenter = pageW * 0.77;
    const centerX = pageW / 2;

    doc
      .moveTo(leftSigCenter - 70, sigY)
      .lineTo(leftSigCenter + 70, sigY)
      .lineWidth(1)
      .strokeColor(slate)
      .stroke();
    doc
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .fillColor('#2d3748')
      .text('Organization Admin', leftSigCenter - 90, sigY + 6, { align: 'center', width: 180 });
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor(muted)
      .text(`Volunteer Atlas — ${input.organizationName}`, leftSigCenter - 105, sigY + 20, {
        align: 'center',
        width: 210,
      });

    // Official Seal
    const sealY = sigY - 6;
    doc.circle(centerX, sealY, 31).lineWidth(1.4).dash(3, { space: 2 }).strokeColor(gold).stroke();
    doc.undash();
    doc.circle(centerX, sealY, 26).lineWidth(0.8).strokeColor(gold).stroke();
    doc
      .font('Helvetica-Bold')
      .fontSize(6.5)
      .fillColor(gold)
      .text('OFFICIAL\nSEAL\n★\nVA', centerX - 24, sealY - 16, {
        align: 'center',
        width: 48,
      });

    doc
      .moveTo(rightSigCenter - 70, sigY)
      .lineTo(rightSigCenter + 70, sigY)
      .lineWidth(1)
      .strokeColor(slate)
      .stroke();
    doc
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .fillColor('#2d3748')
      .text('Event Coordinator', rightSigCenter - 90, sigY + 6, { align: 'center', width: 180 });
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor(muted)
      .text(input.eventName, rightSigCenter - 105, sigY + 20, {
        align: 'center',
        width: 210,
      });

    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor('#a0aec0')
      .text(`Certificate No: ${input.certificateCode}  |  Verify: ${verifyUrl}`, 60, pageH - 64, {
        align: 'left',
      });

    // Embedded verification QR code (bottom-right inside gold border)
    const qrSize = 54;
    const qrX = pageW - 114;
    const qrY = 480;
    doc.image(qrBuffer, qrX, qrY, { width: qrSize, height: qrSize });
    doc
      .font('Helvetica')
      .fontSize(6.5)
      .fillColor(muted)
      .text('Scan to Verify', qrX - 5, qrY + qrSize + 2, {
        align: 'center',
        width: qrSize + 10,
      });

    doc.end();
  });
}
