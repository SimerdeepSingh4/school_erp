export function escapePdfHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const SHARED_PDF_CSS = `
  @page { size: A4 portrait; margin: 14mm 12mm; }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    font-family: Georgia, "Times New Roman", serif;
    color: #142020;
    background: #ffffff;
    font-size: 12px;
    line-height: 1.5;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .pdf-shell { width: 100%; }
  .pdf-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
    border-bottom: 3px solid #B8860B;
    background: #057878;
    color: #ffffff;
    padding: 14px 18px;
    border-radius: 8px 8px 0 0;
    margin-bottom: 14px;
  }
  .pdf-header h1 {
    margin: 0;
    font-size: 18px;
    font-weight: 700;
    letter-spacing: 0.01em;
    color: #ffffff;
  }
  .pdf-header .pdf-sub {
    margin: 4px 0 0;
    font-size: 11.5px;
    color: #e6f4f4;
  }
  .pdf-brand {
    text-align: right;
    font-size: 10.5px;
    color: #FCE883;
    white-space: nowrap;
  }
  .pdf-brand strong {
    display: block;
    font-size: 12px;
    color: #ffffff;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  .pdf-meta {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
    gap: 8px;
    border: 1px solid #d5e0e0;
    border-left: 4px solid #B8860B;
    background: #f4f9f9;
    border-radius: 6px;
    padding: 10px 14px;
    margin-bottom: 14px;
    font-size: 11.5px;
  }
  .pdf-meta .meta-label {
    display: block;
    font-size: 9.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #057878;
  }
  .pdf-meta .meta-value {
    font-weight: 700;
    color: #142020;
  }
  .pdf-stats {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 14px;
  }
  .pdf-stat {
    flex: 1 1 110px;
    border: 1px solid #d5e0e0;
    border-top: 3px solid #057878;
    border-radius: 6px;
    padding: 8px 10px;
    background: #ffffff;
  }
  .pdf-stat.gold { border-top-color: #B8860B; }
  .pdf-stat.green { border-top-color: #1B6B4F; }
  .pdf-stat.rose { border-top-color: #B0435F; }
  .pdf-stat span {
    display: block;
    font-size: 9.5px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #4c5e5e;
    font-weight: 700;
  }
  .pdf-stat strong {
    display: block;
    margin-top: 2px;
    font-size: 15px;
    color: #142020;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    margin: 10px 0 14px;
    font-size: 11px;
  }
  thead { display: table-header-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  th {
    background: #057878;
    color: #ffffff;
    font-size: 9.5px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    padding: 8px 9px;
    border: 1px solid #046060;
    border-bottom: 2px solid #B8860B;
    text-align: left;
  }
  td {
    border: 1px solid #d5e0e0;
    padding: 6.5px 9px;
    text-align: left;
    vertical-align: top;
    color: #142020;
  }
  tbody tr:nth-child(even) td { background: #f8fbfb; }
  tfoot td {
    background: #eef5f5;
    font-weight: 700;
    border-top: 2px solid #057878;
  }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .badge {
    display: inline-block;
    padding: 1.5px 7px;
    border-radius: 999px;
    font-size: 9.5px;
    font-weight: 700;
    text-transform: capitalize;
    border: 1px solid #d5e0e0;
    background: #eef3f6;
    color: #142020;
  }
  .badge-success { background: #e6f5ef; color: #14533C; border-color: #b7d8c9; }
  .badge-error { background: #fcebef; color: #8F2D3E; border-color: #e6c2cb; }
  .badge-warning { background: #fff6dc; color: #8F6800; border-color: #e5d292; }
  .badge-info { background: #e8f0f6; color: #1E4D6B; border-color: #c2d5e3; }
  .pdf-body p { margin: 0 0 9px; }
  .pdf-body ul, .pdf-body ol { margin: 0 0 10px 20px; padding: 0; }
  .pdf-body li { margin-bottom: 3px; }
  .pdf-body hr { border: 0; border-top: 1px solid #d5e0e0; margin: 12px 0; }
  .pdf-body blockquote {
    margin: 10px 0;
    padding: 8px 12px;
    border-left: 3px solid #B8860B;
    background: #fffaf0;
    color: #4c5e5e;
    font-style: italic;
  }
  .pdf-body pre {
    background: #f4f9f9;
    border: 1px solid #d5e0e0;
    border-radius: 6px;
    padding: 10px 12px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10.5px;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .pdf-body code {
    background: #f4f9f9;
    padding: 1px 4px;
    border-radius: 4px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 10.5px;
  }
  .pdf-signatures {
    display: flex;
    justify-content: space-between;
    gap: 24px;
    margin-top: 44px;
    break-inside: avoid;
  }
  .pdf-sig {
    flex: 1;
    max-width: 190px;
    border-top: 1.5px solid #057878;
    padding-top: 6px;
    text-align: center;
    font-size: 11px;
    font-weight: 700;
    color: #057878;
  }
  .pdf-footer {
    margin-top: 18px;
    padding-top: 8px;
    border-top: 1px solid #d5e0e0;
    display: flex;
    justify-content: space-between;
    font-size: 9.5px;
    color: #6b7f7f;
  }
  @media print {
    .pdf-header { border-radius: 0; }
  }
`;

export function buildPdfDocumentHtml({
  title,
  subtitle = "",
  schoolName = "School ERP",
  meta = [],
  stats = [],
  bodyHtml = "",
  signatures = [],
  footerNote = "Official computer-generated document",
}) {
  const printedAt = new Date().toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const metaHtml = meta.length
    ? `<div class="pdf-meta">${meta
        .map(
          ({ label, value }) =>
            `<div><span class="meta-label">${escapePdfHtml(label)}</span><span class="meta-value">${escapePdfHtml(value)}</span></div>`,
        )
        .join("")}</div>`
    : "";

  const statsHtml = stats.length
    ? `<div class="pdf-stats">${stats
        .map(
          ({ label, value, tone = "" }) =>
            `<div class="pdf-stat ${escapePdfHtml(tone)}"><span>${escapePdfHtml(label)}</span><strong>${escapePdfHtml(value)}</strong></div>`,
        )
        .join("")}</div>`
    : "";

  const sigHtml = signatures.length
    ? `<div class="pdf-signatures">${signatures
        .map((label) => `<div class="pdf-sig">${escapePdfHtml(label)}</div>`)
        .join("")}</div>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapePdfHtml(title)}</title>
  <style>${SHARED_PDF_CSS}</style>
</head>
<body>
  <div class="pdf-shell">
    <header class="pdf-header">
      <div>
        <h1>${escapePdfHtml(title)}</h1>
        ${subtitle ? `<p class="pdf-sub">${escapePdfHtml(subtitle)}</p>` : ""}
      </div>
      <div class="pdf-brand">
        <strong>${escapePdfHtml(schoolName)}</strong>
        Generated ${escapePdfHtml(printedAt)}
      </div>
    </header>
    ${metaHtml}
    ${statsHtml}
    <div class="pdf-body">${bodyHtml}</div>
    ${sigHtml}
    <footer class="pdf-footer">
      <span>${escapePdfHtml(footerNote)}</span>
      <span>${escapePdfHtml(schoolName)}</span>
    </footer>
  </div>
</body>
</html>`;
}

export function openAndPrintPdf(html, docTitle = "Document") {
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    return;
  }
  const previousTitle = globalThis.document.title;
  globalThis.document.title = String(docTitle || "Document").replace(/[<>:"/\\|?*]+/g, "_");
  doc.open();
  doc.write(html);
  doc.close();
  iframe.contentWindow.focus();
  setTimeout(() => {
    iframe.contentWindow?.print();
    setTimeout(() => {
      globalThis.document.title = previousTitle;
      iframe.remove();
    }, 1000);
  }, 180);
}
