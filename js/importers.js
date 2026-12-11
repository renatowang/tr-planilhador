// Multi-format document importer for Termo de Referência (PDF, DOCX, TXT, MD, HTML, CSV, RTF, JSON)
// DOCX is parsed 100% natively in the browser (ZIP + DecompressionStream + DOMParser) preserving tables!

window.TRImporters = (function () {
  'use strict';

  /**
   * Read a File object and return { type: 'text' | 'project', text?, project?, fileName, format, pageCount?, warnings? }
   */
  async function importFile(file) {
    const fileName = file.name || 'documento.txt';
    const ext = (fileName.split('.').pop() || '').toLowerCase();

    if (ext === 'json') {
      const raw = await file.text();
      try {
        const parsed = JSON.parse(raw);
        if (parsed && parsed._trsheetVersion && Array.isArray(parsed.items)) {
          return { type: 'project', project: parsed, fileName, format: 'JSON (Projeto TRSheet)' };
        }
      } catch (_) {
        // fall through to text
      }
      return { type: 'text', text: raw, fileName, format: 'JSON' };
    }

    if (ext === 'docx') {
      const buffer = await file.arrayBuffer();
      const result = await extractDocx(buffer);
      return {
        type: 'text',
        text: result.text,
        tablesFound: result.tablesFound,
        fileName,
        format: 'DOCX (Word)',
        warnings: result.warnings || []
      };
    }

    if (ext === 'pdf') {
      const buffer = await file.arrayBuffer();
      const result = await extractPdf(buffer);
      return {
        type: 'text',
        text: result.text,
        pageCount: result.pageCount,
        fileName,
        format: 'PDF',
        warnings: result.warnings || []
      };
    }

    if (ext === 'html' || ext === 'htm') {
      const raw = await file.text();
      const text = extractHtml(raw);
      return { type: 'text', text, fileName, format: 'HTML' };
    }

    if (ext === 'rtf') {
      const raw = await file.text();
      const text = stripRtf(raw);
      return { type: 'text', text, fileName, format: 'RTF' };
    }

    if (ext === 'csv' || ext === 'tsv') {
      const raw = await file.text();
      const text = csvToMarkdownTable(raw, ext === 'tsv' ? '\t' : null);
      return { type: 'text', text, fileName, format: ext.toUpperCase() };
    }

    // Default: txt, md, etc.
    const raw = await file.text();
    return { type: 'text', text: raw, fileName, format: ext ? ext.toUpperCase() : 'TXT' };
  }

  /**
   * Native zero-dependency DOCX extractor using ZIP Central Directory + DecompressionStream('deflate-raw')
   */
  async function extractDocx(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const view = new DataView(arrayBuffer);

    // Find End of Central Directory (EOCD) signature 0x06054b50
    let eocdOffset = -1;
    const minSearch = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= minSearch; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) {
      throw new Error('Arquivo .docx inválido ou corrompido (assinatura ZIP não encontrada).');
    }

    const totalEntries = view.getUint16(eocdOffset + 10, true);
    const centralDirOffset = view.getUint32(eocdOffset + 16, true);

    let offset = centralDirOffset;
    let documentXmlBytes = null;

    for (let e = 0; e < totalEntries; e++) {
      if (offset + 46 > bytes.length || view.getUint32(offset, true) !== 0x02014b50) break;

      const compressionMethod = view.getUint16(offset + 10, true);
      const compressedSize = view.getUint32(offset + 20, true);
      const nameLen = view.getUint16(offset + 28, true);
      const extraLen = view.getUint16(offset + 30, true);
      const commentLen = view.getUint16(offset + 32, true);
      const localHeaderOffset = view.getUint32(offset + 42, true);

      const entryName = new TextDecoder('utf-8').decode(bytes.subarray(offset + 46, offset + 46 + nameLen));

      if (entryName === 'word/document.xml') {
        const localNameLen = view.getUint16(localHeaderOffset + 26, true);
        const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
        const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
        const compressedSlice = bytes.subarray(dataStart, dataStart + compressedSize);

        if (compressionMethod === 0) {
          documentXmlBytes = compressedSlice;
        } else if (compressionMethod === 8) {
          documentXmlBytes = await inflateRaw(compressedSlice);
        } else {
          throw new Error('Método de compressão ZIP não suportado no arquivo .docx (' + compressionMethod + ').');
        }
        break;
      }

      offset += 46 + nameLen + extraLen + commentLen;
    }

    if (!documentXmlBytes) {
      throw new Error('Conteúdo word/document.xml não encontrado no arquivo .docx.');
    }

    const xmlText = new TextDecoder('utf-8').decode(documentXmlBytes);
    return parseWordDocumentXml(xmlText);
  }

  async function inflateRaw(compressedBytes) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Seu navegador não suporta DecompressionStream para descompactar arquivos .docx.');
    }
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(compressedBytes);
    writer.close();
    const out = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(out);
  }

  function parseWordDocumentXml(xmlText) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'application/xml');
    const body = doc.getElementsByTagNameNS('*', 'body')[0] || doc.documentElement;
    const lines = [];
    let tablesFound = 0;

    for (let i = 0; i < body.childNodes.length; i++) {
      const node = body.childNodes[i];
      if (node.nodeType !== 1) continue;
      const local = node.localName;

      if (local === 'p') {
        const text = extractParagraphText(node);
        if (text.trim()) {
          lines.push(text.trim());
        } else if (lines.length && lines[lines.length - 1] !== '') {
          lines.push('');
        }
      } else if (local === 'tbl') {
        const tableLines = extractWordTable(node);
        if (tableLines.length > 0) {
          tablesFound++;
          lines.push('');
          lines.push(...tableLines);
          lines.push('');
        }
      } else if (local === 'sdt') {
        // Structured document tag (sometimes wraps paragraphs/tables)
        const innerParas = node.getElementsByTagNameNS('*', 'p');
        for (let p = 0; p < innerParas.length; p++) {
          const text = extractParagraphText(innerParas[p]);
          if (text.trim()) lines.push(text.trim());
        }
      }
    }

    return {
      text: lines.join('\n').replace(/\n{3,}/g, '\n\n').trim(),
      tablesFound,
      warnings: []
    };
  }

  function extractParagraphText(pNode) {
    let out = '';
    const walk = (n) => {
      for (let i = 0; i < n.childNodes.length; i++) {
        const child = n.childNodes[i];
        if (child.nodeType !== 1) continue;
        const name = child.localName;
        if (name === 't') {
          out += child.textContent || '';
        } else if (name === 'tab') {
          out += ' ';
        } else if (name === 'br' || name === 'cr') {
          out += '\n';
        } else if (name !== 'pPr' && name !== 'rPr' && name !== 'del') {
          walk(child);
        }
      }
    };
    walk(pNode);
    return out.replace(/[ \t]+/g, ' ');
  }

  function extractWordTable(tblNode) {
    const rows = [];
    for (let i = 0; i < tblNode.childNodes.length; i++) {
      const tr = tblNode.childNodes[i];
      if (tr.nodeType !== 1 || tr.localName !== 'tr') continue;
      const cells = [];
      for (let j = 0; j < tr.childNodes.length; j++) {
        const tc = tr.childNodes[j];
        if (tc.nodeType !== 1 || tc.localName !== 'tc') continue;
        const paras = tc.getElementsByTagNameNS('*', 'p');
        const cellParts = [];
        for (let p = 0; p < paras.length; p++) {
          const pt = extractParagraphText(paras[p]).trim();
          if (pt) cellParts.push(pt);
        }
        const cellText = cellParts.join(' ; ').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
        cells.push(cellText);
      }
      if (cells.some(c => c.length > 0)) {
        rows.push('| ' + cells.join(' | ') + ' |');
      }
    }
    return rows;
  }

  /**
   * PDF extractor using PDF.js (loaded via CDN in index.html)
   * Reconstructs lines by Y coordinate and detects column gaps for tabular TRs.
   */
  async function extractPdf(arrayBuffer) {
    const pdfjs = window.pdfjsLib;
    if (!pdfjs) {
      throw new Error(
        'A biblioteca PDF.js não pôde ser carregada (verifique sua conexão com a internet) ou cole o texto do PDF diretamente na aba "Colar Texto".'
      );
    }

    const loadingTask = pdfjs.getDocument({ data: arrayBuffer });
    const pdf = await loadingTask.promise;
    const pageTexts = [];
    const warnings = [];

    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const textContent = await page.getTextContent();
      const items = textContent.items.filter(it => it.str && it.str.trim().length > 0);

      // Group items into visual lines by Y position (transform[5])
      const lines = [];
      for (const item of items) {
        const x = item.transform[4];
        const y = item.transform[5];
        const width = item.width || 0;
        let line = lines.find(l => Math.abs(l.y - y) <= 3.2);
        if (!line) {
          line = { y, chunks: [] };
          lines.push(line);
        }
        line.chunks.push({ x, width, str: item.str });
      }

      // Sort lines top-to-bottom (higher Y first in PDF coordinates)
      lines.sort((a, b) => b.y - a.y);

      const pageLines = [];
      for (const line of lines) {
        line.chunks.sort((a, b) => a.x - b.x);
        let built = '';
        let prevEnd = null;
        let bigGaps = 0;

        for (const chunk of line.chunks) {
          if (prevEnd !== null) {
            const gap = chunk.x - prevEnd;
            if (gap > 26) {
              built += ' | ';
              bigGaps++;
            } else if (gap > 2.5) {
              built += ' ';
            }
          }
          built += chunk.str;
          prevEnd = chunk.x + chunk.width;
        }
        const cleaned = built.replace(/\s+/g, ' ').trim();
        if (cleaned) {
          pageLines.push(bigGaps >= 2 ? '| ' + cleaned + ' |' : cleaned);
        }
      }

      pageTexts.push(pageLines.join('\n'));
    }

    const fullText = pageTexts.join('\n\n').trim();
    if (!fullText || fullText.length < 30) {
      warnings.push(
        'Pouco texto extraído do PDF. Se o documento for um PDF escaneado (imagem), faça OCR antes ou copie o texto manualmente.'
      );
    }

    return {
      text: fullText,
      pageCount: pdf.numPages,
      warnings
    };
  }

  function extractHtml(htmlString) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlString, 'text/html');
    // Remove script and style
    doc.querySelectorAll('script, style, noscript').forEach(el => el.remove());

    const lines = [];
    const walk = (node) => {
      for (const child of node.childNodes) {
        if (child.nodeType === 3) {
          const t = child.textContent.replace(/\s+/g, ' ').trim();
          if (t) lines.push(t);
        } else if (child.nodeType === 1) {
          const tag = child.tagName.toLowerCase();
          if (tag === 'table') {
            lines.push('');
            child.querySelectorAll('tr').forEach(tr => {
              const cells = Array.from(tr.querySelectorAll('th, td')).map(td =>
                td.textContent.replace(/\|/g, '/').replace(/\s+/g, ' ').trim()
              );
              if (cells.some(Boolean)) {
                lines.push('| ' + cells.join(' | ') + ' |');
              }
            });
            lines.push('');
          } else if (['p', 'div', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'section', 'article'].includes(tag)) {
            const hasTable = child.querySelector('table');
            if (hasTable) {
              walk(child);
            } else {
              const t = child.textContent.replace(/\s+/g, ' ').trim();
              if (t) lines.push(t);
            }
          } else {
            walk(child);
          }
        }
      }
    };
    walk(doc.body || doc.documentElement);
    return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function stripRtf(rtf) {
    return rtf
      .replace(/\\par[d]?/g, '\n')
      .replace(/\\tab/g, ' ')
      .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/\\[a-z]+-?\d* ?/g, '')
      .replace(/[{}]/g, '')
      .replace(/\r\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function csvToMarkdownTable(raw, forcedDelimiter) {
    const lines = raw.split(/\r?\n/).filter(l => l.trim().length > 0);
    if (!lines.length) return '';
    const first = lines[0];
    const delim =
      forcedDelimiter ||
      ((first.match(/;/g) || []).length >= (first.match(/,/g) || []).length ? ';' : ',');

    return lines
      .map(line => {
        const cells = splitCsvLine(line, delim).map(c => c.replace(/\|/g, '/').trim());
        return '| ' + cells.join(' | ') + ' |';
      })
      .join('\n');
  }

  function splitCsvLine(line, delim) {
    const out = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delim && !inQuotes) {
        out.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current);
    return out;
  }

  return {
    importFile
  };
})();
