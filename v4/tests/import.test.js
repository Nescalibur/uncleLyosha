const test=require('node:test');
const assert=require('node:assert/strict');
const core=require('../tools/import-core.js');
const existing=require('../data/products.json');

test('parses UTF-8 semicolon CSV',()=>{const r=core.parseCsv('sku;title\nABC;Тест');assert.deepEqual(r.headers,['sku','title']);assert.equal(r.rows[0][1],'Тест');});
test('accepts comma decimals in price',()=>{assert.deepEqual(core.parsePrice('1 250,50'),{value:1250.5});});
test('blocks invalid and negative prices',()=>{assert.ok(core.parsePrice('-2').error);assert.ok(core.parsePrice('abc').error);});
test('supports explicit price clearing',()=>{assert.deepEqual(core.parsePrice('__CLEAR__'),{clear:true});});
test('preserves an existing product when updating its price',()=>{const source=JSON.stringify(existing);const r=core.mergeCsv('sku;price\nPSE90EG;1550',existing);assert.equal(r.errors.length,0);const p=r.products.find(x=>x.sku==='PSE90EG');assert.equal(p.price,1550);assert.equal(p.images[0],existing.find(x=>x.sku==='PSE90EG').images[0]);assert.deepEqual(p.attributes,existing.find(x=>x.sku==='PSE90EG').attributes);assert.equal(JSON.stringify(existing),source);});
test('empty price does not erase existing price',()=>{const current=[{id:'a',slug:'a',sku:'A',title:'A',category:'nails',brand:'AirT',price:100,priceVisible:true,availability:'unknown',images:[],attributes:[],published:true,updatedAt:'2026-01-01'}];const r=core.mergeCsv('sku;price\nA;',current);assert.equal(r.products[0].price,100);});
test('new items are not published by default',()=>{const r=core.mergeCsv('sku;title;category\nNEW-1;Новая позиция;nails',[]);assert.equal(r.products[0].published,false);});
test('does not delete products missing from the new CSV',()=>{const r=core.mergeCsv('sku;price\nPSE90EG;1000',existing);assert.equal(r.products.length,existing.length);});
test('blocks duplicate SKUs in input',()=>{const r=core.mergeCsv('sku;price\nPSE90EG;1000\nPSE90EG;1100',existing);assert.ok(r.errors.length);assert.equal(r.products,null);});
test('blocks unknown categories',()=>{const r=core.mergeCsv('sku;title;category\nNEW;Новое;fake',[]);assert.ok(r.errors.length);});
test('blocks price visibility without numeric price',()=>{const r=core.mergeCsv('sku;title;category;priceVisible\nNEW;Новое;nails;да',[]);assert.ok(r.errors.length);});
test('empty CSV is rejected',()=>{assert.throws(()=>core.parseCsv(''));});

test('accepts all catalogue categories from the questionnaire',()=>{
 const categories=['staples','nails','pins','tools','spares','hoses','air','compressors','packaging','handtools','other'];
 for(const category of categories){const r=core.mergeCsv(`sku;title;category\nNEW-${category};Новая позиция;${category}`,[]);assert.equal(r.errors.length,0,category);}
});
test('updates model, staple type and comparison group',()=>{
 const current=[{id:'a',slug:'a',sku:'A',title:'A',category:'staples',brand:'AirT',availability:'unknown',images:[],attributes:[],compatibility:[],published:true,updatedAt:'2026-01-01'}];
 const r=core.mergeCsv('sku;model;stapleType;comparisonGroup\nA;Tool-X;Обивочная;upholstery-staples',current);assert.equal(r.products[0].model,'Tool-X');assert.equal(r.products[0].stapleType,'Обивочная');assert.equal(r.products[0].comparisonGroup,'upholstery-staples');
});
test('imports verified attributes from JSON cell',()=>{
 const current=existing.find(p=>p.sku==='PSE90EG');
 const attrs=[{name:'Длина',key:'length',value:'90',unit:'мм',verification:'label',source:'Этикетка'}];
 const csv='sku;attributesJson\nPSE90EG;"'+JSON.stringify(attrs).replace(/"/g,'""')+'"';
 const r=core.mergeCsv(csv,[current]);assert.equal(r.errors.length,0);assert.equal(r.products[0].attributes[0].key,'length');
});
test('blocks confirmed compatibility without evidence trail',()=>{
 const current=existing.find(p=>p.sku==='PSE90EG');
 const compatibility=[{toolBrand:'AirT',toolModel:'X1',status:'confirmed'}];
 const csv='sku;compatibilityJson\nPSE90EG;"'+JSON.stringify(compatibility).replace(/"/g,'""')+'"';
 const r=core.mergeCsv(csv,[current]);assert.ok(r.errors.length);assert.equal(r.products,null);
});
test('allows confirmed compatibility only with source, reference, date and responsible person',()=>{
 const current=existing.find(p=>p.sku==='PSE90EG');
 const compatibility=[{toolBrand:'AirT',toolModel:'X1',status:'confirmed',evidenceType:'sample_test',evidenceReference:'Протокол испытания 01',verifiedAt:'2026-12-18',verifiedBy:'Технический специалист'}];
 const csv='sku;compatibilityJson\nPSE90EG;"'+JSON.stringify(compatibility).replace(/"/g,'""')+'"';
 const r=core.mergeCsv(csv,[current]);assert.equal(r.errors.length,0);assert.equal(r.products[0].compatibility[0].status,'confirmed');
});

test('new imported products do not receive AirT brand by default',()=>{
 const r=core.mergeCsv('sku;title;category\nTOOL-1;Пневмостеплер;tools',[]);assert.equal(r.products[0].brand,null);
});
test('automatically dates a changed price',()=>{
 const item={id:'a',slug:'a',sku:'A',title:'A',category:'nails',brand:'AirT',price:100,priceVisible:true,availability:'unknown',images:[],attributes:[],published:true,updatedAt:'2026-01-01'};
 const r=core.mergeCsv('sku;price\nA;150',[item]);assert.ok(r.products[0].priceUpdatedAt);assert.notEqual(r.products[0].updatedAt,'2026-01-01');
});
