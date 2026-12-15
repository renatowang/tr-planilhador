// Termo de Referência (TR) & Edital Section-Aware Extraction Engine
// 1. Segments full Editais into sections (Corpo Principal, Termo de Referência, Anexos do TR, ETP, Minuta de Contrato, Minuta da ARP, Declarações, Outros Anexos)
// 2. Extracts items & technical specifications ONLY from Termo de Referência and Anexos do Termo de Referência!

window.TRParser = (function () {
  'use strict';

  let uidCounter = 1;
  function nextId(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${(uidCounter++).toString(36)}`;
  }

  // Canonical Edital section definitions
  const SECTION_META = {
    edital_principal: {
      label: 'Corpo Principal do Edital',
      shortLabel: 'Edital',
      extractByDefault: false,
      badgeClass: 'sec-edital'
    },
    termo_referencia: {
      label: 'Termo de Referência',
      shortLabel: 'Termo de Referência',
      extractByDefault: true,
      badgeClass: 'sec-tr'
    },
    anexo_tr: {
      label: 'Anexo do Termo de Referência',
      shortLabel: 'Anexo do TR',
      extractByDefault: true,
      badgeClass: 'sec-anexo-tr'
    },
    etp: {
      label: 'Estudo Técnico Preliminar (ETP)',
      shortLabel: 'ETP',
      extractByDefault: false,
      badgeClass: 'sec-etp'
    },
    minuta_contrato: {
      label: 'Minuta de Contrato',
      shortLabel: 'Minuta de Contrato',
      extractByDefault: false,
      badgeClass: 'sec-contrato'
    },
    minuta_arp: {
      label: 'Minuta da Ata de Registro de Preços',
      shortLabel: 'Minuta de ARP',
      extractByDefault: false,
      badgeClass: 'sec-arp'
    },
    declaracoes: {
      label: 'Declarações e Modelos',
      shortLabel: 'Declarações',
      extractByDefault: false,
      badgeClass: 'sec-declaracoes'
    },
    outros_anexos: {
      label: 'Outros Anexos',
      shortLabel: 'Outros Anexos',
      extractByDefault: false,
      badgeClass: 'sec-outros'
    }
  };

  // Known technical standards & certifications regexes
  const NORM_PATTERNS = [
    /\bABNT\s+NBR(?:\s+ISO(?:\/IEC)?)?\s*[\d.-]+(?:-\d+)?\b/gi,
    /\bNBR\s+[\d.-]+\b/gi,
    /\bISO(?:\/IEC)?\s*\d{4,5}(?:-\d+)?(?::\d{4})?\b/gi,
    /\bIEC\s*\d{4,5}(?:-\d+)*\b/gi,
    /\bIEEE\s*802\.\d+[a-z0-9\/-]*\b/gi,
    /\bNR-?\d{1,2}\b/g,
    /\bEIA-\d+[A-Z-]*\b/gi,
    /\bENERGY\s+STAR(?:\s+\d+(?:\.\d+)?)?\b/gi,
    /\bEPEAT(?:\s+(?:Gold|Silver|Bronze))?\b/gi,
    /\bANATEL\b/gi,
    /\bINMETRO\b/gi,
    /\bANVISA\b/gi,
    /\bRoHS\b/g,
    /\bLGPD\b/g,
    /\bLei\s*n[º°]?\s*14\.133(?:\/2021)?\b/gi,
    /\bLei\s*n[º°]?\s*13\.709(?:\/2018)?\b/gi,
    /\bT[ÜU]V(?:\s+Rheinland)?\b/gi,
    /\bTCG\s+Opal(?:\s+\d+(?:\.\d+)?)?\b/gi,
    /\bTPM\s*2\.0\b/gi,
    /\bVESA(?:\s+\d+x\d+\s*mm)?\b/gi,
    /\bWCAG\s*\d(?:\.\d)?\b/gi,
    /\bMITRE\s+ATT&CK\b/gi,
    /\bVFI-SS-\d+\b/gi,
    /\bAES-256\b/gi,
    /\bTLS\s*1\.\d\b/gi,
    /\bRAID\s*\d+(?:\+\d+)?\b/gi,
    /\bFC\s*\d+\s*Gbps\b/gi
  ];

  // Quantitative technical metrics regex
  const METRIC_REGEX =
    /\b\d+(?:[.,]\d+)?(?:\s*[x×]\s*\d+(?:[.,]\d+)?)?\s*(?:TB|GB(?:\/dia)?|MB(?:\/s)?|KB|GHz|MHz|Gbps|Mbps|Mpps|IOPS|kVA|kW|Wh|W|TR|BTU(?:\/h)?|cd\/m²|nits|Hz|dpi|ppm|ipm|mm|cm|m²|m³|kg|g|V|VAC|VDC|A|U|°C|%|dB|ms|horas?|h|minutos?|min|dias?(?:\s+(?:úteis|corridos))?|meses?|anos?|núcleos?|cores?|portas?|slots?|baias?|fontes?|polegadas?|pontos?|endereços?|VLANs?|tomadas?|unidades?|p[áa]ginas?(?:\s+por\s+minuto)?|folhas?)\b/gi;

  // Parameter inference map when there is no explicit "Key: Value" prefix
  const PARAM_KEYWORDS = [
    { label: 'Processador / CPU', re: /\b(processador|cpu|n[úu]cleos?|cores?|clock|ghz|passmark|x86|xeon|epyc)\b/i },
    { label: 'Memória RAM', re: /\b(mem[óo]ria\s*ram|ddr[45]|ecc|sodimm|dimm)\b/i },
    { label: 'Armazenamento / Storage', re: /\b(armazenamento|storage|ssd|nvme|sas|hd|hdd|disco|raid|iops|reten[çc][ãa]o|ingest[ãa]o|baias?)\b/i },
    { label: 'Tela / Display', re: /\b(tela|display|painel|resolu[çc][ãa]o|full\s*hd|4k|ips|nits|cd\/m²|srgb|polegadas)\b/i },
    { label: 'Conectividade / Portas', re: /\b(wi-?fi|bluetooth|ethernet|rj-?45|usb|hdmi|displayport|sfp|fibre\s*channel|fc|poe|portas|uplink|snmp|modbus|bacnet)\b/i },
    { label: 'Desempenho / Capacidade', re: /\b(comuta[çc][ãa]o|switching|mpps|throughput|efici[êe]ncia|rendimento|capacidade|carga\s+est[áa]tica|lat[êe]ncia)\b/i },
    { label: 'Energia / Bateria', re: /\b(bateria|autonomia|nobreak|ups|trif[áa]sic|monof[áa]sic|fonte|pdu|tomadas|bypass|pot[êe]ncia|kva|vac|hot-?swap)\b/i },
    { label: 'Climatização', re: /\b(climatiza[çc][ãa]o|resfriamento|compressor|downflow|umidade|temperatura|filtragem|btu|tr)\b/i },
    { label: 'Segurança / Privacidade', re: /\b(seguran[çc]a|tpm|criptografia|lgpd|nda|sigilo|autentica[çc][ãa]o|acl|siem|soar|forense|cust[óo]dia|biometr)\b/i },
    { label: 'Ergonomia / Dimensões', re: /\b(ergonomia|ajuste\s+de\s+altura|vesa|dimens[õo]es|largura|profundidade|peso|rack|42u|2u|1u|19\s*polegadas)\b/i },
    { label: 'Certificações / Normas', re: /\b(certifica[çc][ãa]o|norma|abnt|nbr|inmetro|anatel|iso|energy\s*star|epeat|rohs|nr-\d+)\b/i },
    { label: 'SLA / Nível de Serviço', re: /\b(sla|imr|mttd|mttr|disponibilidade|99[.,]\d|acionamento|atendimento|24x7|chamado)\b/i },
    { label: 'Garantia / Suporte', re: /\b(garantia|on-?site|rma|manuten[çc][ãa]o|suporte|firmware|substitui[çc][ãa]o)\b/i },
    { label: 'Instalação / Comissionamento', re: /\b(instala[çc][ãa]o|comissionamento|migra[çc][ãa]o|configura[çc][ãa]o|rackeamento|start-?up|aceite)\b/i },
    { label: 'Prazo de Entrega', re: /\b(prazo|entrega|execu[çc][ãa]o|ordem\s+de\s+fornecimento)\b/i },
    { label: 'Software / Licenciamento', re: /\b(sistema\s+operacional|windows|linux|licen[çc]a|saas|conector|integra[çc][ãa]o|software|gerenciamento)\b/i },
    { label: 'Equipe / Treinamento', re: /\b(equipe|analista|profissional|treinamento|t[ée]cnico|v[íi]nculo|capacita[çc][ãa]o)\b/i }
  ];

  // Category classification rules for items
  const CATEGORY_RULES = [
    { cat: 'Redes & Conectividade', re: /\b(switch|roteador|router|access\s*point|firewall|transceiver|sfp|patch\s*panel|fibra|cabo\s*de\s*rede|wi-?fi)\b/i },
    { cat: 'Hardware & TI', re: /\b(notebook|laptop|desktop|computador|workstation|monitor|servidor|server|storage|impressora|scanner|tablet|ssd|mem[óo]ria|teclado|mouse|webcam|projetor)\b/i },
    { cat: 'Energia & Climatização', re: /\b(nobreak|ups|gerador|ar-?condicionado|climatiza[çc][ãa]o|chiller|rack|pdu|estabilizador|bateria|quadro\s+el[ée]trico)\b/i },
    { cat: 'Segurança & SOC', re: /\b(soc|siem|csirt|edr|antiv[íi]rus|cibern[ée]tic|seguran[çc]a\s+da\s+informa[çc][ãa]o|cftv|c[âa]mera|controle\s+de\s+acesso|forense)\b/i },
    { cat: 'Software & Licenças', re: /\b(software|licen[çc]a|saas|cloud|nuvem|assinatura|erp|crm|microsoft|office|adobe|sistema)\b/i },
    { cat: 'Mobiliário', re: /\b(cadeira|mesa|esta[çc][ãa]o\s+de\s+trabalho|arm[áa]rio|gaveteiro|estante|poltrona|mobili[áa]rio)\b/i },
    { cat: 'Serviços & Manutenção', re: /\b(servi[çc]o|manuten[çc][ãa]o|opera[çc][ãa]o|suporte|consultoria|instala[çc][ãa]o|reforma|obra|banco\s+de\s+horas|treinamento)\b/i }
  ];

  // ==================== EDITAL SECTION SEGMENTER ====================

  /**
   * Detect and segment all major sections of a Brazilian Edital (or standalone TR).
   * Carefully avoids Table of Contents / Annex list false positives!
   */
  function detectEditalSections(lines) {
    const candidates = [];
    let trAnnexToken = null; // e.g. "I" when "ANEXO I - TERMO DE REFERÊNCIA" is seen

    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i].trim();
      if (!raw || raw.length > 170) continue;

      // Skip table lines, bullet/numbered list items, TOC entries with dotted leaders or trailing semicolons
      if (raw.startsWith('|')) continue;
      if (/^(?:\d+(?:\.\d+)+\.?|[a-z]\)|[-•▪▸*])\s+/i.test(raw)) continue;
      if (/\.{3,}\s*\d+\s*$/.test(raw)) continue;
      if (/;\s*$/.test(raw)) continue;

      const nextLine = findNextNonEmpty(lines, i + 1);
      const nextText = nextLine ? nextLine.text : '';
      const combined = nextText && nextText.length <= 130 && !/^(?:\d+\.|[a-z]\)|[-•])/i.test(nextText)
        ? `${raw} — ${nextText}`
        : raw;

      const hit = matchSectionBoundary(raw, nextText, combined, i, trAnnexToken);
      if (hit) {
        if (hit.type === 'termo_referencia' && hit.annexToken) {
          trAnnexToken = hit.annexToken;
        }
        candidates.push(hit);
        if (hit.consumedNextLine && nextLine) {
          i = nextLine.idx;
        }
      }
    }

    // Filter out clustered TOC/index lines: if 3+ candidates occur within <= 2 non-empty lines of each other,
    // they are almost certainly an index list like "Anexo I - TR / Anexo II - Contrato / Anexo III - ARP"
    const filtered = filterTocClusters(candidates, lines);

    // If no boundaries detected at all, inspect document start to decide standalone TR vs Edital
    if (filtered.length === 0) {
      const firstChunk = lines.slice(0, 30).join('\n');
      const isEditalOnly = /\bEDITAL\b/i.test(firstChunk) && !/\bTERMO\s+DE\s+REFER[ÊE]NCIA\b/i.test(firstChunk);
      const type = isEditalOnly ? 'edital_principal' : 'termo_referencia';
      return [buildSectionObject(type, isEditalOnly ? 'Corpo Principal do Edital' : 'Termo de Referência (Documento Integral)', 1, lines.length, lines)];
    }

    const sections = [];

    // Lines before the first boundary (if significant content exists)
    if (filtered[0].startLine > 1) {
      const preLines = lines.slice(0, filtered[0].startLine - 1).filter(l => l.trim().length > 0);
      if (preLines.length >= 2) {
        const preText = preLines.join('\n');
        const isTrPreamble =
          /^TERMO\s+DE\s+REFER[ÊE]NCIA/i.test(preLines[0].trim()) &&
          !/\bEDITAL\b/i.test(preLines[0].trim());
        const preType = isTrPreamble ? 'termo_referencia' : 'edital_principal';
        const preTitle = isTrPreamble
          ? preLines[0].trim()
          : extractEditalMainTitle(preLines) || 'Corpo Principal do Edital';
        sections.push(buildSectionObject(preType, preTitle, 1, filtered[0].startLine - 1, lines));
      } else {
        // Tiny preamble (e.g. blank lines or 1 header line), fold into first section
        filtered[0].startLine = 1;
      }
    }

    // Build sections from filtered boundaries
    for (let k = 0; k < filtered.length; k++) {
      const curr = filtered[k];
      const next = filtered[k + 1];
      const endLine = next ? next.startLine - 1 : lines.length;
      if (endLine < curr.startLine) continue;

      // Second pass refinement for anexo_tr using discovered trAnnexToken
      let finalType = curr.type;
      if (finalType === 'outros_anexos' && trAnnexToken && curr.annexToken) {
        const subRe = new RegExp(`^${escapeRegExp(trAnnexToken)}[-./][A-Z0-9]+$`, 'i');
        if (subRe.test(curr.annexToken)) {
          finalType = 'anexo_tr';
        }
      }

      sections.push(buildSectionObject(finalType, curr.title, curr.startLine, endLine, lines));
    }

    return sections;
  }

  function matchSectionBoundary(raw, nextText, combined, lineIdx, trAnnexToken) {
    const upper = raw.toUpperCase();

    // Ignore sentences that look like normal prose (contain verbs/articles and are long lowercase)
    const isLikelyHeading =
      raw === upper ||
      /^(?:ANEXO|AP[ÊE]NDICE|SUBANEXO|TERMO\s+DE\s+REFER[ÊE]NCIA|ESTUDO\s+T[ÉE]CNICO\s+PRELIMINAR|MINUTA|EDITAL|MODELOS?\s+DE\s+DECLARA|DECLARA[ÇC][ÕO]ES)/i.test(raw);
    if (!isLikelyHeading) return null;

    // 1. Explicit EDITAL header at very top of file (lines 0..5)
    if (lineIdx <= 5 && /^(?:EDITAL\b|PREG[ÃA]O\s+ELETR[ÔO]NICO\b|CONCORR[ÊE]NCIA\b)/i.test(raw)) {
      return {
        type: 'edital_principal',
        title: raw,
        startLine: lineIdx + 1,
        annexToken: null,
        consumedNextLine: false
      };
    }

    // 2. ANEXO / APÊNDICE / SUBANEXO boundary
    const annexMatch = raw.match(
      /^(?:ANEXO|AP[ÊE]NDICE|SUBANEXO)(?:\s+(?:DO|AO)\s+(?:ANEXO\s+[IVXLCDM0-9]+|TERMO\s+DE\s+REFER[ÊE]NCIA|TR))?\s*([IVXLCDM]+(?:[-./][A-Z0-9]+)?|\d+(?:[-./][A-Z0-9]+)?|[A-Z](?=\s*[-–—:]|\s*$))?(?:\s*[-–—:]\s*(.*))?$/i
    );

    if (annexMatch) {
      const annexToken = (annexMatch[1] || '').trim();
      const inlineSubtitle = (annexMatch[2] || '').trim();
      const hasInlineTitle = inlineSubtitle.length >= 3;
      const titleCandidate = hasInlineTitle ? raw : nextText ? `${raw} — ${nextText}` : raw;
      const checkText = hasInlineTitle ? raw : combined;

      // Reject false prose like "Anexo I deverá ser entregue assinado..."
      if (/\b(dever[áa]|ser[áa]|conforme|constante|previst[oa]|junto\s+[àa]|obedecer[áa])\b/i.test(raw)) {
        return null;
      }

      const type = classifyAnnexHeading(checkText, annexToken, trAnnexToken);
      return {
        type,
        title: cleanSectionTitle(titleCandidate),
        startLine: lineIdx + 1,
        annexToken,
        consumedNextLine: !hasInlineTitle && Boolean(nextText)
      };
    }

    // 3. Standalone Document Titles (without "ANEXO X" prefix)
    if (/^TERMO\s+DE\s+REFER[ÊE]NCIA(?:\s+N[º°]|\s*[-–—:]|\s*$)/i.test(raw)) {
      return {
        type: 'termo_referencia',
        title: cleanSectionTitle(raw),
        startLine: lineIdx + 1,
        annexToken: null,
        consumedNextLine: false
      };
    }

    if (/^ESTUDO\s+T[ÉE]CNICO\s+PRELIMINAR\b/i.test(raw)) {
      return {
        type: 'etp',
        title: cleanSectionTitle(raw),
        startLine: lineIdx + 1,
        annexToken: null,
        consumedNextLine: false
      };
    }

    if (/^MINUTA\s+(?:DE|DO)\s+(?:TERMO\s+DE\s+)?CONTRATO\b/i.test(raw)) {
      return {
        type: 'minuta_contrato',
        title: cleanSectionTitle(raw),
        startLine: lineIdx + 1,
        annexToken: null,
        consumedNextLine: false
      };
    }

    if (/^MINUTA\s+(?:DA|DE)\s+ATA\s+DE\s+REGISTRO\s+DE\s+PRE[ÇC]OS\b/i.test(raw)) {
      return {
        type: 'minuta_arp',
        title: cleanSectionTitle(raw),
        startLine: lineIdx + 1,
        annexToken: null,
        consumedNextLine: false
      };
    }

    if (/^(?:MODELOS?\s+DE\s+(?:DECLARA[ÇC][ÃAÕO]|PROPOSTA|ATESTADO|PROCURA[ÇC][ÃA]O)|DECLARA[ÇC][ÕO]ES\s+(?:UNIFICADAS|COMPLEMENTARES|OBRIGAT[ÓO]RIAS|DO\s+LICITANTE))/i.test(raw)) {
      return {
        type: 'declaracoes',
        title: cleanSectionTitle(raw),
        startLine: lineIdx + 1,
        annexToken: null,
        consumedNextLine: false
      };
    }

    return null;
  }

  /**
   * Classify an Annex / Apêndice heading into one of the canonical section types.
   * Priority order prevents ETP / Contrato / ARP / Declarações from ever leaking into TR extraction!
   */
  function classifyAnnexHeading(headingText, annexToken, trAnnexToken) {
    // 1. Estudo Técnico Preliminar (even if "Apêndice do Anexo I — Estudo Técnico Preliminar")
    if (/\b(estudo\s+t[ée]cnico\s+preliminar|\betp\b)\b/i.test(headingText)) {
      return 'etp';
    }

    // 2. Minuta da Ata de Registro de Preços
    if (/\b(ata\s+de\s+registro\s+de\s+pre[çc]os|\barp\b)\b/i.test(headingText)) {
      return 'minuta_arp';
    }

    // 3. Minuta de Contrato
    if (/\b(minuta\s+(?:de|do)\s+(?:termo\s+de\s+)?contrato|termo\s+de\s+contrato)\b/i.test(headingText)) {
      return 'minuta_contrato';
    }

    // 4. Declarações & Modelos (Proposta, ME/EPP, Vistoria, Sigilo, Procuração)
    if (/\b(declara[çc][ãaõo]|modelo\s+de\s+proposta|planilha\s+de\s+proposta|proposta\s+comercial|atestado\s+de\s+vistoria|termo\s+de\s+vistoria|procura[çc][ãa]o|termo\s+de\s+sigilo|termo\s+de\s+ci[êe]ncia)\b/i.test(headingText)) {
      return 'declaracoes';
    }

    // 5. Explicit Anexo do Termo de Referência (e.g. "ANEXO I-A — ANEXO DO TERMO DE REFERÊNCIA", "APÊNDICE DO TR — SLA/IMR", "ANEXO A — ESPECIFICAÇÕES TÉCNICAS")
    if (
      /\b(?:anexo|ap[êe]ndice|subanexo)\s+(?:do|ao)\s+(?:termo\s+de\s+refer[êe]ncia|tr)\b/i.test(headingText) ||
      /\b(?:anexo\s+[ivxlcdm0-9]+[-./][a-z0-9]+)\b/i.test(headingText) ||
      (trAnnexToken && annexToken && new RegExp(`^${escapeRegExp(trAnnexToken)}[-./][A-Z0-9]+$`, 'i').test(annexToken))
    ) {
      return 'anexo_tr';
    }

    // 6. Main Termo de Referência
    if (/\btermo\s+de\s+refer[êe]ncia\b/i.test(headingText)) {
      return 'termo_referencia';
    }

    // 7. Technical Specifications / Caderno Técnico / SLA / IMR / Memorial Descritivo / Quantitativos annexes (part of TR annexes)
    if (
      /\b(especifica[çc][õo]es\s+t[ée]cnicas|detalhamento\s+t[ée]cnico|caderno\s+de\s+(?:encargos|especifica[çc][õo]es)|memorial\s+descritivo|acordo\s+de\s+n[íi]vel\s+de\s+servi[çc]o|\bsla\b|instrumento\s+de\s+medi[çc][ãa]o\s+de\s+resultado|\bimr\b|planilha\s+de\s+quantitativos|rela[çc][ãa]o\s+de\s+itens)\b/i.test(
        headingText
      )
    ) {
      return 'anexo_tr';
    }

    // 8. Anything else (Matriz de Riscos, Orçamento Sintético, Termo de Recebimento, etc.)
    return 'outros_anexos';
  }

  /**
   * Remove false-positive Table of Contents / Annex Listing clusters where multiple ANEXO headings
   * appear back-to-back with fewer than 3 body lines between them.
   */
  function filterTocClusters(candidates, lines) {
    if (candidates.length <= 1) return candidates;
    const keep = [];

    for (let i = 0; i < candidates.length; i++) {
      const curr = candidates[i];
      const next = candidates[i + 1];

      // Always keep top-level edital_principal at the start of document
      if (curr.type === 'edital_principal' && curr.startLine <= 6) {
        keep.push(curr);
        continue;
      }

      if (next) {
        const nonEmptyBetween = countNonEmptyLines(lines, curr.startLine, next.startLine - 1);
        // If this candidate has <= 2 non-empty lines (i.e. just its own title line and maybe 1 line)
        // AND the next candidate is also an annex/section heading, this is a TOC entry!
        if (nonEmptyBetween <= 2 && curr.type !== 'edital_principal') {
          continue;
        }
      }
      keep.push(curr);
    }

    return keep;
  }

  function countNonEmptyLines(lines, startLine1, endLine1) {
    let count = 0;
    for (let ln = startLine1; ln <= endLine1; ln++) {
      if ((lines[ln - 1] || '').trim().length > 0) count++;
    }
    return count;
  }

  function findNextNonEmpty(lines, startIdx) {
    for (let j = startIdx; j < Math.min(lines.length, startIdx + 3); j++) {
      const t = (lines[j] || '').trim();
      if (t) return { idx: j, text: t };
    }
    return null;
  }

  function extractEditalMainTitle(preLines) {
    const first = preLines[0]?.trim() || '';
    if (first.length <= 100 && /\b(edital|preg[ãa]o|concorr[êe]ncia)\b/i.test(first)) {
      return first;
    }
    return 'Corpo Principal do Edital';
  }

  function cleanSectionTitle(t) {
    return String(t || '')
      .replace(/\s+/g, ' ')
      .replace(/\s*[-–—:]\s*$/, '')
      .trim()
      .slice(0, 120);
  }

  function buildSectionObject(type, title, startLine, endLine, lines) {
    const meta = SECTION_META[type] || SECTION_META.outros_anexos;
    const slice = lines.slice(startLine - 1, endLine);
    const nonEmpty = slice.map(l => l.trim()).filter(Boolean);
    const preview = nonEmpty.slice(1, 3).join(' • ').slice(0, 150) || nonEmpty[0] || '';
    return {
      id: nextId('sec'),
      type,
      typeLabel: meta.label,
      shortLabel: meta.shortLabel,
      badgeClass: meta.badgeClass,
      title: title || meta.label,
      startLine,
      endLine,
      lineCount: endLine - startLine + 1,
      charCount: slice.join('\n').length,
      included: meta.extractByDefault,
      preview,
      extractedItems: 0,
      extractedSpecs: 0
    };
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  // ==================== MAIN PARSE ENTRY POINT ====================

  /**
   * Parse raw Edital / Termo de Referência text into a structured project object.
   * Respects Edital section boundaries and extracts specs ONLY from included sections
   * (by default: Termo de Referência + Anexos do Termo de Referência).
   *
   * options.customSections: optional pre-existing sections array (with user-toggled `included` flags) for re-extraction!
   */
  function parse(rawText, options = {}) {
    const text = normalizeText(rawText || '');
    const lines = text.split('\n');

    // 1. Segment document into Edital sections (or reuse user-adjusted section toggles)
    const sections = Array.isArray(options.customSections) && options.customSections.length
      ? options.customSections.map(s => ({ ...s, extractedItems: 0, extractedSpecs: 0 }))
      : detectEditalSections(lines);

    // Map each 1-based line number to its owning section
    const lineToSection = new Array(lines.length + 1).fill(null);
    for (const sec of sections) {
      for (let ln = sec.startLine; ln <= Math.min(sec.endLine, lines.length); ln++) {
        lineToSection[ln] = sec;
      }
    }

    // Build included lines set (ONLY sections with included === true)
    const includedSections = sections.filter(s => s.included);
    const includedLineSet = new Set();
    for (const sec of includedSections) {
      for (let ln = sec.startLine; ln <= Math.min(sec.endLine, lines.length); ln++) {
        includedLineSet.add(ln);
      }
    }

    // Extract metadata combining Edital header + TR text (preferring TR objeto/prazo!)
    const trText = includedSections
      .map(s => lines.slice(s.startLine - 1, s.endLine).join('\n'))
      .join('\n\n');
    const metadata = extractMetadata(text, lines, trText, options.fileName);

    const itemsMap = new Map();
    const itemsOrder = [];
    const specs = [];
    const lineHighlights = {}; // 1-based lineNumber -> { type: 'item'|'spec'|'table'|'meta'|'ignored', refId, sectionId }

    // Mark excluded section lines as 'ignored' for Split View clarity
    for (let ln = 1; ln <= lines.length; ln++) {
      if (!includedLineSet.has(ln)) {
        lineHighlights[ln] = { type: 'ignored', sectionId: lineToSection[ln]?.id || null };
      }
    }

    function upsertItem(itemNum, partial) {
      const key = String(itemNum || '').replace(/^0+(?=\d)/, '') || String(itemsOrder.length + 1);
      const sec = partial.sourceLine ? lineToSection[partial.sourceLine] : null;
      if (!itemsMap.has(key)) {
        const item = {
          id: nextId('item'),
          lote: partial.lote || '1',
          item: key,
          catmat: partial.catmat || '',
          descricao: partial.descricao || `Item ${key}`,
          categoria: '',
          unidade: normalizeUnit(partial.unidade || 'UN'),
          quantidade: toNumber(partial.quantidade, 1),
          valorUnitario: toNumber(partial.valorUnitario, 0),
          valorTotal: toNumber(partial.valorTotal, 0),
          garantia: partial.garantia || '',
          prazo: partial.prazo || '',
          normas: [],
          resumoSpecs: '',
          status: 'Pendente',
          observacao: '',
          sourceLine: partial.sourceLine || null,
          sectionId: sec ? sec.id : null,
          sectionTitle: sec ? sec.shortLabel : 'Termo de Referência'
        };
        if (!item.valorTotal && item.valorUnitario && item.quantidade) {
          item.valorTotal = roundMoney(item.valorUnitario * item.quantidade);
        } else if (!item.valorUnitario && item.valorTotal && item.quantidade) {
          item.valorUnitario = roundMoney(item.valorTotal / item.quantidade);
        }
        itemsMap.set(key, item);
        itemsOrder.push(item);
        return item;
      }

      const existing = itemsMap.get(key);
      if (partial.lote && (!existing.lote || existing.lote === '1')) existing.lote = partial.lote;
      if (partial.catmat && !existing.catmat) existing.catmat = partial.catmat;
      if (partial.descricao && partial.descricao.length > existing.descricao.length && existing.descricao.startsWith('Item ')) {
        existing.descricao = partial.descricao;
      }
      if (partial.unidade && existing.unidade === 'UN') existing.unidade = normalizeUnit(partial.unidade);
      if (partial.quantidade && (!existing.quantidade || existing.quantidade === 1)) {
        existing.quantidade = toNumber(partial.quantidade, existing.quantidade);
      }
      if (partial.valorUnitario && !existing.valorUnitario) {
        existing.valorUnitario = toNumber(partial.valorUnitario, 0);
      }
      if (partial.valorTotal && !existing.valorTotal) {
        existing.valorTotal = toNumber(partial.valorTotal, 0);
      }
      if (!existing.valorTotal && existing.valorUnitario && existing.quantidade) {
        existing.valorTotal = roundMoney(existing.valorUnitario * existing.quantidade);
      }
      if (!existing.sourceLine && partial.sourceLine) existing.sourceLine = partial.sourceLine;
      return existing;
    }

    // PASS 1: Detect and parse pipe tables ONLY inside included sections (TR + Anexos do TR)
    const tableLineIndices = new Set();
    let i = 0;
    while (i < lines.length) {
      if (includedLineSet.has(i + 1) && isPipeTableLine(lines[i])) {
        const blockStart = i;
        const block = [];
        while (i < lines.length && includedLineSet.has(i + 1) && isPipeTableLine(lines[i])) {
          block.push({ lineIdx: i, cells: splitPipeCells(lines[i]) });
          i++;
        }
        if (block.length >= 2) {
          const parsedFromTable = parseTableBlock(block, upsertItem, specs, lineToSection);
          if (parsedFromTable) {
            for (let k = blockStart; k < i; k++) {
              tableLineIndices.add(k);
              lineHighlights[k + 1] = { type: 'table', sectionId: lineToSection[k + 1]?.id };
            }
          }
        }
      } else {
        i++;
      }
    }

    // PASS 2: Walk narrative sections, Lotes, Items, and Technical Specifications ONLY in included sections
    let currentLote = '1';
    let currentItem = null;
    let inGeneralConditions = false;
    let inMetadataHeader = true;
    let lastSectionId = null;

    for (let idx = 0; idx < lines.length; idx++) {
      const lineNum = idx + 1;
      if (!includedLineSet.has(lineNum)) {
        currentItem = null;
        inGeneralConditions = false;
        continue;
      }
      if (tableLineIndices.has(idx)) continue;

      const sec = lineToSection[lineNum];
      if (sec && sec.id !== lastSectionId) {
        lastSectionId = sec.id;
        // When entering an Anexo do TR (e.g. SLA/IMR or Technical Appendix), allow standalone specs under General or matching Item
        currentItem = null;
        inGeneralConditions = sec.type === 'anexo_tr';
        inMetadataHeader = sec.type === 'termo_referencia';
        lineHighlights[lineNum] = { type: 'meta', sectionId: sec.id };
        continue;
      }

      const rawLine = lines[idx];
      const line = rawLine.trim();
      if (!line) continue;

      // Detect major section headings inside TR / Anexo do TR
      if (/^(?:\d+\.?\s+)?(?:OBJETO|JUSTIFICATIVA|FUNDAMENTA[ÇC][ÃA]O|CLASSIFICA[ÇC][ÃA]O|ESTIMATIVA|PLANILHA|TABELA\s+DE)/i.test(line)) {
        inMetadataHeader = false;
        if (/^(?:\d+\.?\s+)?OBJETO\b/i.test(line)) {
          lineHighlights[lineNum] = { type: 'meta', sectionId: sec?.id };
        }
        continue;
      }

      if (/^(?:\d+\.?\s+)?(?:PRAZO|CONDI[ÇC][ÕO]ES\s+GERAIS|OBRIGA[ÇC][ÕO]ES|RECEBIMENTO|GARANTIA\s+GERAL|DISPOSI[ÇC][ÕO]ES\s+FINAIS|ENTREGA|N[ÍI]VEIS\s+DE\s+SERVI[ÇC]O|SLA|IMR|INSTALA[ÇC][ÃA]O|COMISSIONAMENTO)/i.test(line)) {
        inGeneralConditions = true;
        inMetadataHeader = false;
        currentItem = null;
        continue;
      }

      if (/^(?:\d+\.?\s+)?(?:ESPECIFICA[ÇC][ÕO]ES\s+T[ÉE]CNICAS|REQUISITOS\s+T[ÉE]CNICOS|DETALHAMENTO\s+DOS\s+ITENS|DETALHAMENTO\s+T[ÉE]CNICO)/i.test(line)) {
        // Keep extracting clauses under Anexo do TR or general TR requirements until an explicit ITEM header appears
        inGeneralConditions = !currentItem;
        inMetadataHeader = false;
        continue;
      }

      // Detect LOTE / GRUPO header
      const loteMatch = line.match(/^(?:LOTE|GRUPO)\s*(?:N[º°]?\s*)?(\d+)(?:\s*[-–—:]\s*(.*))?$/i);
      if (loteMatch) {
        currentLote = loteMatch[1];
        inGeneralConditions = false;
        inMetadataHeader = false;
        lineHighlights[lineNum] = { type: 'meta', sectionId: sec?.id };
        continue;
      }

      // Detect ITEM header
      const itemMatch = line.match(
        /^(?:ITEM|PRODUTO|EQUIPAMENTO|SERVI[ÇC]O)\s*(?:N[º°]?\s*)?(\d+(?:\.\d+)?)\s*(?:[-–—:]\s*|\s+)(.+)$/i
      );
      if (itemMatch && !/^(?:quantidade|unidade|valor|catmat|catser|lote)\s*:/i.test(itemMatch[2])) {
        inGeneralConditions = false;
        inMetadataHeader = false;
        const itemNum = itemMatch[1];
        let desc = itemMatch[2].trim();
        let catmat = '';

        const catMatch = desc.match(/\(?\s*(?:CATMAT|CATSER|C[ÓO]D(?:IGO)?|SIASG)\s*[:#-]?\s*([A-Z0-9.-]+)\s*\)?/i);
        if (catMatch) {
          catmat = catMatch[1];
          desc = desc.replace(catMatch[0], '').replace(/\(\s*\)/g, '').trim();
        }
        desc = desc.replace(/[-–—:]\s*$/, '').trim();

        currentItem = upsertItem(itemNum, {
          lote: currentLote,
          catmat,
          descricao: desc,
          sourceLine: lineNum
        });
        lineHighlights[lineNum] = { type: 'item', refId: currentItem.id, sectionId: sec?.id };
        continue;
      }

      // Inline item metadata line right under an ITEM header
      if (currentItem && isInlineItemMetaLine(line)) {
        enrichItemFromInlineMeta(currentItem, line);
        lineHighlights[lineNum] = { type: 'meta', refId: currentItem.id, sectionId: sec?.id };
        continue;
      }

      // Skip top-level header metadata lines
      if (inMetadataHeader && /^(?:TERMO DE REFER[ÊE]NCIA|[ÓO]RG[ÃA]O|ENTIDADE|PROCESSO|MODALIDADE|CRIT[ÉE]RIO|PREG[ÃA]O|UASG|DATA|ANEXO)/i.test(line)) {
        lineHighlights[lineNum] = { type: 'meta', sectionId: sec?.id };
        continue;
      }

      // Extract technical specification clause under currentItem
      if (currentItem && isSpecLine(line)) {
        const spec = buildSpecFromLine(line, currentItem, lineNum, sec);
        if (spec) {
          specs.push(spec);
          lineHighlights[lineNum] = { type: 'spec', refId: spec.id, sectionId: sec?.id };
        }
        continue;
      }

      // General conditions / Anexo do TR clauses
      if (inGeneralConditions && isSpecLine(line)) {
        const spec = buildSpecFromLine(line, null, lineNum, sec);
        if (spec) {
          specs.push(spec);
          lineHighlights[lineNum] = { type: 'spec', refId: spec.id, sectionId: sec?.id };
        }
        continue;
      }
    }

    // PASS 3: Fallback ONLY if included sections had content but no explicit tables/ITEM headers
    if (itemsOrder.length === 0 && includedSections.length > 0) {
      const firstInc = includedSections[0];
      const fallbackItem = upsertItem('1', {
        lote: '1',
        descricao: metadata.objeto && metadata.objeto !== '—' ? truncate(metadata.objeto, 110) : metadata.titulo || 'Especificação Geral do TR',
        unidade: 'UN',
        quantidade: 1,
        sourceLine: firstInc.startLine
      });

      for (let idx = 0; idx < lines.length; idx++) {
        const lineNum = idx + 1;
        if (!includedLineSet.has(lineNum)) continue;
        const line = lines[idx].trim();
        if (!line || line.length < 12) continue;
        if (/^(?:TERMO DE REFER[ÊE]NCIA|ANEXO|[ÓO]RG[ÃA]O|PROCESSO|MODALIDADE|CRIT[ÉE]RIO|1\.?\s*OBJETO)/i.test(line)) continue;
        if (isSpecLine(line) || line.includes(':') || extractMetrics(line).length > 0 || extractNorms(line).length > 0) {
          const spec = buildSpecFromLine(line, fallbackItem, lineNum, lineToSection[lineNum]);
          if (spec) {
            specs.push(spec);
            lineHighlights[lineNum] = { type: 'spec', refId: spec.id, sectionId: lineToSection[lineNum]?.id };
          }
        }
      }
    }

    // PASS 4: Count extracted items & specs per section and enrich items
    for (const item of itemsOrder) {
      if (item.sectionId) {
        const sec = sections.find(s => s.id === item.sectionId);
        if (sec) sec.extractedItems++;
      }

      const itemSpecs = specs.filter(s => s.itemId === item.id);
      const combinedText = [item.descricao, ...itemSpecs.map(s => `${s.parametro} ${s.especificacao}`)].join(' ');

      item.categoria = classifyCategory(item.descricao);
      if (item.categoria === 'Outros') {
        item.categoria = classifyCategory(combinedText);
      }

      const normsSet = new Set();
      extractNorms(item.descricao).forEach(n => normsSet.add(n));
      itemSpecs.forEach(s => s.normas.forEach(n => normsSet.add(n)));
      item.normas = Array.from(normsSet);

      if (!item.garantia) {
        const warrantySpec = itemSpecs.find(s => /garantia/i.test(s.parametro) || /\bgarantia\b/i.test(s.especificacao));
        if (warrantySpec) {
          item.garantia = extractWarrantySummary(warrantySpec.especificacao);
        }
      }

      if (!item.prazo) {
        const prazoSpec = itemSpecs.find(s => /prazo|entrega/i.test(s.parametro));
        if (prazoSpec) {
          item.prazo = extractDeadlineSummary(prazoSpec.especificacao);
        } else if (metadata.prazoGlobal) {
          item.prazo = metadata.prazoGlobal;
        }
      }

      if (itemSpecs.length > 0) {
        item.resumoSpecs = itemSpecs
          .slice(0, 4)
          .map(s => `${s.parametro}: ${truncate(s.especificacao, 68)}`)
          .join(' | ');
      } else {
        item.resumoSpecs = 'Sem especificações detalhadas vinculadas';
      }
    }

    for (const sp of specs) {
      if (sp.sectionId) {
        const sec = sections.find(s => s.id === sp.sectionId);
        if (sec) sec.extractedSpecs++;
      }
    }

    return {
      _trsheetVersion: 2,
      id: nextId('proj'),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      sourceName: options.fileName || metadata.titulo || 'Termo de Referência',
      sourceFormat: options.format || 'Texto',
      metadata,
      sections,
      items: itemsOrder,
      specs,
      rawText: text,
      lineHighlights
    };
  }

  function parseTableBlock(block, upsertItem, specs, lineToSection) {
    const rows = block.filter(r => !r.cells.every(c => /^:?-{2,}:?$/.test(c.trim()) || c.trim() === ''));
    if (rows.length < 2) return false;

    const headerCells = rows[0].cells.map(c => normalizeHeader(c));
    const colMap = detectTableColumns(headerCells);

    // Case A: Quantitative Items Table
    if (colMap.descricao !== -1 && (colMap.item !== -1 || colMap.quantidade !== -1 || colMap.valorUnitario !== -1)) {
      let autoNum = 1;
      for (let r = 1; r < rows.length; r++) {
        const cells = rows[r].cells;
        const rawDesc = colMap.descricao !== -1 ? (cells[colMap.descricao] || '').trim() : '';
        if (!rawDesc || /^total\b/i.test(rawDesc)) continue;

        const rawItem = colMap.item !== -1 ? (cells[colMap.item] || '').trim() : String(autoNum);
        if (/^total\b/i.test(rawItem)) continue;

        const itemNum = rawItem.replace(/^item\s*/i, '').trim() || String(autoNum);
        autoNum++;

        const lote = colMap.lote !== -1 ? (cells[colMap.lote] || '').replace(/^(?:lote|grupo)\s*/i, '').trim() || '1' : '1';
        const catmat = colMap.catmat !== -1 ? (cells[colMap.catmat] || '').trim() : '';
        const unidade = colMap.unidade !== -1 ? (cells[colMap.unidade] || '').trim() : 'UN';
        const quantidade = colMap.quantidade !== -1 ? parseBrNumber(cells[colMap.quantidade]) : 1;
        const valorUnitario = colMap.valorUnitario !== -1 ? parseBrCurrency(cells[colMap.valorUnitario]) : 0;
        const valorTotal = colMap.valorTotal !== -1 ? parseBrCurrency(cells[colMap.valorTotal]) : 0;

        upsertItem(itemNum, {
          lote,
          catmat,
          descricao: rawDesc,
          unidade,
          quantidade: quantidade || 1,
          valorUnitario,
          valorTotal,
          sourceLine: rows[r].lineIdx + 1
        });
      }
      return true;
    }

    // Case B: Specification / SLA Table (Parâmetro / Indicador | Especificação / Meta / Exigência)
    const paramIdx = headerCells.findIndex(h => /(parametro|atributo|requisito|caracteristica|campo|indicador|nivel|severidade|componente)/.test(h));
    const specIdx = headerCells.findIndex(
      (h, idx) => idx !== paramIdx && /(especificacao|descricao|exigencia|detalhamento|minimo|valor|meta|prazo|tempo)/.test(h)
    );
    if (paramIdx !== -1 && specIdx !== -1) {
      for (let r = 1; r < rows.length; r++) {
        const cells = rows[r].cells;
        const param = (cells[paramIdx] || '').trim();
        const extraCols = cells
          .filter((_, ci) => ci !== paramIdx)
          .map(c => c.trim())
          .filter(Boolean);
        const desc = extraCols.join(' — ');
        if (!param && !desc) continue;
        const ln = rows[r].lineIdx + 1;
        specs.push(createSpecObject(null, param || inferParameter(desc), desc || param, ln, lineToSection[ln]));
      }
      return true;
    }

    return false;
  }

  function detectTableColumns(headers) {
    const find = (re) => headers.findIndex(h => re.test(h));
    return {
      lote: find(/\b(lote|grupo)\b/),
      item: find(/\b(item|n[º°]?|ord|seq)\b/),
      catmat: find(/\b(catmat|catser|codigo|cod|siasg|br)\b/),
      descricao: find(/\b(descricao|objeto|produto|servico|especificacao|material|equipamento|denominacao)\b/),
      unidade: find(/\b(unidade|unid|und|un|medida|u\.m)\b/),
      quantidade: find(/\b(quantidade|qtd|qtde|quant|volumetria)\b/),
      valorUnitario: find(/(unit|vlr\s*un|preco\s*un|valor\s*un)/),
      valorTotal: find(/(valor\s*total|vlr\s*total|preco\s*total|\btotal\b)/)
    };
  }

  function extractMetadata(fullText, fullLines, trText, fileName) {
    const headerScope = fullLines.slice(0, 60).join('\n') + '\n' + (trText || '').slice(0, 1500);

    const editalMatch = fullLines.slice(0, 20).join('\n').match(/(?:EDITAL|PREG[ÃA]O\s+ELETR[ÔO]NICO|CONCORR[ÊE]NCIA)[^\n]*/i);
    const trMatch = headerScope.match(/TERMO\s+DE\s+REFER[ÊE]NCIA[^\n]*/i);
    const orgaoMatch = headerScope.match(/(?:[ÓO]RG[ÃA]O|ENTIDADE|CONTRATANTE|SECRETARIA|MINIST[ÉE]RIO|TRIBUNAL|PREFEITURA)\s*:\s*([^\n]+)/i);
    const procMatch = headerScope.match(/PROCESSO(?:\s+(?:SEI|ADMINISTRATIVO|LICITAT[ÓO]RIO))?\s*(?:N[º°]?)?\s*:\s*([^\n]+)/i);
    const modMatch = headerScope.match(/(?:MODALIDADE|CRIT[ÉE]RIO\s+DE\s+JULGAMENTO)\s*:\s*([^\n]+)/i);

    // Prefer Objeto from TR text (so Edital boilerplate doesn't win over TR)
    const objSearchScope = trText || fullText;
    let objeto = '';
    const objSection = objSearchScope.match(/(?:^|\n)\s*(?:1\.?\s*)?OBJETO\s*\n+([\s\S]{15,650}?)(?:\n\s*(?:2\.|JUSTIFICATIVA|PLANILHA|TABELA|ESPECIFICA|\|)|$)/i);
    if (objSection) {
      objeto = objSection[1]
        .replace(/^1\.1\.?\s*/m, '')
        .replace(/\n+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    // Prefer delivery deadline ONLY from TR + Anexos do TR (not Edital impugnação/recurso deadlines!)
    let prazoGlobal = '';
    const prazoScope = trText || fullText;
    const prazoMatch = prazoScope.match(
      /prazo[^.\n]{0,65}?(\d+\s*(?:\([^)]+\)\s*)?dias?\s*(?:corridos|[úu]teis)?|\d+\s*meses?)/i
    );
    if (prazoMatch) {
      prazoGlobal = prazoMatch[1].replace(/\s+/g, ' ').trim();
    }

    const titulo = editalMatch
      ? editalMatch[0].trim()
      : trMatch
        ? trMatch[0].trim()
        : fileName
          ? fileName.replace(/\.[^.]+$/, '')
          : 'Termo de Referência Importado';

    return {
      titulo,
      orgao: orgaoMatch ? orgaoMatch[1].trim() : 'Não identificado',
      processo: procMatch ? procMatch[1].trim() : '—',
      modalidade: modMatch ? modMatch[1].trim() : '—',
      objeto: objeto || '—',
      prazoGlobal: prazoGlobal || ''
    };
  }

  function isInlineItemMetaLine(line) {
    return /^(?:quantidade|qtd|unidade|unid|lote|grupo|valor\s+unit|catmat|catser)\s*:/i.test(line);
  }

  function enrichItemFromInlineMeta(item, line) {
    const qtyMatch = line.match(/(?:quantidade|qtd|qtde)\s*:\s*([\d.,]+)\s*([a-zA-Z²³]+)?/i);
    if (qtyMatch) {
      item.quantidade = parseBrNumber(qtyMatch[1]) || item.quantidade;
      if (qtyMatch[2] && !/^(?:lote|valor|unidade)$/i.test(qtyMatch[2])) {
        item.unidade = normalizeUnit(qtyMatch[2]);
      }
    }
    const unitMatch = line.match(/(?:unidade|unid)\s*:\s*([a-zA-Z²³./]+)/i);
    if (unitMatch) {
      item.unidade = normalizeUnit(unitMatch[1]);
    }
    const loteMatch = line.match(/(?:lote|grupo)\s*:\s*([A-Za-z0-9]+)/i);
    if (loteMatch) {
      item.lote = loteMatch[1];
    }
    const catMatch = line.match(/(?:catmat|catser|c[óo]digo)\s*:\s*([A-Za-z0-9.-]+)/i);
    if (catMatch) {
      item.catmat = catMatch[1];
    }
    const valMatch = line.match(/valor\s+unit[áa]rio(?:\s+estimado)?\s*:\s*(R\$\s*[\d.,]+|[\d.,]+)/i);
    if (valMatch) {
      const v = parseBrCurrency(valMatch[1]);
      if (v > 0) {
        item.valorUnitario = v;
        item.valorTotal = roundMoney(v * item.quantidade);
      }
    }
  }

  function isSpecLine(line) {
    if (line.length < 8) return false;
    if (/^(?:\d+(?:\.\d+)+\.?|[a-z]\)|[-•▪▸*])\s+\S/i.test(line)) return true;
    if (/^[A-ZÁÉÍÓÚÂÊÔÃÕÇ][^:]{2,48}:\s+\S/.test(line)) return true;
    return false;
  }

  function buildSpecFromLine(line, itemObj, lineNum, sec) {
    const cleaned = line
      .replace(/^(?:\d+(?:\.\d+)+\.?|[a-z]\)|[-•▪▸*])\s+/i, '')
      .trim();
    if (cleaned.length < 6) return null;

    let parametro = '';
    let especificacao = cleaned;

    const kv = cleaned.match(/^([^:]{2,52}):\s+(.+)$/);
    if (kv && !/^https?$/i.test(kv[1]) && !/^\d+$/.test(kv[1])) {
      parametro = kv[1].trim();
      especificacao = kv[2].trim();
    } else {
      parametro = inferParameter(cleaned);
    }

    return createSpecObject(itemObj, parametro, especificacao, lineNum, sec);
  }

  function createSpecObject(itemObj, parametro, especificacao, lineNum, sec) {
    const isAnexoTr = sec && sec.type === 'anexo_tr';
    return {
      id: nextId('spec'),
      itemId: itemObj ? itemObj.id : null,
      itemRef: itemObj ? `Item ${itemObj.item}` : isAnexoTr ? 'Anexo do TR' : 'Geral (TR)',
      itemDescricao: itemObj ? itemObj.descricao : sec ? sec.title : 'Condições Gerais do TR',
      lote: itemObj ? itemObj.lote : 'Geral',
      sectionId: sec ? sec.id : null,
      sectionTitle: sec ? sec.shortLabel : 'Termo de Referência',
      parametro: parametro || 'Especificação Técnica',
      especificacao: especificacao.trim(),
      criticidade: detectCriticality(especificacao),
      metrica: extractMetrics(especificacao).join(' ; '),
      normas: extractNorms(especificacao),
      conformidade: 'Pendente',
      observacao: '',
      sourceLine: lineNum || null
    };
  }

  function inferParameter(text) {
    for (const rule of PARAM_KEYWORDS) {
      if (rule.re.test(text)) return rule.label;
    }
    return 'Requisito Técnico';
  }

  function detectCriticality(text) {
    if (/\b(vedad[oa]|proibid[oa]|n[ãa]o\s+ser[áa]\s+aceit[oa]|inadmiss[íi]vel|exclu[íi]d[oa])\b/i.test(text)) {
      return 'Restrição';
    }
    if (/\b(desej[áa]vel|preferencialmente|opcional|facultativ[oa])\b/i.test(text)) {
      return 'Desejável';
    }
    if (/\b(m[íi]nim[oa]|no\s+m[íi]nimo|pelo\s+menos|ao\s+menos|m[áa]xim[oa]|superior\s+a|inferior\s+a|menor\s+que|maior\s+que|at[ée]\s+\d)\b/i.test(text)) {
      return 'Mínimo';
    }
    if (/\b(obrigat[óo]ri[oa]|dever[áa]|dever[ãa]o|deve|exigid[oa]|rigorosamente|integralmente|imprescind[íi]vel)\b/i.test(text)) {
      return 'Obrigatório';
    }
    return 'Obrigatório';
  }

  function extractNorms(text) {
    const found = new Set();
    for (const re of NORM_PATTERNS) {
      const matches = text.match(re);
      if (matches) {
        matches.forEach(m => {
          const clean = m.replace(/\s+/g, ' ').trim();
          if (clean) found.add(clean);
        });
      }
    }
    const arr = Array.from(found);
    return arr.filter(n => !arr.some(other => other !== n && other.length > n.length && other.toLowerCase().includes(n.toLowerCase())));
  }

  function extractMetrics(text) {
    const matches = text.match(METRIC_REGEX);
    if (!matches) return [];
    const seen = new Set();
    const out = [];
    for (const m of matches) {
      const clean = m.replace(/\s+/g, ' ').trim();
      const key = clean.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(clean);
      }
    }
    return out.slice(0, 6);
  }

  function extractWarrantySummary(text) {
    const m = text.match(/(\d+\s*(?:meses?|anos?)(?:\s+(?:on-?site|balc[ãa]o|integral|estrutural))?)/i);
    if (m) return m[1].trim();
    return truncate(text, 40);
  }

  function extractDeadlineSummary(text) {
    const m = text.match(/(\d+\s*(?:dias?\s*(?:corridos|[úu]teis)?|meses?|horas?))/i);
    if (m) return m[1].trim();
    return truncate(text, 36);
  }

  function classifyCategory(text) {
    for (const r of CATEGORY_RULES) {
      if (r.re.test(text)) return r.cat;
    }
    return 'Outros';
  }

  function normalizeUnit(u) {
    const raw = (u || 'UN').trim().toUpperCase().replace(/\.$/, '');
    const map = {
      UNIDADE: 'UN',
      UNIDADES: 'UN',
      UND: 'UN',
      UNID: 'UN',
      PECA: 'UN',
      PEÇA: 'UN',
      CONJUNTO: 'CJ',
      CONJ: 'CJ',
      CAIXA: 'CX',
      PACOTE: 'PCT',
      MESES: 'MES',
      MÊS: 'MES',
      HORA: 'HR',
      HORAS: 'HR',
      SERVICO: 'SERV',
      SERVIÇO: 'SERV',
      LICENCA: 'LIC',
      LICENÇA: 'LIC',
      METRO: 'M',
      METROS: 'M'
    };
    return map[raw] || raw || 'UN';
  }

  function parseBrNumber(str) {
    if (typeof str === 'number') return str;
    const cleaned = String(str || '').replace(/[^\d.,-]/g, '').trim();
    if (!cleaned) return 0;
    if (cleaned.includes(',') && cleaned.includes('.')) {
      return parseFloat(cleaned.replace(/\./g, '').replace(',', '.')) || 0;
    }
    if (cleaned.includes(',')) {
      return parseFloat(cleaned.replace(',', '.')) || 0;
    }
    if (/^\d{1,3}(\.\d{3})+$/.test(cleaned)) {
      return parseFloat(cleaned.replace(/\./g, '')) || 0;
    }
    return parseFloat(cleaned) || 0;
  }

  function parseBrCurrency(str) {
    return parseBrNumber(String(str || '').replace(/R\$/gi, ''));
  }

  function toNumber(v, fallback = 0) {
    const n = typeof v === 'number' ? v : parseBrNumber(v);
    return Number.isFinite(n) && n >= 0 ? n : fallback;
  }

  function roundMoney(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  function normalizeText(str) {
    return str
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .replace(/\u00A0/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .trim();
  }

  function normalizeHeader(str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function isPipeTableLine(line) {
    const t = line.trim();
    return t.startsWith('|') && t.endsWith('|') && (t.match(/\|/g) || []).length >= 3;
  }

  function splitPipeCells(line) {
    const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
    return trimmed.split('|').map(c => c.trim());
  }

  function truncate(str, max) {
    if (!str || str.length <= max) return str || '';
    return str.slice(0, max - 1).trim() + '…';
  }

  /**
   * Optional AI-assisted extraction — strictly feeds ONLY the included TR & Anexos do TR sections!
   */
  async function parseWithAI(rawText, options = {}) {
    const { provider, apiKey, model } = options.aiConfig || {};
    if (!apiKey) throw new Error('Chave de API não informada.');

    const base = parse(rawText, options);
    const lines = base.rawText.split('\n');
    const includedSections = base.sections.filter(s => s.included);
    const scopedText = includedSections
      .map(s => `=== [${s.shortLabel}] ${s.title} ===\n` + lines.slice(s.startLine - 1, s.endLine).join('\n'))
      .join('\n\n');

    if (!scopedText.trim()) {
      throw new Error('Nenhuma seção de Termo de Referência ou Anexo do TR foi selecionada para extração.');
    }

    const prompt = `Você é um especialista brasileiro em licitações (Lei 14.133/2021) e engenharia de requisitos.
O texto abaixo contém EXCLUSIVAMENTE o Termo de Referência e os Anexos do Termo de Referência já filtrados do edital.
Retorne APENAS um JSON válido (sem markdown) no formato:
{
  "metadata": { "titulo": "", "orgao": "", "processo": "", "modalidade": "", "objeto": "", "prazoGlobal": "" },
  "items": [
    { "lote": "1", "item": "1", "catmat": "", "descricao": "", "categoria": "", "unidade": "UN", "quantidade": 1, "valorUnitario": 0, "garantia": "", "prazo": "" }
  ],
  "specs": [
    { "item": "1", "lote": "1", "sectionTitle": "Termo de Referência", "parametro": "", "especificacao": "", "criticidade": "Obrigatório|Mínimo|Restrição|Desejável", "metrica": "", "normas": [] }
  ]
}
Use item "Geral" para requisitos gerais do TR ou de seus anexos. Extraia TODOS os itens e TODAS as especificações técnicas detalhadas.

SEÇÕES DO TERMO DE REFERÊNCIA E ANEXOS DO TR:
${scopedText.slice(0, 48000)}`;

    let jsonText = '';

    if (provider === 'openai') {
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: model || 'gpt-4o-mini',
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.1
        })
      });
      if (!resp.ok) throw new Error(`Erro OpenAI (${resp.status}): ${await resp.text()}`);
      const data = await resp.json();
      jsonText = data.choices?.[0]?.message?.content || '';
    } else {
      const m = model || 'gemini-2.5-flash';
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.1 }
          })
        }
      );
      if (!resp.ok) throw new Error(`Erro Gemini (${resp.status}): ${await resp.text()}`);
      const data = await resp.json();
      jsonText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    }

    const cleaned = jsonText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
    const parsed = JSON.parse(cleaned);
    const idByItemNum = new Map();

    const items = (parsed.items || []).map((it, idx) => {
      const id = nextId('item');
      const num = String(it.item || idx + 1);
      const qty = toNumber(it.quantidade, 1);
      const vu = toNumber(it.valorUnitario, 0);
      const itemObj = {
        id,
        lote: String(it.lote || '1'),
        item: num,
        catmat: String(it.catmat || ''),
        descricao: String(it.descricao || `Item ${num}`),
        categoria: String(it.categoria || classifyCategory(it.descricao || '')),
        unidade: normalizeUnit(it.unidade || 'UN'),
        quantidade: qty,
        valorUnitario: vu,
        valorTotal: roundMoney(qty * vu),
        garantia: String(it.garantia || ''),
        prazo: String(it.prazo || parsed.metadata?.prazoGlobal || ''),
        normas: [],
        resumoSpecs: '',
        status: 'Pendente',
        observacao: '',
        sourceLine: null,
        sectionId: includedSections[0]?.id || null,
        sectionTitle: includedSections[0]?.shortLabel || 'Termo de Referência'
      };
      idByItemNum.set(num, itemObj);
      return itemObj;
    });

    const specs = (parsed.specs || []).map(sp => {
      const refNum = String(sp.item || 'Geral');
      const linked = idByItemNum.get(refNum) || null;
      const normas = Array.isArray(sp.normas) && sp.normas.length ? sp.normas : extractNorms(sp.especificacao || '');
      return {
        id: nextId('spec'),
        itemId: linked ? linked.id : null,
        itemRef: linked ? `Item ${linked.item}` : 'Geral (TR)',
        itemDescricao: linked ? linked.descricao : 'Condições Gerais do TR',
        lote: String(sp.lote || (linked ? linked.lote : 'Geral')),
        sectionId: includedSections[0]?.id || null,
        sectionTitle: String(sp.sectionTitle || 'Termo de Referência'),
        parametro: String(sp.parametro || inferParameter(sp.especificacao || '')),
        especificacao: String(sp.especificacao || ''),
        criticidade: ['Obrigatório', 'Mínimo', 'Restrição', 'Desejável'].includes(sp.criticidade)
          ? sp.criticidade
          : detectCriticality(sp.especificacao || ''),
        metrica: String(sp.metrica || extractMetrics(sp.especificacao || '').join(' ; ')),
        normas,
        conformidade: 'Pendente',
        observacao: '',
        sourceLine: null
      };
    });

    for (const item of items) {
      const itemSpecs = specs.filter(s => s.itemId === item.id);
      const nSet = new Set();
      itemSpecs.forEach(s => s.normas.forEach(n => nSet.add(n)));
      item.normas = Array.from(nSet);
      item.resumoSpecs = itemSpecs.slice(0, 4).map(s => `${s.parametro}: ${truncate(s.especificacao, 65)}`).join(' | ');
    }

    return {
      ...base,
      metadata: { ...base.metadata, ...(parsed.metadata || {}) },
      items: items.length ? items : base.items,
      specs: specs.length ? specs : base.specs
    };
  }

  /**
   * Parse a single manually entered line into a technical specification object.
   * Every non-empty line becomes 1 specification (no minimum length filtering).
   */
  function parseManualSpecLine(rawLine, options = {}) {
    const trimmed = String(rawLine ?? '').replace(/\u00A0/g, ' ').trim();
    if (!trimmed) return null;

    const stripBullets = options.stripBullets !== false;
    let cleaned = trimmed;
    if (stripBullets) {
      const stripped = trimmed
        .replace(/^(?:\d+(?:\.\d+)*[.)]\s+|\d+(?:\.\d+)+\s+|[a-z]\)\s+|[-•▪▸*◦–—]\s+)/i, '')
        .trim();
      if (stripped) cleaned = stripped;
    }

    let parametro = '';
    let especificacao = cleaned;

    // Support pasting 2 columns from Excel/Sheets ("Parâmetro\tEspecificação")
    if (cleaned.includes('\t')) {
      const parts = cleaned
        .split('\t')
        .map(p => p.trim())
        .filter(Boolean);
      if (parts.length >= 2 && parts[0].length <= 60) {
        parametro = parts[0];
        especificacao = parts.slice(1).join(' — ');
      }
    }

    // Support "Parâmetro: Especificação" syntax
    if (!parametro) {
      const kv = cleaned.match(/^([^:]{2,52}):\s+(.+)$/);
      if (kv && !/^https?$/i.test(kv[1].trim()) && !/^\d+$/.test(kv[1].trim())) {
        parametro = kv[1].trim();
        especificacao = kv[2].trim();
      } else {
        parametro = inferParameter(cleaned);
      }
    }

    const spec = createSpecObject(
      options.itemObj || null,
      parametro,
      especificacao,
      options.lineNum || null,
      options.section || null
    );

    if (!options.section && options.sectionTitle) {
      spec.sectionTitle = options.sectionTitle;
    }
    if (
      options.defaultCriticality &&
      ['Obrigatório', 'Mínimo', 'Restrição', 'Desejável'].includes(options.defaultCriticality)
    ) {
      spec.criticidade = options.defaultCriticality;
    }

    return spec;
  }

  /**
   * Parse a multi-line text strictly 1 non-empty line = 1 technical specification.
   */
  function parseManualSpecs(rawText, options = {}) {
    const text = String(rawText ?? '')
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n');
    const lines = text.split('\n');
    const specs = [];

    for (let i = 0; i < lines.length; i++) {
      const spec = parseManualSpecLine(lines[i], {
        ...options,
        lineNum: options.keepSourceLines ? i + 1 : null
      });
      if (spec) specs.push(spec);
    }

    return specs;
  }

  /**
   * Create a full TRSheet project from a manual line-by-line list of specifications.
   */
  function createManualProject(rawText, options = {}) {
    const text = normalizeText(rawText || '');
    const lines = text ? text.split('\n') : [];
    const title = (options.title || '').trim() || 'Lista Manual de Especificações';
    const itemName = (options.itemName || '').trim();

    const section = buildSectionObject(
      'termo_referencia',
      'Lista Manual de Especificações',
      1,
      Math.max(lines.length, 1),
      lines.length ? lines : ['']
    );
    section.shortLabel = 'Lista Manual';

    const items = [];
    let targetItem = null;
    if (itemName) {
      targetItem = {
        id: nextId('item'),
        lote: '1',
        item: '1',
        catmat: '',
        descricao: itemName,
        categoria: classifyCategory(itemName),
        unidade: 'UN',
        quantidade: 1,
        valorUnitario: 0,
        valorTotal: 0,
        garantia: '',
        prazo: '',
        normas: [],
        resumoSpecs: '',
        status: 'Pendente',
        observacao: '',
        sourceLine: null,
        sectionId: section.id,
        sectionTitle: section.shortLabel
      };
      items.push(targetItem);
    }

    const specs = parseManualSpecs(text, {
      itemObj: targetItem,
      section,
      defaultCriticality: options.defaultCriticality || '',
      stripBullets: options.stripBullets !== false,
      keepSourceLines: true
    });

    const lineHighlights = {};
    specs.forEach(sp => {
      if (sp.sourceLine) {
        lineHighlights[sp.sourceLine] = {
          type: 'spec',
          refId: sp.id,
          sectionId: section.id
        };
      }
    });

    if (targetItem) {
      const combinedText = [targetItem.descricao, ...specs.map(s => `${s.parametro} ${s.especificacao}`)].join(' ');
      if (targetItem.categoria === 'Outros') {
        targetItem.categoria = classifyCategory(combinedText);
      }
      const normsSet = new Set();
      extractNorms(targetItem.descricao).forEach(n => normsSet.add(n));
      specs.forEach(s => (s.normas || []).forEach(n => normsSet.add(n)));
      targetItem.normas = Array.from(normsSet);

      const warrantySpec = specs.find(s => /garantia/i.test(s.parametro) || /\bgarantia\b/i.test(s.especificacao));
      if (warrantySpec) targetItem.garantia = extractWarrantySummary(warrantySpec.especificacao);

      const prazoSpec = specs.find(s => /prazo|entrega/i.test(s.parametro));
      if (prazoSpec) targetItem.prazo = extractDeadlineSummary(prazoSpec.especificacao);

      targetItem.resumoSpecs = specs.length
        ? specs.slice(0, 4).map(s => `${s.parametro}: ${truncate(s.especificacao, 68)}`).join(' | ')
        : 'Sem especificações detalhadas vinculadas';
      section.extractedItems = 1;
    }

    section.extractedSpecs = specs.length;

    return {
      _trsheetVersion: 2,
      id: nextId('proj'),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      sourceName: title,
      sourceFormat: 'Lista Manual',
      metadata: {
        titulo: title,
        orgao: '',
        processo: '',
        modalidade: 'Entrada Manual',
        objeto: itemName || title,
        prazoGlobal: targetItem?.prazo || ''
      },
      sections: [section],
      items,
      specs,
      rawText: text,
      lineHighlights
    };
  }

  return {
    SECTION_META,
    detectEditalSections,
    parse,
    parseWithAI,
    parseManualSpecLine,
    parseManualSpecs,
    createManualProject,
    inferParameter,
    extractNorms,
    extractMetrics,
    detectCriticality,
    classifyCategory,
    nextId
  };
})();
