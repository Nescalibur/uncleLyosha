(function (root) {
  'use strict';

  const normaliseCode = value => String(value || '').trim().toUpperCase().replace(/\s+/g, '');
  const hasCyrillicConfusable = value => /[АВСЕНКМОРТХУІ]/i.test(String(value || ''));

  function parseLine(line) {
    const raw = String(line);
    const trimmed = raw.trim();
    if (!trimmed) return { raw, code: '', quantity: null, comment: '', quantityInvalid: false };

    // Do not mistake a decimal comma for a CSV column delimiter.
    let decimal = trimmed.match(/^(.+?)[,\s]+(\d+,\d+)\s*$/);
    if (decimal) return { raw, code: decimal[1].trim(), quantity: null, comment: '', quantityInvalid: true };

    // Tab, semicolon and pipe are unambiguous column delimiters.
    let parts = trimmed.split(/[\t;|]+/).map(value => value.trim());
    if (parts.length >= 2) {
      const quantityToken = parts[1] || '';
      const quantity = /^\d+$/.test(quantityToken) ? Number(quantityToken) : null;
      const invalid = quantityToken !== '' && (quantity === null || quantity <= 0);
      return { raw, code: parts[0], quantity: invalid ? null : quantity, comment: parts.slice(2).filter(Boolean).join(' / '), quantityInvalid: invalid };
    }

    // Comma-separated one-line input (e.g. copied from a simple CSV row).
    parts = trimmed.split(',').map(value => value.trim());
    if (parts.length >= 2) {
      const quantityToken = parts[1] || '';
      const quantity = /^\d+$/.test(quantityToken) ? Number(quantityToken) : null;
      const invalid = quantityToken !== '' && (quantity === null || quantity <= 0);
      return { raw, code: parts[0], quantity: invalid ? null : quantity, comment: parts.slice(2).filter(Boolean).join(' / '), quantityInvalid: invalid };
    }

    let match = trimmed.match(/^(.+?)\s*(?:[xх×*]\s*)(\d+)\s*(.*)$/i);
    if (match) {
      const quantity = Number(match[2]);
      return { raw, code: match[1].trim(), quantity: quantity > 0 ? quantity : null, comment: match[3] || '', quantityInvalid: quantity <= 0 };
    }
    match = trimmed.match(/^(.+?)\s+(\d+)\s*(.*)$/);
    if (match) {
      const quantity = Number(match[2]);
      return { raw, code: match[1].trim(), quantity: quantity > 0 ? quantity : null, comment: match[3] || '', quantityInvalid: quantity <= 0 };
    }
    match = trimmed.match(/^(\d+)\s*(?:[xх×*]\s*)(.+)$/i);
    if (match) {
      const quantity = Number(match[1]);
      return { raw, code: match[2].trim(), quantity: quantity > 0 ? quantity : null, comment: '', quantityInvalid: quantity <= 0 };
    }
    return { raw, code: trimmed, quantity: null, comment: '', quantityInvalid: false };
  }

  function classifyRow(parsed, index, seen, identifiers, products) {
    const code = normaliseCode(parsed.code);
    const lookup = new Map((identifiers || []).map(item => [normaliseCode(item.code), item]));
    const known = lookup.get(code);
    const matchedProduct = (products || []).find(item => item && item.published === true && normaliseCode(item.sku) === code);
    const duplicate = Boolean(code && seen.has(code));
    if (code) seen.add(code);

    let status = 'unknown';
    let label = 'Не найдено · проверить';
    if (hasCyrillicConfusable(parsed.code)) {
      status = 'confusable';
      label = 'Проверьте латиницу';
    } else if (matchedProduct) {
      status = 'exact_match';
      label = 'Точное совпадение в каталоге';
    } else if (known) {
      status = 'known_unverified';
      label = 'Код из анкеты · сверить';
    }
    if (parsed.quantityInvalid) {
      status = 'quantity_invalid';
      label = 'Количество требует проверки';
    }
    if (!parsed.quantity && !parsed.quantityInvalid) label += ' · количество не указано';
    if (!code) {
      status = 'empty_code';
      label = 'Артикул не распознан';
    }
    return {
      id: `row-${index}`,
      raw: parsed.raw,
      code: parsed.code,
      quantity: parsed.quantity ?? '',
      comment: parsed.comment || '',
      status,
      label,
      duplicate,
      productId: matchedProduct?.id || null,
      known: known || null
    };
  }

  function parseLines(lines, identifiers, products) {
    const seen = new Set();
    return lines.map((line, index) => classifyRow(parseLine(line), index + 1, seen, identifiers, products));
  }

  const api = { parseLine, classifyRow, parseLines, normaliseCode };
  root.DLParser = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
