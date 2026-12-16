// Zero-dependency Native Excel (.xlsx OOXML), CSV (PT-BR UTF-8 BOM), TSV Clipboard & JSON Exporters

window.TRExporters = (function () {
  'use strict';

  function sanitizeFilename(name) {
    const cleaned = String(name || '')
      .replace(/[\\/]+/g, '-')
      .replace(/[<>:"|?*\x00-\x1F]+/g, '')
      .replace(/\s+/g, ' ')
      .replace(/^[.\s-]+|[.\s-]+$/g, '')
      .slice(0, 90)
      .trim();
    return cleaned || 'projeto';
  }

  function buildExportBaseName(project, middleSuffix = '') {
    const rawName = project?.metadata?.titulo || project?.sourceName || 'projeto';
    let base = sanitizeFilename(rawName);
    // Avoid duplicating "-análise" if project name already ends with it
    base = base.replace(/-an[áa]lise$/i, '').trim() || 'projeto';
    return middleSuffix ? `${base}-${middleSuffix}-análise` : `${base}-análise`;
  }

  function downloadBlob(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 500);
  }

  // ==================== CSV (PT-BR UTF-8 BOM) ====================

  function escapeCsvCell(value, delim = ';') {
    const str = String(value ?? '').replace(/\r?\n/g, ' ');
    if (str.includes(delim) || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function formatBrNum(n) {
    const num = Number(n) || 0;
    return num.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function getItemsRows(project) {
    const headers = [
      'Lote',
      'Item',
      'CATMAT/CATSER',
      'Descrição do Item',
      'Categoria',
      'Unidade',
      'Quantidade',
      'Valor Unitário (R$)',
      'Valor Total (R$)',
      'Garantia',
      'Prazo de Entrega',
      'Normas / Certificações',
      'Status',
      'Observações'
    ];
    const rows = project.items.map(it => [
      it.lote,
      it.item,
      it.catmat,
      it.descricao,
      it.categoria,
      it.unidade,
      it.quantidade,
      it.valorUnitario,
      it.valorTotal,
      it.garantia,
      it.prazo,
      (it.normas || []).join(', '),
      it.status,
      it.observacao
    ]);
    return { headers, rows };
  }

  function getSpecsRows(project) {
    const headers = [
      'Item Ref.',
      'Lote',
      'Seção de Origem',
      'Produto / Serviço',
      'Parâmetro Técnico',
      'Especificação Exigida',
      'Criticidade',
      'Métricas / Valores',
      'Normas / Certificações',
      'Conformidade',
      'Proposta / Evidência'
    ];
    const rows = project.specs.map(sp => [
      sp.itemRef,
      sp.lote,
      sp.sectionTitle || 'Termo de Referência',
      sp.itemDescricao,
      sp.parametro,
      sp.especificacao,
      sp.criticidade,
      sp.metrica,
      (sp.normas || []).join(', '),
      sp.conformidade,
      sp.observacao
    ]);
    return { headers, rows };
  }

  function exportCsv(project, mode = 'specs') {
    const isItems = mode === 'items';
    const { headers, rows } = isItems ? getItemsRows(project) : getSpecsRows(project);
    const csvLines = [headers.map(h => escapeCsvCell(h, ';')).join(';')];

    for (const row of rows) {
      const formatted = row.map((val, idx) => {
        if (isItems && (idx === 7 || idx === 8)) return escapeCsvCell(formatBrNum(val), ';');
        return escapeCsvCell(val, ';');
      });
      csvLines.push(formatted.join(';'));
    }

    const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const middle = isItems ? 'itens' : '';
    downloadBlob(blob, `${buildExportBaseName(project, middle)}.csv`);
  }

  async function copyTsvToClipboard(project, mode = 'specs') {
    const isItems = mode === 'items';
    const { headers, rows } = isItems ? getItemsRows(project) : getSpecsRows(project);
    const lines = [headers.join('\t')];

    for (const row of rows) {
      const formatted = row.map((val, idx) => {
        if (isItems && (idx === 7 || idx === 8)) return formatBrNum(val);
        return String(val ?? '').replace(/[\t\r\n]+/g, ' ');
      });
      lines.push(formatted.join('\t'));
    }

    const text = lines.join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    return rows.length;
  }

  function exportJson(project) {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json;charset=utf-8' });
    downloadBlob(blob, `${buildExportBaseName(project)}.json`);
  }

  // ==================== NATIVE MULTI-SHEET XLSX (OOXML ZIP) ====================

  function xmlEsc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;')
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
  }

  function colIndexToLetter(colIdx) {
    let letter = '';
    let n = colIdx + 1;
    while (n > 0) {
      const rem = (n - 1) % 26;
      letter = String.fromCharCode(65 + rem) + letter;
      n = Math.floor((n - 1) / 26);
    }
    return letter;
  }

  function buildWorksheetXml({ columns, rows, autoFilterLastCol, freezeHeader = true }) {
    const colsXml = columns
      .map((c, idx) => `<col min="${idx + 1}" max="${idx + 1}" width="${c.width || 18}" customWidth="1"/>`)
      .join('');

    let sheetDataXml = '';
    rows.forEach((row, rIdx) => {
      const rowNum = rIdx + 1;
      const heightAttr = row.height ? ` ht="${row.height}" customHeight="1"` : '';
      let cellsXml = '';
      row.cells.forEach((cell, cIdx) => {
        const ref = `${colIndexToLetter(cIdx)}${rowNum}`;
        const styleId = cell.s !== undefined ? cell.s : 0;
        if (cell.f) {
          cellsXml += `<c r="${ref}" s="${styleId}"><f>${xmlEsc(cell.f)}</f></c>`;
        } else if (cell.t === 'n' && Number.isFinite(Number(cell.v))) {
          cellsXml += `<c r="${ref}" s="${styleId}"><v>${Number(cell.v)}</v></c>`;
        } else {
          cellsXml += `<c r="${ref}" t="inlineStr" s="${styleId}"><is><t xml:space="preserve">${xmlEsc(cell.v)}</t></is></c>`;
        }
      });
      sheetDataXml += `<row r="${rowNum}"${heightAttr}>${cellsXml}</row>`;
    });

    const sheetViews = freezeHeader
      ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
      : `<sheetViews><sheetView workbookViewId="0"/></sheetViews>`;

    const autoFilter =
      autoFilterLastCol && rows.length >= 1
        ? `<autoFilter ref="A1:${colIndexToLetter(autoFilterLastCol - 1)}${rows.length}"/>`
        : '';

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  ${sheetViews}
  <cols>${colsXml}</cols>
  <sheetData>${sheetDataXml}</sheetData>
  ${autoFilter}
</worksheet>`;
  }

  function buildStylesXml() {
    // Style indices:
    // 0: default text (wrap)
    // 1: table header (navy bg, white bold text)
    // 2: number integer
    // 3: currency BRL (R$ #,##0.00)
    // 4: totals row label (light slate bg, bold)
    // 5: totals row currency (light slate bg, bold, BRL)
    // 6: metadata key label (soft blue bg, bold)
    // 7: section title (large bold navy)
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="2">
    <numFmt numFmtId="164" formatCode="&quot;R$&quot; #,##0.00"/>
    <numFmt numFmtId="165" formatCode="#,##0.##"/>
  </numFmts>
  <fonts count="4">
    <font><sz val="10"/><color rgb="FF1E293B"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
    <font><b/><sz val="13"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E3A5F"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="8">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="left" wrapText="1"/></xf>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" horizontal="right"/></xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" horizontal="right"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
    <xf numFmtId="164" fontId="2" fillId="3" borderId="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="right"/></xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>
    <xf numFmtId="0" fontId="3" fillId="0" borderId="0" applyFont="1"/>
  </cellXfs>
</styleSheet>`;
  }

  function exportXlsx(project) {
    const meta = project.metadata || {};
    const totalValor = project.items.reduce((acc, it) => acc + (Number(it.valorTotal) || 0), 0);

    // 1. Sheet: Resumo_TR
    const resumoRows = [
      { height: 26, cells: [{ v: 'RESUMO EXECUTIVO — TERMO DE REFERÊNCIA PLANILHADO', s: 7 }, { v: '', s: 0 }] },
      { height: 22, cells: [{ v: 'Campo', s: 1 }, { v: 'Valor Extraído', s: 1 }] },
      { cells: [{ v: 'Título / Identificação', s: 6 }, { v: meta.titulo || '', s: 0 }] },
      { cells: [{ v: 'Órgão / Contratante', s: 6 }, { v: meta.orgao || '', s: 0 }] },
      { cells: [{ v: 'Processo SEI / Administrativo', s: 6 }, { v: meta.processo || '', s: 0 }] },
      { cells: [{ v: 'Modalidade / Critério', s: 6 }, { v: meta.modalidade || '', s: 0 }] },
      { cells: [{ v: 'Objeto', s: 6 }, { v: meta.objeto || '', s: 0 }] },
      { cells: [{ v: 'Prazo Global Identificado', s: 6 }, { v: meta.prazoGlobal || '—', s: 0 }] },
      { cells: [{ v: 'Total de Itens Planilhados', s: 6 }, { t: 'n', v: project.items.length, s: 2 }] },
      { cells: [{ v: 'Total de Especificações Técnicas', s: 6 }, { t: 'n', v: project.specs.length, s: 2 }] },
      { cells: [{ v: 'Valor Global Estimado (R$)', s: 6 }, { t: 'n', v: totalValor, s: 3 }] },
      { cells: [{ v: 'Exportado em', s: 6 }, { v: new Date().toLocaleString('pt-BR'), s: 0 }] }
    ];
    const sheet1Xml = buildWorksheetXml({
      columns: [{ width: 32 }, { width: 85 }],
      rows: resumoRows,
      freezeHeader: false
    });

    // 2. Sheet: Planilha_Itens
    const { headers: itemHeaders, rows: itemData } = getItemsRows(project);
    const itemSheetRows = [
      { height: 26, cells: itemHeaders.map(h => ({ v: h, s: 1 })) }
    ];
    itemData.forEach(r => {
      itemSheetRows.push({
        cells: r.map((val, idx) => {
          if (idx === 6) return { t: 'n', v: Number(val) || 0, s: 2 };
          if (idx === 7 || idx === 8) return { t: 'n', v: Number(val) || 0, s: 3 };
          return { v: val, s: 0 };
        })
      });
    });
    // Add Excel SUM totals row
    if (itemData.length > 0) {
      const lastDataRow = itemData.length + 1;
      itemSheetRows.push({
        height: 22,
        cells: [
          { v: 'TOTAL', s: 4 },
          { v: `${itemData.length} itens`, s: 4 },
          { v: '', s: 4 },
          { v: 'Totais Consolidados da Planilha', s: 4 },
          { v: '', s: 4 },
          { v: '', s: 4 },
          { f: `SUM(G2:G${lastDataRow})`, s: 4 },
          { v: '', s: 4 },
          { f: `SUM(I2:I${lastDataRow})`, s: 5 },
          { v: '', s: 4 },
          { v: '', s: 4 },
          { v: '', s: 4 },
          { v: '', s: 4 },
          { v: '', s: 4 }
        ]
      });
    }
    const sheet2Xml = buildWorksheetXml({
      columns: [
        { width: 9 }, { width: 9 }, { width: 16 }, { width: 42 }, { width: 22 },
        { width: 10 }, { width: 13 }, { width: 18 }, { width: 18 }, { width: 20 },
        { width: 18 }, { width: 28 }, { width: 16 }, { width: 28 }
      ],
      rows: itemSheetRows,
      autoFilterLastCol: itemHeaders.length
    });

    // 3. Sheet: Especificacoes_Tecnicas
    const { headers: specHeaders, rows: specData } = getSpecsRows(project);
    const specSheetRows = [
      { height: 26, cells: specHeaders.map(h => ({ v: h, s: 1 })) },
      ...specData.map(r => ({ cells: r.map(v => ({ v, s: 0 })) }))
    ];
    const sheet3Xml = buildWorksheetXml({
      columns: [
        { width: 12 }, { width: 9 }, { width: 22 }, { width: 30 }, { width: 24 }, { width: 62 },
        { width: 14 }, { width: 24 }, { width: 24 }, { width: 16 }, { width: 30 }
      ],
      rows: specSheetRows,
      autoFilterLastCol: specHeaders.length
    });

    // 4. Sheet: Normas_e_Certificacoes
    const normMap = new Map();
    project.specs.forEach(sp => {
      (sp.normas || []).forEach(n => {
        if (!normMap.has(n)) normMap.set(n, { count: 0, items: new Set() });
        const entry = normMap.get(n);
        entry.count++;
        entry.items.add(sp.itemRef);
      });
    });
    const normRows = [
      { height: 26, cells: [{ v: 'Norma / Certificação', s: 1 }, { v: 'Ocorrências', s: 1 }, { v: 'Itens Vinculados', s: 1 }] }
    ];
    Array.from(normMap.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .forEach(([norm, info]) => {
        normRows.push({
          cells: [
            { v: norm, s: 0 },
            { t: 'n', v: info.count, s: 2 },
            { v: Array.from(info.items).join(', '), s: 0 }
          ]
        });
      });
    const sheet4Xml = buildWorksheetXml({
      columns: [{ width: 32 }, { width: 15 }, { width: 45 }],
      rows: normRows,
      autoFilterLastCol: 3
    });

    // 5. Sheet: Secoes_do_Edital
    const secRows = [
      {
        height: 26,
        cells: [
          { v: 'Classificação da Seção', s: 1 },
          { v: 'Título Detectado no Documento', s: 1 },
          { v: 'Escopo de Extração', s: 1 },
          { v: 'Linhas', s: 1 },
          { v: 'Itens Extraídos', s: 1 },
          { v: 'Especificações Extraídas', s: 1 }
        ]
      }
    ];
    (project.sections || []).forEach(sec => {
      secRows.push({
        cells: [
          { v: sec.typeLabel || sec.type, s: 0 },
          { v: sec.title || '', s: 0 },
          { v: sec.included ? 'Extraída (TR / Anexo do TR)' : 'Ignorada', s: 0 },
          { v: `${sec.startLine}–${sec.endLine} (${sec.lineCount} linhas)`, s: 0 },
          { t: 'n', v: sec.extractedItems || 0, s: 2 },
          { t: 'n', v: sec.extractedSpecs || 0, s: 2 }
        ]
      });
    });
    const sheet5Xml = buildWorksheetXml({
      columns: [{ width: 32 }, { width: 46 }, { width: 26 }, { width: 22 }, { width: 16 }, { width: 22 }],
      rows: secRows,
      autoFilterLastCol: 6
    });

    const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet4.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet5.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

    const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

    const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Resumo_TR" sheetId="1" r:id="rId1"/>
    <sheet name="Planilha_Itens" sheetId="2" r:id="rId2"/>
    <sheet name="Especificacoes_Tecnicas" sheetId="3" r:id="rId3"/>
    <sheet name="Normas_e_Certificacoes" sheetId="4" r:id="rId4"/>
    <sheet name="Secoes_do_Edital" sheetId="5" r:id="rId5"/>
  </sheets>
</workbook>`;

    const wbRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet4.xml"/>
  <Relationship Id="rId5" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet5.xml"/>
  <Relationship Id="rId6" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

    const files = [
      { name: '[Content_Types].xml', data: contentTypesXml },
      { name: '_rels/.rels', data: rootRelsXml },
      { name: 'xl/workbook.xml', data: workbookXml },
      { name: 'xl/_rels/workbook.xml.rels', data: wbRelsXml },
      { name: 'xl/styles.xml', data: buildStylesXml() },
      { name: 'xl/worksheets/sheet1.xml', data: sheet1Xml },
      { name: 'xl/worksheets/sheet2.xml', data: sheet2Xml },
      { name: 'xl/worksheets/sheet3.xml', data: sheet3Xml },
      { name: 'xl/worksheets/sheet4.xml', data: sheet4Xml },
      { name: 'xl/worksheets/sheet5.xml', data: sheet5Xml }
    ];

    const zipBytes = createStoredZip(files);
    const blob = new Blob([zipBytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
    downloadBlob(blob, `${buildExportBaseName(project)}.xlsx`);
  }

  // Minimal IEEE 802.3 CRC32 + Uncompressed ZIP builder (100% standard, zero dependencies)
  const CRC_TABLE = (function () {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let k = 0; k < 8; k++) {
        c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      }
      table[i] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function createStoredZip(entries) {
    const encoder = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = encoder.encode(entry.name);
      const dataBytes = typeof entry.data === 'string' ? encoder.encode(entry.data) : entry.data;
      const crc = crc32(dataBytes);

      // Local file header (30 bytes + name)
      const localHeader = new ArrayBuffer(30 + nameBytes.length);
      const lv = new DataView(localHeader);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true); // version needed
      lv.setUint16(6, 0x0800, true); // UTF-8 flag
      lv.setUint16(8, 0, true); // method 0 = store
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, dataBytes.length, true);
      lv.setUint32(22, dataBytes.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      new Uint8Array(localHeader, 30).set(nameBytes);

      // Central directory header (46 bytes + name)
      const centralHeader = new ArrayBuffer(46 + nameBytes.length);
      const cv = new DataView(centralHeader);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, dataBytes.length, true);
      cv.setUint32(24, dataBytes.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      new Uint8Array(centralHeader, 46).set(nameBytes);

      localParts.push(new Uint8Array(localHeader), dataBytes);
      centralParts.push(new Uint8Array(centralHeader));
      offset += 30 + nameBytes.length + dataBytes.length;
    }

    const centralStart = offset;
    let centralSize = 0;
    centralParts.forEach(p => (centralSize += p.length));

    // End of central directory (22 bytes)
    const eocd = new ArrayBuffer(22);
    const ev = new DataView(eocd);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, centralStart, true);
    ev.setUint16(20, 0, true);

    const totalLen = offset + centralSize + 22;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    for (const p of localParts) {
      out.set(p, pos);
      pos += p.length;
    }
    for (const p of centralParts) {
      out.set(p, pos);
      pos += p.length;
    }
    out.set(new Uint8Array(eocd), pos);
    return out;
  }

  return {
    buildExportBaseName,
    exportXlsx,
    exportCsv,
    copyTsvToClipboard,
    exportJson
  };
})();
