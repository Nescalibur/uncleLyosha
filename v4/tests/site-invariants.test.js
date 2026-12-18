const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const products=JSON.parse(fs.readFileSync(path.join(root,'data/products.json'),'utf8'));

test('client-facing files use AirT name and omit the former joke name',()=>{
 const files=['index.html','policy.html','assets/css/site.css','assets/js/site.js'];
 for(const file of files){const text=fs.readFileSync(path.join(root,file),'utf8');assert.equal(/Дядя\s+Лёша/i.test(text),false,`${file} contains a removed name`);}
});
test('all catalogue image paths exist',()=>{
 for(const product of products)for(const image of product.images||[])assert.ok(fs.existsSync(path.join(root,image)),`${product.sku}: missing ${image}`);
});
test('public SKU seed set contains PSE90EG and four questionnaire staple codes',()=>{
 const skus=products.map(p=>p.sku);for(const sku of ['PSE90EG','B06BAAP','C06BAAP','M17BAB','N21BAB'])assert.ok(skus.includes(sku));
});
test('only label-backed PSE90EG has dimensions and pack values filled',()=>{
 const p=products.find(x=>x.sku==='PSE90EG');assert.ok(p);assert.equal(p.price,null);assert.equal(p.priceVisible,false);
 const attrs=Object.fromEntries(p.attributes.map(a=>[a.key,a.value]));assert.equal(attrs.length,'90');assert.equal(attrs.diameter,'3,05');assert.equal(attrs.package,'2 000');
 for(const sku of ['B06BAAP','C06BAAP','M17BAB','N21BAB']){const item=products.find(x=>x.sku===sku);assert.equal(item.identity.status,'requires_verification');assert.equal(item.price,null);}
});
test('main page has unique IDs and every local asset reference exists',()=>{
 const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);
 const refs=[...html.matchAll(/(?:src|href)="([^"#][^"]*)"/g)].map(m=>m[1]).filter(x=>!/^https?:|^mailto:|^tel:|^data:/.test(x));
 for(const ref of refs)assert.ok(fs.existsSync(path.join(root,ref)),`Missing local reference ${ref}`);
});

test('product brand badge is data-driven, not hardcoded to AirT',()=>{
 assert.match(fs.readFileSync(path.join(root,'assets/js/site.js'),'utf8'),/const brandTag = product\.brand \?/);
});
test('comparison separates upholstery and framing staples',()=>{
 const groups=Object.fromEntries(products.map(p=>[p.sku,p.comparisonGroup]));
 assert.equal(groups.B06BAAP,'upholstery-staples');assert.equal(groups.C06BAAP,'upholstery-staples');
 assert.equal(groups.M17BAB,'framing-staples');assert.equal(groups.N21BAB,'framing-staples');
});

const catalogCore=require('../assets/js/catalog-core.js');
test('comparison allows two positions from the same staple group',()=>{
 const first=products.find(p=>p.sku==='B06BAAP');const second=products.find(p=>p.sku==='C06BAAP');
 const result=catalogCore.toggleSelection([],first,products);const next=catalogCore.toggleSelection(result.ids,second,products);
 assert.equal(result.ok,true);assert.equal(next.ok,true);assert.deepEqual(next.ids,[first.id,second.id]);
});
test('comparison rejects a different group before opening the table',()=>{
 const staple=products.find(p=>p.sku==='B06BAAP');const nail=products.find(p=>p.sku==='PSE90EG');
 const first=catalogCore.toggleSelection([],staple,products);const result=catalogCore.toggleSelection(first.ids,nail,products);
 assert.equal(result.ok,false);assert.match(result.reason,/одной группы/);assert.deepEqual(result.ids,[staple.id]);
});
test('comparison is limited to four products',()=>{
 const fake=[1,2,3,4,5].map(n=>({id:`item-${n}`,comparisonGroup:'same'}));
 let ids=[];for(const item of fake.slice(0,4)){const result=catalogCore.toggleSelection(ids,item,fake);assert.equal(result.ok,true);ids=result.ids;}
 const fifth=catalogCore.toggleSelection(ids,fake[4],fake);assert.equal(fifth.ok,false);assert.match(fifth.reason,/не больше 4/);
});
test('comparison returns missing values explicitly with their source',()=>{
 const first=products.find(p=>p.sku==='B06BAAP');const second=products.find(p=>p.sku==='C06BAAP');
 const result=catalogCore.comparisonRows([first,second]);assert.equal(result.ok,true);
 const crown=result.rows.find(row=>row.label==='Ширина спинки');assert.equal(crown.values[0].value,'Не указано');assert.equal(crown.values[0].source,'Данные не предоставлены');
 const type=result.rows.find(row=>row.label==='Тип скобы');assert.equal(type.values[0].value,'Обивочная');assert.equal(type.values[0].source,'Анкета владельца, Q19');
});
test('list dialog does not call showModal twice when already open',()=>{
 const script=fs.readFileSync(path.join(root,'assets/js/site.js'),'utf8');assert.match(script,/const listDialog=\$\('#list-dialog'\);if\(!listDialog\.open\)listDialog\.showModal\(\);/);
});
