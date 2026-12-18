(function (root) {
  'use strict';

  const KNOWN = new Map([
    ['PSE90EG', { kind: 'Гвозди кольцевые', source: 'Этикетка упаковки AirT', status: 'identified_by_label' }],
    ['B06BAAP', { kind: 'Обивочная скоба', source: 'Анкета владельца, Q19', status: 'requires_verification' }],
    ['C06BAAP', { kind: 'Обивочная скоба', source: 'Анкета владельца, Q19', status: 'requires_verification' }],
    ['M17BAB', { kind: 'Каркасная скоба', source: 'Анкета владельца, Q19', status: 'requires_verification' }],
    ['N21BAB', { kind: 'Каркасная скоба', source: 'Анкета владельца, Q19', status: 'requires_verification' }]
  ]);
  const CONFUSABLE = /[АВСЕНКМОРТХУІ]/i;
  const normalize = value => String(value ?? '').normalize('NFKC').trim().toUpperCase().replace(/[‐-‒–—−]/g, '-').replace(/\s+/g, '');
  const isPositiveInt = value => /^\d+$/.test(String(value ?? '').trim()) && Number(value) > 0 && Number.isSafeInteger(Number(value));
  const isNumericToken = value => /^[-+]?\d+(?:[.,]\d+)?$/.test(String(value ?? '').trim());

  function cleanCsvCell(value) {
    const text=String(value ?? '').trim();
    return text.length>=2 && text.startsWith('"') && text.endsWith('"')
      ? text.slice(1,-1).replace(/""/g,'"').trim()
      : text;
  }
  function splitParts(text, delimiter) {
    const source=String(text ?? '');
    const separator=delimiter instanceof RegExp ? delimiter.source : String(delimiter);
    const rows=[];let cell='';let quoted=false;
    for(let i=0;i<source.length;i++){
      const ch=source[i];
      if(ch==='"'){
        if(quoted && source[i+1]==='"'){cell+='"';i++;}
        else quoted=!quoted;
      }else if(!quoted && (separator==='\\t' ? ch==='\t' : ch===separator)){
        rows.push(cell.trim());cell='';
      }else cell+=ch;
    }
    rows.push(cell.trim());
    return rows.map(cleanCsvCell);
  }
  function isHeaderLine(line) {
    const value=String(line||'').replace(/^\uFEFF/,'').toLowerCase();
    const hasCode=/(^|[\t;,|])\s*(артикул|sku|код(?:\s+товара)?|номенклатура)\s*($|[\t;,|])/i.test(value);
    const hasQuantity=/(^|[\t;,|])\s*(количество|кол-?во|qty|quantity|шт(?:\.)?)\s*($|[\t;,|])/i.test(value);
    return hasCode && hasQuantity;
  }

  function parseLine(raw, lineNumber = 1) {
    const source = String(raw ?? '');
    const line = source.replace(/^\uFEFF/,'').trim();
    if (!line) return null;

    let code = '';
    let quantity = '';
    let quantityInvalid = false;
    let quantityRaw = '';
    let comment = '';

    const assign = parts => {
      code = String(parts[0] ?? '').trim();
      const idx = parts.findIndex((part, index) => index > 0 && isNumericToken(part));
      if (idx > 0) {
        quantityRaw = String(parts[idx]).trim();
        quantityInvalid = !isPositiveInt(quantityRaw);
        quantity = quantityInvalid ? '' : String(Number(quantityRaw));
        comment = parts.filter((_, i) => i > 0 && i !== idx && parts[i] !== '').join(' | ');
      } else {
        comment = parts.slice(1).filter(Boolean).join(' | ');
      }
    };

    if (source.includes('\t')) {
      assign(splitParts(source, /\t/));
    } else if (/[;|]/.test(line)) {
      const delimiter=line.includes(';')?';':'|';
      assign(splitParts(line, delimiter));
    } else {
      const decimalSpaced = line.match(/^(\S+)\s+([-+]?\d+[.,]\d+)(?:\s+(.+))?$/i);
      const commaParts=splitParts(line, ',');
      const isCommaCsv=commaParts.length>=2 && /^\s*"?[^,"]+"?\s*,/.test(line);
      if(decimalSpaced){
        code=decimalSpaced[1].trim();quantityRaw=decimalSpaced[2].trim();quantityInvalid=!isPositiveInt(quantityRaw);quantity=quantityInvalid?'':String(Number(quantityRaw));comment=String(decimalSpaced[3]??'').trim();
      }else if(isCommaCsv){
        assign(commaParts);
      }else{
        const spaced = line.match(/^(\S+)\s+(?:[xх×]\s*)?([-+]?\d+(?:[.,]\d+)?)(?:\s+(.+))?$/i);
        if (spaced) {
          code = spaced[1].trim();
          quantityRaw = spaced[2].trim();
          quantityInvalid = !isPositiveInt(quantityRaw);
          quantity = quantityInvalid ? '' : String(Number(quantityRaw));
          comment = String(spaced[3] ?? '').trim();
        } else {
          code = line;
        }
      }
    }

    if (!code) {
      code = line;
      comment = [comment, 'Артикул не удалось надёжно выделить из исходной строки.'].filter(Boolean).join(' ');
    }
    return { lineNumber, raw: source, code, quantity, quantityRaw, quantityInvalid, comment };
  }

  function classify(parsed, products = []) {
    const code = normalize(parsed.code);
    const product = (products || []).find(item => item && item.published === true && normalize(item.sku) === code) || null;
    const known = KNOWN.get(code) || null;
    const confusable = !product && !known && CONFUSABLE.test(String(parsed.code || ''));
    let status = 'unknown';
    let label = 'Не найдено в каталоге';
    if (confusable) {
      status = 'confusable';
      label = 'Проверьте латинские и кириллические символы';
    } else if (product && product.identity?.status === 'requires_verification') {
      status = 'in_catalog_review';
      label = 'Артикул есть в перечне · характеристики проверить';
    } else if (product) {
      status = 'matched';
      label = 'Совпадение по артикулу';
    } else if (known) {
      status = 'known_review';
      label = 'Код известен · требуется сверка карточки';
    }
    if (parsed.quantityInvalid) {
      status = 'quantity_invalid';
      label = 'Количество должно быть целым положительным числом';
    }
    if (!parsed.quantity && !parsed.quantityInvalid) label += ' · количество не указано';
    return { ...parsed, status, label, productId: product?.id || null, known: known || null, duplicate: false, duplicateOccurrence: false };
  }

  function parseLines(source, products = []) {
    const lines = String(source ?? '').replace(/^\uFEFF/,'').split(/\r?\n/);
    const firstNonEmpty=lines.findIndex(line=>line.trim());
    const skipHeader=firstNonEmpty>=0 && isHeaderLine(lines[firstNonEmpty]);
    const rows = lines.map((line, index) => ({line,index})).filter(item => item.index!==firstNonEmpty || !skipHeader)
      .map(item => parseLine(item.line, item.index + 1)).filter(Boolean).map(row => classify(row, products));
    const seen = new Set();
    const counts = new Map();
    rows.forEach(row => {
      const key = normalize(row.code);
      if (key) counts.set(key, (counts.get(key) || 0) + 1);
    });
    rows.forEach(row => {
      const key = normalize(row.code);
      row.duplicate = Boolean(key && counts.get(key) > 1);
      row.duplicateOccurrence = Boolean(key && seen.has(key));
      if (key) seen.add(key);
    });
    return rows;
  }

  root.AirTParser = { KNOWN, normalize, isPositiveInt, parseLine, classify, parseLines, isHeaderLine };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.AirTParser;
})(typeof globalThis !== 'undefined' ? globalThis : window);
