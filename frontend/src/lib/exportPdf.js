import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

/**
 * Format a date nicely for official government documentation.
 */
function formatDate(d) {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  } catch {
    return String(d);
  }
}

/**
 * Generate and download an individual Case Dossier PDF for a 17-A Petition.
 * Formatted to mirror the EXACT Section I through Section VI flow of the official 17-A Petition Form.
 * 
 * @param {Object} petition - The petition data object
 */
export function exportPetitionToPdf(petition) {
  if (!petition) return;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 36;
  const contentWidth = pageWidth - margin * 2;

  // Lokayukta Official Theme Palette
  const NAVY = [0, 14, 137];         // #000E89 Deep Lokayukta Navy
  const GOLD = [201, 161, 94];        // #C9A15E Brass Gold
  const DARK_SLATE = [30, 41, 59];    // Primary text
  const MUTED_GRAY = [100, 116, 139]; // Secondary text
  const LIGHT_BG = [248, 250, 252];   // Table label cell bg
  const BORDER_COLOR = [226, 232, 240];

  // Helper to ensure table headers have official Lokayukta style
  const sectionHeaderStyles = {
    fillColor: NAVY,
    textColor: [255, 255, 255],
    fontStyle: 'bold',
    fontSize: 9,
    cellPadding: 5
  };

  const defaultTableStyles = {
    fontSize: 8.5,
    cellPadding: 4.5,
    lineColor: BORDER_COLOR,
    lineWidth: 0.5,
    textColor: DARK_SLATE
  };

  // 1. Top Decorative Bar
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, pageWidth, 7, 'F');
  doc.setFillColor(...GOLD);
  doc.rect(0, 7, pageWidth, 3, 'F');

  let y = 28;

  // 2. Official Header Letterhead
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...NAVY);
  doc.text('KARNATAKA LOKAYUKTA', pageWidth / 2, y, { align: 'center' });

  y += 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(60, 60, 60);
  doc.text('POLICE WING · STATUTORY 17-A CASE DOSSIER', pageWidth / 2, y, { align: 'center' });

  y += 12;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...MUTED_GRAY);
  doc.text('M.S. Building, Dr. B.R. Ambedkar Veedhi, Bengaluru - 560001', pageWidth / 2, y, { align: 'center' });

  y += 8;
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.75);
  doc.line(margin, y, pageWidth - margin, y);

  // 3. Case Banner / Identifier
  y += 12;
  doc.setFillColor(...LIGHT_BG);
  doc.setDrawColor(213, 204, 168);
  doc.roundedRect(margin, y, contentWidth, 28, 4, 4, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...NAVY);
  doc.text(`PETITION NO: ${petition.petitionNo || '—'}`, margin + 12, y + 18);

  const typeLabel = petition.type ? `TYPE: ${petition.type.toUpperCase()}` : 'TYPE: COMPLAINT';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(140, 60, 20);
  doc.text(typeLabel, pageWidth - margin - 12, y + 18, { align: 'right' });

  y += 34;

  // ═══════════════════════════════════════════════════════════════
  // SECTION I. PETITION DETAILS
  // ═══════════════════════════════════════════════════════════════
  const section1Rows = [
    [
      { content: 'District:', styles: { fontStyle: 'bold', textColor: NAVY } },
      petition.district || '—',
      { content: 'Petition No:', styles: { fontStyle: 'bold', textColor: NAVY } },
      petition.petitionNo || '—'
    ],
    [
      { content: 'Petition Type:', styles: { fontStyle: 'bold', textColor: NAVY } },
      petition.type || 'Complaint',
      { content: 'Name of Petitioner:', styles: { fontStyle: 'bold', textColor: NAVY } },
      petition.petitionerName || '—'
    ],
    [
      { content: 'Address of Petitioner:', styles: { fontStyle: 'bold', textColor: NAVY } },
      { content: petition.petitionerAddress || '—', colSpan: 3 }
    ],
    [
      { content: 'SIR Officer Name:', styles: { fontStyle: 'bold', textColor: NAVY } },
      petition.sirOfficerName || '—',
      { content: 'Officer Rank:', styles: { fontStyle: 'bold', textColor: NAVY } },
      petition.officerRank || '—'
    ]
  ];

  autoTable(doc, {
    startY: y,
    head: [[{ content: 'I. PETITION DETAILS', colSpan: 4, styles: sectionHeaderStyles }]],
    body: section1Rows,
    theme: 'grid',
    styles: defaultTableStyles,
    columnStyles: {
      0: { cellWidth: 120, fillColor: LIGHT_BG },
      1: { cellWidth: 140 },
      2: { cellWidth: 120, fillColor: LIGHT_BG },
      3: { cellWidth: contentWidth - 380 }
    },
    margin: { left: margin, right: margin }
  });

  y = doc.lastAutoTable.finalY + 10;

  // ═══════════════════════════════════════════════════════════════
  // SECTION II. RESPONDENT DETAILS
  // ═══════════════════════════════════════════════════════════════
  const respondents = Array.isArray(petition.respondents) && petition.respondents.length > 0
    ? petition.respondents
    : [];

  const section2Rows = respondents.length > 0
    ? respondents.map((r, i) => [
        String(i + 1),
        r.name || '—',
        r.designation || '—',
        r.office || '—',
        r.department || '—',
        r.subDepartment || '—'
      ])
    : [[{ content: 'No respondents added.', colSpan: 6, styles: { halign: 'center', fontStyle: 'italic', textColor: MUTED_GRAY } }]];

  autoTable(doc, {
    startY: y,
    head: [
      [{ content: 'II. RESPONDENT DETAILS', colSpan: 6, styles: sectionHeaderStyles }],
      ['#', 'Respondent Name', 'Designation', 'Office', 'Department', 'Sub Department']
    ],
    body: section2Rows,
    theme: 'grid',
    styles: defaultTableStyles,
    headStyles: {
      fillColor: [238, 242, 250],
      textColor: NAVY,
      fontStyle: 'bold',
      fontSize: 8
    },
    columnStyles: {
      0: { cellWidth: 24, halign: 'center' },
      1: { cellWidth: 105, fontStyle: 'bold' },
      2: { cellWidth: 95 },
      3: { cellWidth: 95 },
      4: { cellWidth: 105 },
      5: { cellWidth: contentWidth - (24 + 105 + 95 + 95 + 105) }
    },
    margin: { left: margin, right: margin }
  });

  y = doc.lastAutoTable.finalY + 10;

  // ═══════════════════════════════════════════════════════════════
  // SECTION III. 17-A PROPOSAL
  // ═══════════════════════════════════════════════════════════════
  const section3Rows = [
    [
      { content: 'Proposal Status:', styles: { fontStyle: 'bold', textColor: NAVY } },
      (petition.proposalStatus || '—').toUpperCase(),
      { content: 'Date Sent to CA:', styles: { fontStyle: 'bold', textColor: NAVY } },
      formatDate(petition.proposalSentDate)
    ]
  ];

  autoTable(doc, {
    startY: y,
    head: [[{ content: 'III. 17-A PROPOSAL', colSpan: 4, styles: sectionHeaderStyles }]],
    body: section3Rows,
    theme: 'grid',
    styles: defaultTableStyles,
    columnStyles: {
      0: { cellWidth: 120, fillColor: LIGHT_BG },
      1: { cellWidth: 140 },
      2: { cellWidth: 120, fillColor: LIGHT_BG },
      3: { cellWidth: contentWidth - 380 }
    },
    margin: { left: margin, right: margin }
  });

  y = doc.lastAutoTable.finalY + 10;

  // Check page height before Section IV
  if (y + 120 > pageHeight - margin) {
    doc.addPage();
    y = margin + 10;
  }

  // ═══════════════════════════════════════════════════════════════
  // SECTION IV. COMPETENT AUTHORITY (PER RESPONDENT)
  // ═══════════════════════════════════════════════════════════════
  const section4Rows = respondents.length > 0
    ? respondents.map((r, i) => [
        String(i + 1),
        `${r.name || '—'}${r.designation ? `\n(${r.designation})` : ''}`,
        r.caDesignation || '—',
        r.caDepartment || '—',
        r.caSubDepartment || '—',
        r.caPlace || '—'
      ])
    : [[{ content: 'No Competent Authority records found.', colSpan: 6, styles: { halign: 'center', fontStyle: 'italic', textColor: MUTED_GRAY } }]];

  autoTable(doc, {
    startY: y,
    head: [
      [{ content: 'IV. COMPETENT AUTHORITY (PER RESPONDENT)', colSpan: 6, styles: sectionHeaderStyles }],
      ['#', 'Respondent', 'CA Designation', 'CA Department', 'CA Sub Department', 'CA Office / Place']
    ],
    body: section4Rows,
    theme: 'grid',
    styles: defaultTableStyles,
    headStyles: {
      fillColor: [238, 242, 250],
      textColor: NAVY,
      fontStyle: 'bold',
      fontSize: 8
    },
    columnStyles: {
      0: { cellWidth: 24, halign: 'center' },
      1: { cellWidth: 110, fontStyle: 'bold' },
      2: { cellWidth: 100 },
      3: { cellWidth: 100 },
      4: { cellWidth: 95 },
      5: { cellWidth: contentWidth - (24 + 110 + 100 + 100 + 95) }
    },
    margin: { left: margin, right: margin }
  });

  y = doc.lastAutoTable.finalY + 10;

  // Check page height before Section V
  if (y + 120 > pageHeight - margin) {
    doc.addPage();
    y = margin + 10;
  }

  // ═══════════════════════════════════════════════════════════════
  // SECTION V. 17-A PERMISSION (PER RESPONDENT)
  // ═══════════════════════════════════════════════════════════════
  const section5Rows = respondents.length > 0
    ? respondents.map((r, i) => [
        String(i + 1),
        `${r.name || '—'}${r.designation ? `\n(${r.designation})` : ''}`,
        (r.permissionStatus || 'PENDING').toUpperCase(),
        formatDate(r.permissionSentDate),
        formatDate(r.permissionReceivedFromCA),
        formatDate(r.caSentToUnit)
      ])
    : [[{ content: 'No 17-A Permission records found.', colSpan: 6, styles: { halign: 'center', fontStyle: 'italic', textColor: MUTED_GRAY } }]];

  autoTable(doc, {
    startY: y,
    head: [
      [{ content: 'V. 17-A PERMISSION (PER RESPONDENT)', colSpan: 6, styles: sectionHeaderStyles }],
      ['#', 'Respondent', 'Status', 'Sent Date', 'Received from CA', 'CA Sent to Unit']
    ],
    body: section5Rows,
    theme: 'grid',
    styles: defaultTableStyles,
    headStyles: {
      fillColor: [238, 242, 250],
      textColor: NAVY,
      fontStyle: 'bold',
      fontSize: 8
    },
    columnStyles: {
      0: { cellWidth: 24, halign: 'center' },
      1: { cellWidth: 115, fontStyle: 'bold' },
      2: { cellWidth: 85, halign: 'center', fontStyle: 'bold' },
      3: { cellWidth: 100, halign: 'center' },
      4: { cellWidth: 100, halign: 'center' },
      5: { cellWidth: contentWidth - (24 + 115 + 85 + 100 + 100), halign: 'center' }
    },
    margin: { left: margin, right: margin }
  });

  y = doc.lastAutoTable.finalY + 10;

  // Check page height before Section VI
  if (y + 110 > pageHeight - margin) {
    doc.addPage();
    y = margin + 10;
  }

  // ═══════════════════════════════════════════════════════════════
  // SECTION VI. PRELIMINARY ENQUIRY (PE)
  // ═══════════════════════════════════════════════════════════════
  const section6Rows = [
    [
      { content: 'PE No:', styles: { fontStyle: 'bold', textColor: NAVY } },
      petition.peNo ? `PE #${petition.peNo}` : '—',
      { content: 'PE Status:', styles: { fontStyle: 'bold', textColor: NAVY } },
      (petition.peStatus || '—').toUpperCase()
    ],
    [
      { content: 'Date of PE Registration:', styles: { fontStyle: 'bold', textColor: NAVY } },
      formatDate(petition.peRegDate),
      { content: 'Date of PE Report to HQ:', styles: { fontStyle: 'bold', textColor: NAVY } },
      formatDate(petition.peReportSentDate)
    ],
    [
      { content: 'PE Enquery Officer:', styles: { fontStyle: 'bold', textColor: NAVY } },
      { content: petition.sirEo ? (petition.sirEoDesignation ? `${petition.sirEo} (${petition.sirEoDesignation})` : petition.sirEo) : '—', colSpan: 3 }
    ]
  ];

  autoTable(doc, {
    startY: y,
    head: [[{ content: 'VI. PRELIMINARY ENQUIRY', colSpan: 4, styles: sectionHeaderStyles }]],
    body: section6Rows,
    theme: 'grid',
    styles: defaultTableStyles,
    columnStyles: {
      0: { cellWidth: 140, fillColor: LIGHT_BG },
      1: { cellWidth: 120 },
      2: { cellWidth: 140, fillColor: LIGHT_BG },
      3: { cellWidth: contentWidth - 400 }
    },
    margin: { left: margin, right: margin }
  });

  y = doc.lastAutoTable.finalY + 14;

  // Check page height before Official Record Verification box
  if (y + 60 > pageHeight - margin) {
    doc.addPage();
    y = margin + 10;
  }

  // ═══════════════════════════════════════════════════════════════
  // OFFICIAL RECORD VERIFICATION BOX & SEAL
  // ═══════════════════════════════════════════════════════════════
  doc.setDrawColor(213, 204, 168);
  doc.setFillColor(...LIGHT_BG);
  doc.roundedRect(margin, y, contentWidth, 48, 4, 4, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...NAVY);
  doc.text('OFFICIAL RECORD VERIFICATION', margin + 10, y + 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED_GRAY);
  const printTimestamp = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  });
  doc.text(`Official Docket generated directly from Karnataka Lokayukta 17-A Statutory Register Portal.`, margin + 10, y + 24);
  doc.text(`Generated on: ${printTimestamp} IST | Digital Docket ID: ${petition.id || 'KL-17A-REF'}`, margin + 10, y + 35);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(60, 60, 60);
  doc.text('Registrar / Competent Officer Signature', pageWidth - margin - 12, y + 35, { align: 'right' });

  // ═══════════════════════════════════════════════════════════════
  // PAGE NUMBERS ON ALL PAGES
  // ═══════════════════════════════════════════════════════════════
  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(140, 140, 140);
    doc.text(
      `Karnataka Lokayukta · Section 17-A Case Dossier · Petition ${petition.petitionNo || 'Record'} · Page ${i} of ${totalPages}`,
      pageWidth / 2,
      pageHeight - 12,
      { align: 'center' }
    );
  }

  // Clean filename and trigger direct download
  const cleanNo = (petition.petitionNo || 'case').replace(/[/\\?%*:|"<>]/g, '-');
  doc.save(`Lokayukta_17A_Case_${cleanNo}.pdf`);
}

/**
 * Generate and download an individual Officer Profile & Service Record PDF.
 * Formatted with Karnataka Lokayukta official branding, letterhead, hero banner,
 * complete service record, training, address, and previous postings history.
 *
 * @param {Object} officer - The officer data object
 */
export function exportOfficerProfileToPdf(officer) {
  if (!officer) return;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 36;
  const contentWidth = pageWidth - margin * 2;

  // Colors
  const NAVY = [0, 14, 137];         // #000E89 Deep Lokayukta Navy
  const GOLD = [201, 161, 94];        // #C9A15E Brass Gold
  const DARK_SLATE = [30, 41, 59];    // Primary text
  const MUTED_GRAY = [100, 116, 139]; // Secondary text
  const LIGHT_BG = [248, 250, 252];   // Table label cell bg
  const BORDER_COLOR = [226, 232, 240];

  const sectionHeaderStyles = {
    fillColor: NAVY,
    textColor: [255, 255, 255],
    fontStyle: 'bold',
    fontSize: 9,
    cellPadding: 5
  };

  const defaultTableStyles = {
    fontSize: 8.5,
    cellPadding: 4.5,
    lineColor: BORDER_COLOR,
    lineWidth: 0.5,
    textColor: DARK_SLATE
  };

  // 1. Top Decorative Bar
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, pageWidth, 7, 'F');
  doc.setFillColor(...GOLD);
  doc.rect(0, 7, pageWidth, 3, 'F');

  let y = 28;

  // 2. Official Header Letterhead
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...NAVY);
  doc.text('KARNATAKA LOKAYUKTA', pageWidth / 2, y, { align: 'center' });

  y += 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(60, 60, 60);
  doc.text('POLICE WING · OFFICER SERVICE PROFILE & DEPLOYMENT DOSSIER', pageWidth / 2, y, { align: 'center' });

  y += 12;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...MUTED_GRAY);
  doc.text('M.S. Building, Dr. B.R. Ambedkar Veedhi, Bengaluru - 560001', pageWidth / 2, y, { align: 'center' });

  y += 8;
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.75);
  doc.line(margin, y, pageWidth - margin, y);

  // 3. Officer Hero Profile Banner
  y += 12;
  doc.setFillColor(...LIGHT_BG);
  doc.setDrawColor(203, 216, 239);
  doc.roundedRect(margin, y, contentWidth, 42, 4, 4, 'FD');

  const officerName = officer.name && officer.name.trim() && officer.name.trim().toLowerCase() !== 'vacant'
    ? officer.name.trim()
    : 'VACANT POST';
  const designation = officer.designation || '—';
  const districtName = officer.district?.name || '—';
  const status = officer.workingStatus || 'Working';
  const kgid = officer.kgidNumber ? `KGID: ${officer.kgidNumber}` : '';
  const cug = officer.mobile ? `CUG: ${officer.mobile}` : '';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(...NAVY);
  doc.text(officerName, margin + 12, y + 16);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(112, 43, 30); // maroon
  doc.text(`${designation} · ${districtName}`, margin + 12, y + 28);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...MUTED_GRAY);
  const metaLine = [status, kgid, cug].filter(Boolean).join(' | ');
  doc.text(metaLine, margin + 12, y + 38);

  // Badge on the right side
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  if (status === 'Working') {
    doc.setTextColor(30, 105, 53);
    doc.text('STATUS: WORKING', pageWidth - margin - 12, y + 18, { align: 'right' });
  } else {
    doc.setTextColor(154, 103, 0);
    doc.text('STATUS: VACANT', pageWidth - margin - 12, y + 18, { align: 'right' });
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED_GRAY);
  doc.text(`District Unit: ${districtName}`, pageWidth - margin - 12, y + 30, { align: 'right' });

  y += 50;

  // 4. Section A: Officer Information
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    head: [[{ content: 'A. OFFICER INFORMATION', colSpan: 4, styles: sectionHeaderStyles }]],
    body: [
      [
        { content: 'District Unit', styles: { fontStyle: 'bold', fillColor: LIGHT_BG, textColor: DARK_SLATE, width: 100 } },
        { content: districtName },
        { content: 'Officer Name', styles: { fontStyle: 'bold', fillColor: LIGHT_BG, textColor: DARK_SLATE, width: 100 } },
        { content: officerName, styles: { fontStyle: 'bold', textColor: [112, 43, 30] } }
      ],
      [
        { content: 'Designation / Post', styles: { fontStyle: 'bold', fillColor: LIGHT_BG, textColor: DARK_SLATE } },
        { content: designation, styles: { fontStyle: 'bold' } },
        { content: 'Working Status', styles: { fontStyle: 'bold', fillColor: LIGHT_BG, textColor: DARK_SLATE } },
        { content: status }
      ],
      [
        { content: 'Govt (CUG) Mobile', styles: { fontStyle: 'bold', fillColor: LIGHT_BG, textColor: DARK_SLATE } },
        { content: officer.mobile || '—' },
        { content: 'KGID Number', styles: { fontStyle: 'bold', fillColor: LIGHT_BG, textColor: DARK_SLATE } },
        { content: officer.kgidNumber || '—' }
      ],
      [
        { content: 'Date Joined Dept (Appointment to Service)', styles: { fontStyle: 'bold', fillColor: LIGHT_BG, textColor: DARK_SLATE } },
        { content: formatDate(officer.dateOfJoiningDept) },
        { content: 'Reporting Present Office', styles: { fontStyle: 'bold', fillColor: LIGHT_BG, textColor: DARK_SLATE } },
        { content: formatDate(officer.reportingDate) }
      ],
      [
        { content: 'Education & Qualification', styles: { fontStyle: 'bold', fillColor: LIGHT_BG, textColor: DARK_SLATE } },
        { content: officer.educationQualification || '—' },
        { content: 'Personal Mobile', styles: { fontStyle: 'bold', fillColor: LIGHT_BG, textColor: DARK_SLATE } },
        { content: officer.personalMobile || '—' }
      ]
    ],
    styles: defaultTableStyles
  });

  y = doc.lastAutoTable.finalY + 12;

  // 5. Section B: Training Details & Section C: Address Information
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    head: [[{ content: 'B. TRAINING INFORMATION & C. ADDRESS DETAILS', colSpan: 4, styles: sectionHeaderStyles }]],
    body: [
      [
        { content: 'Training District', styles: { fontStyle: 'bold', fillColor: LIGHT_BG, textColor: DARK_SLATE, width: 100 } },
        { content: officer.trainingPlace || '—' },
        { content: 'Training Period', styles: { fontStyle: 'bold', fillColor: LIGHT_BG, textColor: DARK_SLATE, width: 100 } },
        { content: `${formatDate(officer.trainingFromDate)} to ${formatDate(officer.trainingToDate)}` }
      ],
      [
        { content: 'Native District', styles: { fontStyle: 'bold', fillColor: LIGHT_BG, textColor: DARK_SLATE } },
        { content: officer.nativePlace || '—', colSpan: 3, styles: { fontStyle: 'bold' } }
      ],
      [
        { content: 'Present Residence Address', styles: { fontStyle: 'bold', fillColor: LIGHT_BG, textColor: DARK_SLATE } },
        { content: officer.presentAddress || '—', colSpan: 3 }
      ],
      [
        { content: 'Permanent Address', styles: { fontStyle: 'bold', fillColor: LIGHT_BG, textColor: DARK_SLATE } },
        { content: officer.permanentAddress || '—', colSpan: 3 }
      ]
    ],
    styles: defaultTableStyles
  });

  y = doc.lastAutoTable.finalY + 12;

  // 6. Section D: Previous Working Places from Joining to Present
  const prevRows = (officer.previousPlaces && officer.previousPlaces.length > 0)
    ? officer.previousPlaces.map((p, idx) => [
        String(idx + 1),
        p.designation || p.place || '—',
        p.policeStation || '—',
        p.district || '—',
        p.fromDate ? formatDate(p.fromDate) : (p.fromYear || '—'),
        p.toDate ? formatDate(p.toDate) : (p.toYear || '—')
      ])
    : [['—', 'No previous working places recorded.', '—', '—', '—', '—']];

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    head: [
      [{ content: 'D. PREVIOUS WORKING PLACES FROM JOINING TO PRESENT', colSpan: 6, styles: sectionHeaderStyles }],
      [
        { content: 'Sl No', styles: { halign: 'center', fillColor: [241, 245, 249], textColor: DARK_SLATE, width: 36 } },
        { content: 'Designation / Post', styles: { fillColor: [241, 245, 249], textColor: DARK_SLATE } },
        { content: 'Police Station / Unit', styles: { fillColor: [241, 245, 249], textColor: DARK_SLATE } },
        { content: 'District', styles: { fillColor: [241, 245, 249], textColor: DARK_SLATE } },
        { content: 'From Date', styles: { halign: 'center', fillColor: [241, 245, 249], textColor: DARK_SLATE } },
        { content: 'To Date', styles: { halign: 'center', fillColor: [241, 245, 249], textColor: DARK_SLATE } }
      ]
    ],
    body: prevRows,
    styles: defaultTableStyles
  });

  y = doc.lastAutoTable.finalY + 12;

  // Check if we need a new page for Remarks & Audit
  if (y > pageHeight - 110) {
    doc.addPage();
    y = margin;
  }

  // 7. Section E: Remarks & F. Audit Information
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    head: [[{ content: 'E. REMARKS & F. RECORD AUDIT INFORMATION', colSpan: 4, styles: sectionHeaderStyles }]],
    body: [
      [
        { content: 'Remarks', styles: { fontStyle: 'bold', fillColor: LIGHT_BG, textColor: DARK_SLATE, width: 100 } },
        { content: officer.remarks || 'No remarks recorded.', colSpan: 3 }
      ],
      [
        { content: 'Created By', styles: { fontStyle: 'bold', fillColor: LIGHT_BG, textColor: DARK_SLATE } },
        { content: officer.createdBy?.fullName || officer.createdBy?.email || '—' },
        { content: 'Created On', styles: { fontStyle: 'bold', fillColor: LIGHT_BG, textColor: DARK_SLATE } },
        { content: formatDate(officer.createdAt) }
      ],
      [
        { content: 'Updated By', styles: { fontStyle: 'bold', fillColor: LIGHT_BG, textColor: DARK_SLATE } },
        { content: officer.updatedBy?.fullName || officer.updatedBy?.email || '—' },
        { content: 'Updated On', styles: { fontStyle: 'bold', fillColor: LIGHT_BG, textColor: DARK_SLATE } },
        { content: formatDate(officer.updatedAt) }
      ]
    ],
    styles: defaultTableStyles
  });

  y = doc.lastAutoTable.finalY + 12;

  // 8. Official Record Verification Box
  if (y > pageHeight - 75) {
    doc.addPage();
    y = margin;
  }

  doc.setDrawColor(203, 216, 239);
  doc.setFillColor(...LIGHT_BG);
  doc.roundedRect(margin, y, contentWidth, 44, 4, 4, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...NAVY);
  doc.text('OFFICIAL RECORD VERIFICATION', margin + 10, y + 13);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED_GRAY);
  const printTimestamp = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
  doc.text('Official Profile Dossier generated from Karnataka Lokayukta Officers Register Portal.', margin + 10, y + 24);
  doc.text(`Generated on: ${printTimestamp} IST | Record ID: ${officer.id}`, margin + 10, y + 34);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(60, 60, 60);
  doc.text('Competent Authority Signature / Seal', pageWidth - margin - 12, y + 34, { align: 'right' });

  // 9. Page numbers
  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(140, 140, 140);
    doc.text(
      `Karnataka Lokayukta · Officers Roster Dossier · ${officerName} (${designation}) · Page ${i} of ${totalPages}`,
      pageWidth / 2,
      pageHeight - 12,
      { align: 'center' }
    );
  }

  const cleanName = (officerName || 'Officer').replace(/[/\\?%*:|"<> ]/g, '_');
  doc.save(`Lokayukta_Officer_${cleanName}.pdf`);
}

/**
 * Case summary PDF for one Case Details (court case) record — the same sections as the
 * case page: Case & FIR, Act & Section, AGOs with their status and stay, Court details,
 * each High Court petition (with Supreme Court appeal, if any).
 *
 * @param {Object} c - court case with district, agos, actSections and petitions
 */
export function exportCourtCaseToPdf(c) {
  if (!c) return;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 36;
  const contentWidth = pageWidth - margin * 2;

  const NAVY = [0, 14, 137];
  const GOLD = [201, 161, 94];
  const DARK_SLATE = [30, 41, 59];
  const MUTED_GRAY = [100, 116, 139];
  const LIGHT_BG = [248, 250, 252];
  const BORDER_COLOR = [226, 232, 240];
  const AMBER = [154, 103, 0];
  const BLUE = [29, 111, 168];
  const RED = [179, 38, 30];
  const GREEN = [23, 104, 63];

  const sectionHeaderStyles = { fillColor: NAVY, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 9, cellPadding: 5 };
  const subHeadStyles = { fillColor: [238, 242, 250], textColor: NAVY, fontStyle: 'bold', fontSize: 8 };
  const defaultTableStyles = { fontSize: 8.5, cellPadding: 4.5, lineColor: BORDER_COLOR, lineWidth: 0.5, textColor: DARK_SLATE };
  const label = (text) => ({ content: text, styles: { fontStyle: 'bold', textColor: NAVY } });
  const val = (v) => (v === null || v === undefined || v === '' ? '—' : String(v));
  const empty = (text, colSpan) => [[{ content: text, colSpan, styles: { halign: 'center', fontStyle: 'italic', textColor: MUTED_GRAY } }]];

  // High Court order on a petition: no order yet = stay in force
  const orderOf = (p) => {
    const o = (p?.hcCourtOrders || '').trim();
    if (/^quash/i.test(o)) return { text: 'Quashed', color: RED };
    if (/^vacat/i.test(o)) return { text: 'Vacated', color: BLUE };
    return { text: 'Stay', color: AMBER };
  };
  const petitionNo = (p) => {
    if (!p?.hcPetitionNo) return 'No. not entered';
    return /^[A-Za-z]/.test(p.hcPetitionNo) || !p.hcPetitionType ? p.hcPetitionNo : `${p.hcPetitionType} ${p.hcPetitionNo}`;
  };

  const petitions = Array.isArray(c.petitions) ? c.petitions : [];
  const agos = Array.isArray(c.agos) ? c.agos : [];

  const ensureRoom = (needed) => {
    if (y + needed > pageHeight - margin - 14) { doc.addPage(); y = margin + 10; }
  };
  const fourCol = { 0: { cellWidth: 120, fillColor: LIGHT_BG }, 1: { cellWidth: 140 }, 2: { cellWidth: 120, fillColor: LIGHT_BG }, 3: { cellWidth: contentWidth - 380 } };
  const kvTable = (title, rows) => {
    autoTable(doc, {
      startY: y,
      head: [[{ content: title, colSpan: 4, styles: sectionHeaderStyles }]],
      body: rows,
      theme: 'grid',
      styles: defaultTableStyles,
      columnStyles: fourCol,
      margin: { left: margin, right: margin }
    });
    y = doc.lastAutoTable.finalY + 10;
  };

  // Letterhead
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, pageWidth, 7, 'F');
  doc.setFillColor(...GOLD);
  doc.rect(0, 7, pageWidth, 3, 'F');
  let y = 28;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(...NAVY);
  doc.text('KARNATAKA LOKAYUKTA', pageWidth / 2, y, { align: 'center' });
  y += 14;
  doc.setFontSize(10);
  doc.setTextColor(60, 60, 60);
  doc.text('POLICE WING · CASE DETAILS SUMMARY', pageWidth / 2, y, { align: 'center' });
  y += 12;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...MUTED_GRAY);
  doc.text('M.S. Building, Dr. B.R. Ambedkar Veedhi, Bengaluru - 560001', pageWidth / 2, y, { align: 'center' });
  y += 8;
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.75);
  doc.line(margin, y, pageWidth - margin, y);

  // Case banner: Cr. No. on the left, stage / overall stay on the right
  y += 12;
  doc.setFillColor(...LIGHT_BG);
  doc.setDrawColor(213, 204, 168);
  doc.roundedRect(margin, y, contentWidth, 28, 4, 4, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...NAVY);
  doc.text(`CR. NO: ${val(c.crimeNo)}`, margin + 12, y + 18);
  const stayCount = petitions.filter(p => orderOf(p).text === 'Stay').length;
  const right = [c.district?.name, c.caseType, c.caseStage, stayCount ? `STAY (${stayCount})` : null]
    .filter(Boolean).join('  ·  ').toUpperCase();
  doc.setFontSize(8.5);
  doc.setTextColor(140, 60, 20);
  doc.text(right, pageWidth - margin - 12, y + 18, { align: 'right' });
  y += 34;

  // I. Case & FIR Details
  kvTable('I. CASE & FIR DETAILS', [
    [label('District:'), val(c.district?.name), label('Cr. No.:'), val(c.crimeNo)],
    [label('Complainant Name:'), val(c.complainantName), label('Date of Registration FIR:'), formatDate(c.firRegDate)],
    [label('Type of Case:'), val(c.caseType), label('Stage of the Case:'), val(c.caseStage)],
    [label('IO / Holding IO:'), val(c.ioName), label('IO Rank:'), val(c.ioDesignation)]
  ]);

  // II. Act & Section
  const acts = Array.isArray(c.actSections) && c.actSections.length
    ? c.actSections
    : (c.act || c.section || c.sectionOfLaw ? [{ act: c.act, section: c.section || c.sectionOfLaw }] : []);
  autoTable(doc, {
    startY: y,
    head: [[{ content: 'II. ACT & SECTION', colSpan: 3, styles: sectionHeaderStyles }], ['#', 'Act', 'Section']],
    body: acts.length ? acts.map((a, i) => [String(i + 1), val(a.act), val(a.section)]) : empty('No Acts and Sections recorded.', 3),
    theme: 'grid',
    styles: defaultTableStyles,
    headStyles: subHeadStyles,
    columnStyles: { 0: { cellWidth: 24, halign: 'center' }, 1: { cellWidth: 300, fontStyle: 'bold' }, 2: { cellWidth: contentWidth - 324 } },
    margin: { left: margin, right: margin }
  });
  y = doc.lastAutoTable.finalY + 10;

  // III. AGOs — status and, for those on stay, the petition they filed and its order
  ensureRoom(80);
  autoTable(doc, {
    startY: y,
    head: [
      [{ content: `III. AGO DETAILS (ACCUSED GOVERNMENT OFFICIALS) — ${agos.length}`, colSpan: 6, styles: sectionHeaderStyles }],
      ['#', 'Name of the AGO', 'Designation', 'Department', 'Status', 'High Court Stay']
    ],
    body: agos.length
      ? agos.map((a, i) => {
        const p = a.petitionId ? petitions.find(x => x.id === a.petitionId) : null;
        const o = p ? orderOf(p) : null;
        const agoSt = o?.text === 'Quashed' ? 'Quashed' : a.status;
        return [
          String(i + 1),
          val(a.name),
          val(a.designation),
          [a.department, a.subDepartment].filter(Boolean).join(' / ') || '—',
          { content: val(agoSt), styles: { fontStyle: 'bold', textColor: agoSt === 'Quashed' ? RED : agoSt === 'Stay' ? AMBER : agoSt === 'Charge Sheeted' ? NAVY : DARK_SLATE } },
          p
            ? { content: `${petitionNo(p)}${p.hcBench ? ` · ${p.hcBench}` : ''}\n${o.text}${p.hcStayDate ? ` · ${formatDate(p.hcStayDate)}` : ''}`, styles: { textColor: o.color, fontStyle: 'bold' } }
            : '—'
        ];
      })
      : empty('No AGOs recorded for this case.', 6),
    theme: 'grid',
    styles: defaultTableStyles,
    headStyles: subHeadStyles,
    columnStyles: {
      0: { cellWidth: 22, halign: 'center' },
      1: { cellWidth: 100, fontStyle: 'bold' },
      2: { cellWidth: 90 },
      3: { cellWidth: 100 },
      4: { cellWidth: 80 },
      5: { cellWidth: contentWidth - 392 }
    },
    margin: { left: margin, right: margin }
  });
  y = doc.lastAutoTable.finalY + 10;

  // IV. Court details (trial court)
  let n = 4;
  const roman = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
  if (c.courtName || c.sppName || c.ccNo || c.ptStage) {
    ensureRoom(80);
    const rows = [
      [label('Court Name:'), { content: val(c.courtName), colSpan: 3 }],
      [label('Name of the Spl PP:'), val(c.sppName), label('CC No:'), val(c.ccNo)],
      [label('Stage of the PT:'), { content: val(c.ptStage), colSpan: 3 }]
    ];
    if (c.judgementResult) {
      rows.push([
        label('Judgement Result:'),
        { content: c.judgementResult, styles: { fontStyle: 'bold', textColor: c.judgementResult === 'Conviction' ? RED : GREEN } },
        label(c.judgementResult === 'Conviction' ? 'Conviction Date:' : 'Acquittal Date:'),
        formatDate(c.judgementDate)
      ]);
    }
    kvTable(`${roman[n++]}. COURT DETAILS`, rows);
  }

  // One block per High Court petition, with the AGOs who filed it and any Supreme Court appeal
  petitions.forEach((p, i) => {
    ensureRoom(140);
    const o = orderOf(p);
    const filedBy = agos.filter(a => a.petitionId === p.id).map(a => a.name).filter(Boolean).join(', ');
    const title = `${roman[n] || n}. HON'BLE HIGH COURT — STAY DETAILS${petitions.length > 1 ? ` (PETITION ${i + 1} OF ${petitions.length})` : ''}`;
    kvTable(title, [
      [label('Petition No.:'), { content: petitionNo(p), styles: { fontStyle: 'bold' } }, label('Order / Status:'), { content: p.hcCourtOrders || o.text, styles: { fontStyle: 'bold', textColor: o.color } }],
      [label('Filed by (AGOs):'), { content: filedBy || '—', colSpan: 3 }],
      [label('Bench:'), val(p.hcBench), label('Court Hall:'), val(p.hcCourtHall)],
      [label('Date of Petition:'), formatDate(p.hcPetitionDate), label('Respondents:'), val(p.hcRespondents)],
      [label('Date of Stay:'), formatDate(p.hcStayDate), label('Stay Type:'), val(p.hcStayType)],
      [label('Information about Counsel:'), val(p.hcCounselInfoStatus), label('Info Given to IO:'), formatDate(p.hcCounselInformedDate)],
      [label('Parawise Remarks:'), val(p.hcParawiseStatus), label('Submitted Date:'), formatDate(p.hcParawiseRemarksDate)],
      [label('Hearing Status:'), val(p.hcHearingStatus), label('Next Hearing Date:'), formatDate(p.hcNextHearingDate)],
      [label('Name of the Counsel:'), val(p.hcCounselName), label('Intimation to CLC:'), formatDate(p.hcClcIntimationDate)],
      [label('Opinion of CLC:'), val(p.hcClcOpinion), label('Opinion Date:'), formatDate(p.hcClcOpinionDate)],
      [label('Appeal to Supreme Court:'), { content: val(p.petitionerAppealToSc), colSpan: 3 }]
    ]);
    if (p.scPetitionNo || p.scPetitionType || p.scCourtOrders) {
      ensureRoom(90);
      kvTable(`HON'BLE SUPREME COURT${petitions.length > 1 ? ` (FROM PETITION ${i + 1})` : ''}`, [
        [label('Petition Type:'), val(p.scPetitionType), label('Petition / Diary No.:'), val(p.scPetitionNo)],
        [label('Date of Petition:'), formatDate(p.scPetitionDate), label('Hearing Date:'), formatDate(p.scHearingDate)],
        [label('Petitioner Name:'), val(p.scPetitionerName), label('Respondents:'), val(p.scRespondents)],
        [label('Orders of the Court:'), val(p.scCourtOrders), label('Name of the Counsel:'), val(p.scCounselName)]
      ]);
    }
    n++;
  });

  // Verification box
  y += 4;
  ensureRoom(60);
  doc.setDrawColor(213, 204, 168);
  doc.setFillColor(...LIGHT_BG);
  doc.roundedRect(margin, y, contentWidth, 48, 4, 4, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(...NAVY);
  doc.text('OFFICIAL RECORD VERIFICATION', margin + 10, y + 13);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...MUTED_GRAY);
  const printed = new Date().toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
  doc.text('Case summary generated from the Karnataka Lokayukta Case Details register.', margin + 10, y + 24);
  doc.text(`Generated on: ${printed} IST | Last updated: ${c.updatedAt ? formatDate(c.updatedAt) : '—'}`, margin + 10, y + 35);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(60, 60, 60);
  doc.text('Investigating / Competent Officer Signature', pageWidth - margin - 12, y + 35, { align: 'right' });

  const totalPages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(140, 140, 140);
    doc.text(`Karnataka Lokayukta · Case Details Summary · Cr. No. ${c.crimeNo || '—'} · Page ${i} of ${totalPages}`, pageWidth / 2, pageHeight - 12, { align: 'center' });
  }

  const cleanNo = (c.crimeNo || 'case').replace(/[/\\?%*:|"<> ]/g, '-');
  doc.save(`Lokayukta_Case_Summary_${cleanNo}.pdf`);
}
