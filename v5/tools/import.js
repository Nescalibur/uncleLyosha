(() => {
 'use strict';
 const $=s=>document.querySelector(s);
 let result=null;
 const status=(text,kind='')=>{const el=$('#status');el.textContent=text;el.className=`import-status ${kind}`;};
 const read=file=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||''));reader.onerror=()=>reject(new Error('Не удалось прочитать файл.'));reader.readAsText(file,'UTF-8');});
 $('#analyse').addEventListener('click',async()=>{
  const jsonFile=$('#json-file').files[0],csvFile=$('#csv-file').files[0];if(!csvFile)return status('Выберите CSV-файл с обновлениями.','error');
  try{
   const current=jsonFile?JSON.parse(await read(jsonFile)):[];const csv=await read(csvFile);result=AirTImportCore.mergeCsv(csv,current);
   $('#preview').hidden=false;$('#preview').innerHTML=`<table class="preview-table"><thead><tr><th>Строка</th><th>Артикул</th><th>Действие</th><th>Результат</th></tr></thead><tbody>${result.preview.map(p=>`<tr><td>${p.line}</td><td>${escapeHtml(p.sku)}</td><td>${p.action}</td><td class="${p.error?'error':''}">${escapeHtml(p.error|| (p.changed?'Данные обновлены':'Без изменений'))}</td></tr>`).join('')}</tbody></table>`;
   if(result.errors.length){$('#download-json').disabled=true;status(`Обнаружены ошибки (${result.errors.length}). Исправьте CSV и проверьте снова:\n${result.errors.join('\n')}`,'error');}
   else{$('#download-json').disabled=false;status(`Проверка пройдена. Позиций в каталоге: ${result.stats.total}; добавлено: ${result.stats.added}; обновлено: ${result.stats.updated}. Пустые ячейки не затирают текущие значения.`,'ok');}
  }catch(error){result=null;$('#download-json').disabled=true;status(error.message||'Ошибка обработки файлов.','error');}
 });
 $('#download-json').addEventListener('click',()=>{if(!result||!result.products)return;const blob=new Blob(['\ufeff',JSON.stringify(result.products,null,2)],{type:'application/json;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='products.json';a.click();URL.revokeObjectURL(url);});
 $('#download-template').addEventListener('click',()=>{const text='sku;title;category;brand;model;stapleType;comparisonGroup;shortDescription;description;price;priceVisible;currency;availability;package;orderMultiple;images;published;demo;updatedAt;attributesJson;compatibilityJson;documentsJson;identityStatus;identitySource\n';const blob=new Blob(['\ufeff',text],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='airt-catalog-template.csv';a.click();URL.revokeObjectURL(url);});
 $('#json-file').addEventListener('change',()=>status('Текущий каталог выбран. Теперь выберите CSV и нажмите «Проверить изменения».'));
 $('#csv-file').addEventListener('change',()=>status('CSV выбран. Нажмите «Проверить изменения» для предварительного просмотра.'));
 function escapeHtml(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
})();
