const test = require('node:test');
const assert = require('node:assert/strict');
const parser = require('../assets/js/parser.js');
const products = require('../data/products.json');

test('parses SKU and integer quantity separated by spaces',()=>{
 const row=parser.parseLine('PSE90EG 20');assert.equal(row.code,'PSE90EG');assert.equal(row.quantity,'20');assert.equal(row.quantityInvalid,false);
});
test('parses tab-separated Excel row and preserves raw text',()=>{
 const raw='B06BAAP\t500\tдля каркаса';const row=parser.parseLine(raw);assert.equal(row.code,'B06BAAP');assert.equal(row.quantity,'500');assert.equal(row.comment,'для каркаса');assert.equal(row.raw,raw);
});
test('parses semicolon and pipe separators',()=>{
 assert.equal(parser.parseLine('M17BAB;300').quantity,'300');assert.equal(parser.parseLine('N21BAB|120').quantity,'120');
});
test('parses x quantity notation',()=>{assert.equal(parser.parseLine('PSE90EG x 15').quantity,'15');});
test('rejects decimal quantity',()=>{const row=parser.parseLine('PSE90EG 2,5');assert.equal(row.quantityInvalid,true);assert.equal(row.quantity,'');});
test('rejects zero and negative quantities',()=>{assert.equal(parser.parseLine('PSE90EG 0').quantityInvalid,true);assert.equal(parser.parseLine('PSE90EG -2').quantityInvalid,true);});
test('does not parse SKU suffix as quantity without separator',()=>{assert.equal(parser.parseLine('PSE90EG').quantity,'');});
test('preserves empty/comment source lines in separate rawSource workflow',()=>{const source='PSE90EG 2\n\nB06BAAP 3';const rows=parser.parseLines(source,products);assert.equal(rows.length,2);assert.equal(rows[1].raw,'B06BAAP 3');});
test('identifies PSE90EG as a catalogue match',()=>{const row=parser.classify(parser.parseLine('PSE90EG 2'),products);assert.equal(row.status,'matched');assert.equal(row.productId,'airt-pse90eg');});
test('known staple code remains a catalogue review, not confirmed identity',()=>{const row=parser.classify(parser.parseLine('B06BAAP 50'),products);assert.equal(row.status,'in_catalog_review');assert.match(row.label,/характеристики проверить/);});
test('detects Cyrillic lookalike without silently converting it',()=>{const row=parser.classify(parser.parseLine('РSE90EG 4'),products);assert.equal(row.status,'confusable');assert.equal(row.code,'РSE90EG');});
test('unknown code remains in the output',()=>{const row=parser.classify(parser.parseLine('ZZ-UNKNOWN 6'),products);assert.equal(row.status,'unknown');assert.equal(row.code,'ZZ-UNKNOWN');});
test('keeps duplicates as separate rows and flags second occurrence',()=>{const rows=parser.parseLines('PSE90EG 2\nPSE90EG 4',products);assert.equal(rows.length,2);assert.equal(rows[0].duplicate,true);assert.equal(rows[1].duplicateOccurrence,true);});
test('keeps lines with missing quantity',()=>{const row=parser.parseLines('B06BAAP',products)[0];assert.equal(row.quantity,'');assert.match(row.label,/количество не указано/);});
test('preserves comments following quantity',()=>{const row=parser.parseLine('PSE90EG 3 срочно');assert.equal(row.comment,'срочно');});

test('skips a standard CSV header but keeps original line numbering',()=>{
 const rows=parser.parseLines('Артикул;Количество;Комментарий\nPSE90EG;20;срочно',products);
 assert.equal(rows.length,1);assert.equal(rows[0].lineNumber,2);assert.equal(rows[0].code,'PSE90EG');assert.equal(rows[0].quantity,'20');
});
test('preserves quoted semicolons and commas in comments',()=>{
 const semi=parser.parseLine('B06BAAP;500;\"проверить размер; серия 80\"');
 const comma=parser.parseLine('PSE90EG,20,\"для цеха, срочно\"');
 assert.equal(semi.comment,'проверить размер; серия 80');assert.equal(comma.comment,'для цеха, срочно');
});
test('rejects comma-decimal quantity in a space-separated row',()=>{
 const row=parser.parseLine('PSE90EG 2,5');assert.equal(row.code,'PSE90EG');assert.equal(row.quantityInvalid,true);assert.equal(row.quantity,'');
});
