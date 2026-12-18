(function(root){
 'use strict';
 const CATEGORIES=new Set(['staples','nails','pins','tools','spares','hoses','air','compressors','packaging','handtools','other']);
 const CLEAR='__CLEAR__';
 const normaliseSku=value=>String(value??'').trim().normalize('NFKC').toUpperCase().replace(/\s+/g,'');
 function parseCsv(text){
  const source=String(text??'').replace(/^\uFEFF/,'');
  const first=(source.split(/\r?\n/,1)[0]||'');
  const delimiters=[';','\t',','];
  const delimiter=delimiters.sort((a,b)=>first.split(b).length-first.split(a).length)[0];
  const rows=[];let row=[],cell='',quoted=false;
  for(let i=0;i<source.length;i++){
   const ch=source[i];
   if(ch==='"'){
    if(quoted&&source[i+1]==='"'){cell+='"';i++;}else quoted=!quoted;
   }else if(ch===delimiter&&!quoted){row.push(cell);cell='';}
   else if((ch==='\n'||ch==='\r')&&!quoted){if(ch==='\r'&&source[i+1]==='\n')i++;row.push(cell);if(row.some(v=>String(v).trim()))rows.push(row);row=[];cell='';}
   else cell+=ch;
  }
  row.push(cell);if(row.some(v=>String(v).trim()))rows.push(row);
  if(!rows.length)throw new Error('Файл CSV пуст.');
  const headers=rows.shift().map(x=>String(x).trim());
  if(headers.some(x=>!x))throw new Error('В заголовках есть пустое имя столбца.');
  if(new Set(headers).size!==headers.length)throw new Error('В заголовках есть повторяющиеся имена.');
  return {headers,rows,delimiter};
 }
 const get=(row,headers,name)=>{const i=headers.indexOf(name);return i<0?'':String(row[i]??'').trim();};
 function parsePrice(raw){
  const value=String(raw??'').trim();if(!value)return {empty:true};if(value===CLEAR)return {clear:true};
  const normal=value.replace(/[\s\u00a0]/g,'').replace(',','.');
  if(!/^\d+(?:\.\d{1,2})?$/.test(normal))return {error:`Некорректная цена «${value}»`};
  const number=Number(normal);if(!Number.isFinite(number)||number<0)return {error:`Некорректная цена «${value}»`};return {value:number};
 }
 function parseBool(raw,field){
  const value=String(raw??'').trim().toLowerCase();if(!value)return {empty:true};
  if(['true','1','да','yes','y'].includes(value))return {value:true};
  if(['false','0','нет','no','n'].includes(value))return {value:false};
  return {error:`В поле ${field} укажите да/нет или true/false.`};
 }
 function slugify(value){return String(value??'').toLowerCase().replace(/[^a-z0-9а-яё]+/gi,'-').replace(/^-|-$/g,'')||'air-t-product';}
 function buildProduct(row,headers,old,line){
  const sku=get(row,headers,'sku');if(!sku)throw new Error(`Строка ${line}: не заполнен артикул sku.`);
  const category=get(row,headers,'category');if(category&&!CATEGORIES.has(category))throw new Error(`Строка ${line}: неизвестная категория ${category}.`);
  const title=get(row,headers,'title');if(!old&&!title)throw new Error(`Строка ${line}: для новой позиции требуется название.`);
  if(!old&&!category)throw new Error(`Строка ${line}: для новой позиции требуется категория.`);
  const product=old?JSON.parse(JSON.stringify(old)):{
   id:slugify(sku),slug:slugify(title||sku),sku,title,category,brand:null,model:null,stapleType:null,shortDescription:'',description:'',images:[],price:null,priceVisible:false,currency:'RUB',availability:'unknown',package:null,orderMultiple:null,comparisonGroup:category,attributes:[],compatibility:[],identity:{status:'requires_verification',source:'Требует подтверждения'},published:false,demo:false,updatedAt:new Date().toISOString().slice(0,10)
  };
  const textFields=['title','category','shortDescription','description','brand','model','stapleType','availability','updatedAt','priceUpdatedAt','package','currency','comparisonGroup'];
  for(const key of textFields){const value=get(row,headers,key);if(!value)continue;if(key==='availability'&&!['in_stock','on_order','out_of_stock','unknown'].includes(value))throw new Error(`Строка ${line}: неверный статус наличия.`);if(['updatedAt','priceUpdatedAt'].includes(key)&&value!==CLEAR&&!/^\d{4}-\d{2}-\d{2}$/.test(value))throw new Error(`Строка ${line}: дата ${key} должна быть в формате ГГГГ-ММ-ДД.`);if(key==='priceUpdatedAt'&&value===CLEAR){product.priceUpdatedAt=null;continue;}product[key]=value;}
  const priceRaw=get(row,headers,'price');if(priceRaw){const p=parsePrice(priceRaw);if(p.error)throw new Error(`Строка ${line}: ${p.error}`);const oldPrice=product.price;product.price=p.clear?null:p.value;if(p.clear)product.priceVisible=false;if(product.price!==oldPrice&&!get(row,headers,'priceUpdatedAt'))product.priceUpdatedAt=new Date().toISOString().slice(0,10);if(product.price!==oldPrice&&!get(row,headers,'updatedAt'))product.updatedAt=new Date().toISOString().slice(0,10);}
  const visibleRaw=get(row,headers,'priceVisible');if(visibleRaw){const b=parseBool(visibleRaw,'priceVisible');if(b.error)throw new Error(`Строка ${line}: ${b.error}`);product.priceVisible=b.value;}
  const publishedRaw=get(row,headers,'published');if(publishedRaw){const b=parseBool(publishedRaw,'published');if(b.error)throw new Error(`Строка ${line}: ${b.error}`);product.published=b.value;}
  const imagesRaw=get(row,headers,'images');if(imagesRaw)product.images=imagesRaw===CLEAR?[]:imagesRaw.split('|').map(v=>v.trim()).filter(Boolean);
  const jsonFields=[['attributesJson','attributes'],['compatibilityJson','compatibility'],['documentsJson','documents']];
  for(const [column,target] of jsonFields){const raw=get(row,headers,column);if(!raw)continue;if(raw===CLEAR){product[target]=[];continue;}let value;try{value=JSON.parse(raw);}catch{throw new Error(`Строка ${line}: поле ${column} должно содержать корректный JSON.`);}if(!Array.isArray(value))throw new Error(`Строка ${line}: поле ${column} должно быть JSON-массивом.`);if(target==='attributes'){const allowed=new Set(['document','label','sample_test','owner_confirmation','specialist_confirmation','requires_verification','missing']);for(const item of value){if(!item||!item.name||!item.key||!allowed.has(item.verification))throw new Error(`Строка ${line}: в attributesJson у каждого параметра должны быть name, key и допустимый verification.`);}}if(target==='compatibility'){const allowed=new Set(['confirmed','conditional','requires_verification','incompatible']);for(const item of value){if(!item||!allowed.has(item.status))throw new Error(`Строка ${line}: неверный статус в compatibilityJson.`);if(item.status==='confirmed'&&!(item.evidenceType&&item.evidenceReference&&item.verifiedAt&&item.verifiedBy))throw new Error(`Строка ${line}: подтверждённая совместимость требует вида источника, ссылки, даты и ответственного.`);}}product[target]=value;}
  const identityStatus=get(row,headers,'identityStatus');if(identityStatus){if(!['identified_by_label','confirmed','requires_verification'].includes(identityStatus))throw new Error(`Строка ${line}: неверный identityStatus.`);product.identity=product.identity||{};product.identity.status=identityStatus;}
  const identitySource=get(row,headers,'identitySource');if(identitySource){product.identity=product.identity||{};product.identity.source=identitySource;}
  const demoRaw=get(row,headers,'demo');if(demoRaw){const b=parseBool(demoRaw,'demo');if(b.error)throw new Error(`Строка ${line}: ${b.error}`);product.demo=b.value;}
  const multiple=get(row,headers,'orderMultiple');if(multiple){if(multiple===CLEAR)product.orderMultiple=null;else if(/^\d+$/.test(multiple)&&Number(multiple)>0)product.orderMultiple=Number(multiple);else throw new Error(`Строка ${line}: кратность должна быть положительным целым числом.`);}
  if(product.priceVisible===true&&!Number.isFinite(product.price))throw new Error(`Строка ${line}: нельзя показывать цену, пока числовая цена не заполнена.`);
  if(!product.title||!product.category)throw new Error(`Строка ${line}: не заполнено название или категория.`);
  product.sku=sku;product.updatedAt=product.updatedAt||new Date().toISOString().slice(0,10);
  return product;
 }
 function mergeCsv(csvText,existing){
  if(!Array.isArray(existing))throw new Error('Текущий каталог должен быть массивом JSON.');
  const parsed=parseCsv(csvText);if(!parsed.headers.includes('sku'))throw new Error('В CSV отсутствует обязательный столбец sku.');
  const current=new Map();existing.forEach((p,i)=>{const k=normaliseSku(p.sku);if(k){if(current.has(k))throw new Error(`В каталоге уже повторяется артикул ${p.sku}. Исправьте дубли до импорта.`);current.set(k,i);}});
  const seen=new Set(),result=existing.map(p=>JSON.parse(JSON.stringify(p))),preview=[],errors=[];
  parsed.rows.forEach((row,i)=>{
   const line=i+2,sku=get(row,parsed.headers,'sku'),key=normaliseSku(sku);
   if(!key){errors.push(`Строка ${line}: пустой артикул.`);preview.push({line,sku,action:'Ошибка',error:'Пустой артикул'});return;}
   if(seen.has(key)){errors.push(`Строка ${line}: повтор артикула ${sku} в одном файле.`);preview.push({line,sku,action:'Ошибка',error:'Повтор артикула'});return;}
   seen.add(key);const oldIndex=current.get(key);const old=oldIndex===undefined?null:result[oldIndex];
   try{const product=buildProduct(row,parsed.headers,old,line);const changed=!old||JSON.stringify(product)!==JSON.stringify(old);if(old)result[oldIndex]=product;else result.push(product);preview.push({line,sku,action:old?'Обновление':'Добавление',changed});}
   catch(error){errors.push(error.message);preview.push({line,sku,action:'Ошибка',error:error.message});}
  });
  if(errors.length)return {products:null,preview,errors,stats:null};
  return {products:result,preview,errors:[],stats:{existing:existing.length,added:preview.filter(x=>x.action==='Добавление').length,updated:preview.filter(x=>x.action==='Обновление'&&x.changed).length,total:result.length}};
 }
 root.AirTImportCore={parseCsv,parsePrice,parseBool,normaliseSku,buildProduct,mergeCsv,CLEAR};
 if(typeof module!=='undefined'&&module.exports)module.exports=root.AirTImportCore;
})(typeof globalThis!=='undefined'?globalThis:window);
