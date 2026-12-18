(() => {
  'use strict';

  const STORAGE = { favorites: 'airt.v4.favorites', compare: 'airt.v4.compare' };
  const categoryNames = {
    all: 'Все товары', staples: 'Скобы', nails: 'Гвозди', pins: 'Штифты и шпильки', tools: 'Пневмоинструмент',
    spares: 'Запчасти и ремкомплекты', hoses: 'Шланги, трубки и фитинги', air: 'Подготовка воздуха', compressors: 'Компрессоры', packaging: 'Инструмент для упаковки', handtools: 'Ручной и электроинструмент', other: 'Другие расходники'
  };
  const state = { products: [], category: 'all', query: '', sort: 'relevance', rows: [], rawSource: '', favorites: readStorage(STORAGE.favorites), compare: readStorage(STORAGE.compare), activeDialogProduct: null, siteSettings: {}, pendingSend: null, heroIndex: 0, heroTimer: null };
  const HERO_SLIDES = [
    { image: 'assets/images/products/pse90eg-ring-nails.jpg', background: 'assets/images/hero/hero-ring-nails.jpg', alt: 'Оцинкованные кольцевые гвозди AirT PSE90EG', title: 'Кольцевые гвозди AirT', description: 'PSE90EG · 90 × 3,05 мм · упаковка 2 000 шт.' },
    { image: 'assets/images/products/b06baap.jpg', background: 'assets/images/categories/staples.jpg', alt: 'Обивочные скобы AirT B06BAAP', title: 'Обивочные скобы', description: 'B06BAAP · параметры и совместимость уточняются' },
    { image: 'assets/images/products/c06baap.jpg', background: 'assets/images/categories/staples.jpg', alt: 'Обивочные скобы AirT C06BAAP', title: 'Обивочные скобы', description: 'C06BAAP · точные размеры проверяются по маркировке' },
    { image: 'assets/images/products/m17bab.jpg', background: 'assets/images/categories/staples.jpg', alt: 'Каркасные скобы AirT M17BAB', title: 'Каркасные скобы', description: 'M17BAB · параметры уточняются по товарной этикетке' },
    { image: 'assets/images/products/n21bab.jpg', background: 'assets/images/categories/staples.jpg', alt: 'Каркасные скобы AirT N21BAB', title: 'Каркасные скобы', description: 'N21BAB · параметры уточняются по товарной этикетке' }
  ];
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const normalize = value => AirTParser.normalize(value);
  const byId = id => state.products.find(product => product.id === id);
  const bySku = code => state.products.find(product => product.published === true && normalize(product.sku) === normalize(code));

  function readStorage(key) {
    try { const data = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(data) ? data.filter(v => typeof v === 'string') : []; }
    catch { return []; }
  }
  function saveStorage(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* local storage may be disabled */ } }
  function toast(message) {
    const node = $('#toast'); node.textContent = message; node.classList.add('show');
    clearTimeout(toast.timer); toast.timer = setTimeout(() => node.classList.remove('show'), 2600);
  }
  function attrValue(product, key) {
    const attr = (product.attributes || []).find(item => item.key === key);
    return attr && attr.value !== null && attr.value !== '' ? `${attr.value}${attr.unit ? ` ${attr.unit}` : ''}` : '';
  }
  function priceText(product) {
    if (product.priceVisible === true && Number.isFinite(product.price)) {
      try { return new Intl.NumberFormat('ru-RU',{style:'currency',currency:product.currency||'RUB',maximumFractionDigits:2}).format(product.price); }
      catch { return `${new Intl.NumberFormat('ru-RU').format(product.price)} ${product.currency||'RUB'}`; }
    }
    return 'Цена по запросу';
  }
  function imageMarkup(product) {
    const path = product.images?.[0];
    const alt = escapeHtml(product.title);
    return path ? `<img src="${escapeHtml(path)}" alt="${alt}" loading="lazy">` : `<div class="product-placeholder">AirT</div>`;
  }
  function visibleProducts() {
    let list = state.products.filter(item => item.published === true);
    if (state.category !== 'all') list = list.filter(item => item.category === state.category);
    const query = state.query.trim().toLocaleLowerCase('ru-RU');
    if (query) list = list.filter(item => {
      const attrs = (item.attributes || []).map(attr => `${attr.name} ${attr.value || ''}`).join(' ');
      const blob = [item.title,item.sku,item.brand,item.shortDescription,item.description,item.stapleType,attrs].filter(Boolean).join(' ').toLocaleLowerCase('ru-RU');
      return blob.includes(query);
    });
    if (state.sort === 'title') list.sort((a,b) => a.title.localeCompare(b.title,'ru'));
    if (state.sort === 'price-asc') list.sort((a,b) => (a.price ?? Infinity) - (b.price ?? Infinity));
    if (state.sort === 'price-desc') list.sort((a,b) => (b.price ?? -1) - (a.price ?? -1));
    return list;
  }

  function renderCounts() {
    const published = state.products.filter(p => p.published === true);
    $('#catalog-total').textContent = `В каталоге: ${published.length} ${plural(published.length,'позиция','позиции','позиций')}`;
    $('#count-all').textContent = published.length;
    Object.keys(categoryNames).filter(key => key !== 'all').forEach(key => {
      const node = $(`#count-${key}`);
      if(node){const amount=published.filter(p=>p.category===key).length;node.textContent=amount?`${amount} ${plural(amount,'позиция','позиции','позиций')}`:'Уточнить ассортимент';}
    });
  }
  function plural(number, one, few, many) {
    const n = Math.abs(number) % 100, n1 = n % 10;
    if (n > 10 && n < 20) return many;
    if (n1 > 1 && n1 < 5) return few;
    if (n1 === 1) return one;
    return many;
  }
  function renderCatalog() {
    const products = visibleProducts();
    $('#active-filter').textContent = state.category === 'all' ? 'Все товары' : categoryNames[state.category];
    $('#clear-search').hidden = !state.query;
    $$('[data-category]').forEach(button => button.classList.toggle('is-active', button.dataset.category === state.category));
    const grid = $('#product-grid');
    if (!products.length) {
      const categoryEmpty = state.category !== 'all' && !state.query;
      grid.innerHTML = `<div class="empty-catalog"><b>${state.query ? 'Ничего не найдено' : 'В этой группе пока нет опубликованных позиций'}</b>${state.query ? 'Измените запрос или сбросьте фильтр.' : 'Отправьте артикул или модель инструмента — уточним доступный ассортимент.'} <a class="text-link" href="#quick-order">Запросить подбор →</a></div>`;
      return;
    }
    grid.innerHTML = products.map(product => {
      const inCompare = state.compare.includes(product.id);
      const fav = state.favorites.includes(product.id);
      const specs = (product.attributes || []).filter(attr => attr.value !== null && attr.value !== '' && attr.verification !== 'missing').slice(0,3)
        .map(attr => `<span class="spec-chip">${escapeHtml(attr.name)}: ${escapeHtml(attr.value)}${attr.unit ? ` ${escapeHtml(attr.unit)}` : ''}</span>`).join('');
      const identityNote = product.identity?.status === 'requires_verification' ? 'Требуется сверка параметров' : product.identity?.status === 'identified_by_label' ? 'Данные по этикетке' : product.identity?.status === 'confirmed' ? 'Данные проверены' : 'Источник данных указан в карточке';
      const brandTag = product.brand ? `<span class="product-brand-tag">${escapeHtml(product.brand)}</span>` : '';
      const availabilityText = ({in_stock:'В наличии',on_order:'Под заказ',out_of_stock:'Нет в наличии',unknown:'Наличие уточняется'})[product.availability] || 'Наличие уточняется';
      const priceDateText = product.priceVisible === true && product.priceUpdatedAt ? `Цена актуальна на ${new Date(`${product.priceUpdatedAt}T00:00:00`).toLocaleDateString('ru-RU')}` : availabilityText;
      return `<article class="product-card" data-product-id="${escapeHtml(product.id)}">
        <div class="product-card-media">${imageMarkup(product)}${brandTag}<button class="product-fav ${fav?'is-active':''}" type="button" data-action="favorite" data-id="${escapeHtml(product.id)}" aria-label="${fav?'Убрать из избранного':'В избранное'}">${fav?'♥':'♡'}</button></div>
        <div class="product-card-body"><div class="product-meta"><b>${escapeHtml(product.sku)}</b><span>${escapeHtml(categoryNames[product.category] || 'Каталог')}</span></div><h3>${escapeHtml(product.title)}</h3><p class="product-description">${escapeHtml(product.shortDescription || '')}</p><div class="product-specs">${specs}</div><div class="product-verification">${identityNote}</div><div class="product-bottom"><div class="product-price">${priceText(product)}<small>${escapeHtml(priceDateText)}</small></div></div></div>
        <div class="product-actions"><button class="add-request" type="button" data-action="add-request" data-id="${escapeHtml(product.id)}">Добавить в запрос</button><button class="compare-toggle ${inCompare?'is-active':''}" type="button" data-action="compare" data-id="${escapeHtml(product.id)}">${inCompare?'В сравнении ✓':'Сравнить'}</button><button class="details-toggle" type="button" data-action="details" data-id="${escapeHtml(product.id)}">Подробнее</button></div>
      </article>`;
    }).join('');
  }
  function renderCounters() {
    $('#favorites-count').textContent = state.favorites.length;
    $('#compare-count').textContent = state.compare.length;
    $('#request-count').textContent = state.rows.length;
    $('#compare-dock').hidden = state.compare.length === 0;
    $('#dock-count').textContent = state.compare.length;
  }
  function renderAll() { renderCounts(); renderCatalog(); renderCounters(); }
  function applySiteSettings(settings) {
    if(!settings||typeof settings!=='object')return;
    state.siteSettings = settings;
    if(settings.region)$('#contact-region').textContent=settings.region;
    if(settings.payment){$('#contact-payment').textContent=settings.payment;$('#delivery-payment').textContent=settings.payment;}
    if(settings.deliveryNote)$('#delivery-note').textContent=settings.deliveryNote;
    if(settings.prices)$('#price-policy').textContent=settings.prices;
    const holder=$('#extra-contact');holder.replaceChildren();let visible=0;
    const addLine=(label,value,href)=>{if(!value)return;const row=document.createElement('div');const key=document.createElement('span');key.textContent=label;let val;if(href){val=document.createElement('a');val.href=href;val.textContent=value;}else{val=document.createElement('b');val.textContent=value;}row.append(key,val);holder.append(row);visible++;};
    if(settings.phone){const tel=String(settings.phone).replace(/[^+0-9]/g,'');addLine('Телефон',settings.phone,tel?`tel:${tel}`:null);}
    if(settings.email&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.email))addLine('Email',settings.email,`mailto:${settings.email}`);
    if(settings.messengerUrl){try{const url=new URL(settings.messengerUrl);if(url.protocol==='https:')addLine('Мессенджер','Написать',url.href);}catch{/* invalid external link is ignored */}}
    if(settings.address)addLine('Адрес',settings.address,null);
    if(settings.workingHours)addLine('Режим работы',settings.workingHours,null);
    $('#contact-placeholder').hidden=visible>0;
    const actionHolder=$('#contact-action-links');
    if(actionHolder){
      actionHolder.replaceChildren();
      const wa=String(settings.whatsappNumber||'').replace(/\D/g,'');
      const orderEmail=String(settings.orderEmail||settings.email||'').trim();
      if(wa && wa.length>=10 && wa.length<=15){const a=document.createElement('a');a.className='contact-action contact-action-whatsapp';a.href=`https://wa.me/${wa}`;a.target='_blank';a.rel='noopener noreferrer';a.textContent='WhatsApp';actionHolder.append(a);}
      if(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(orderEmail)){const a=document.createElement('a');a.className='contact-action';a.href=`mailto:${orderEmail}`;a.textContent='Написать на email';actionHolder.append(a);}
    }
    if(settings.privacyPolicyUrl){try{const url=new URL(settings.privacyPolicyUrl);if(url.protocol==='https:'){const link=$('#privacy-link');link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';}}catch{/* keep local policy link */}}
  }
  async function loadSiteSettings() {
    try{const response=await fetch('data/site.json',{cache:'no-store'});if(!response.ok)throw new Error('site.json unavailable');applySiteSettings(await response.json());}
    catch{const embedded=$('#initial-site');if(embedded){try{applySiteSettings(JSON.parse(embedded.textContent));}catch(error){console.error(error);}}}
  }

  function renderHeroSlide(index) {
    const slide=HERO_SLIDES[index];
    if(!slide)return;
    state.heroIndex=index;
    state.heroLoadToken=(state.heroLoadToken||0)+1;
    const loadToken=state.heroLoadToken;
    const image=$('#hero-slide-image');
    const photo=$('.hero-photo');
    image.classList.add('is-changing');
    if(photo)photo.classList.add('is-changing');
    const preload=new Image();
    preload.onload=()=>{
      if(loadToken!==state.heroLoadToken)return;
      image.src=slide.image; image.alt=slide.alt;
      if(photo){photo.style.backgroundImage=`url('${slide.background}')`;photo.classList.remove('is-changing');}
      image.classList.remove('is-changing');
      $('#hero-slide-title').textContent=slide.title;
      $('#hero-slide-description').textContent=slide.description;
      $('#hero-slide-counter').textContent=`${index+1} / ${HERO_SLIDES.length}`;
      $$('#hero-dots [data-slide]').forEach(button=>{
        const active=Number(button.dataset.slide)===index;
        button.classList.toggle('is-active',active);
        if(active)button.setAttribute('aria-current','true');else button.removeAttribute('aria-current');
      });
    };
    preload.onerror=()=>{
      if(loadToken!==state.heroLoadToken)return;
      image.classList.remove('is-changing');if(photo)photo.classList.remove('is-changing');
      toast('Не удалось загрузить фотографию слайда.');
    };
    preload.src=slide.image;
  }
  function startHeroCarousel() {
    const carousel=$('#hero-carousel');
    if(!carousel)return;
    let hovered=false,focused=false;
    const stop=()=>{if(state.heroTimer){clearInterval(state.heroTimer);state.heroTimer=null;}};
    const start=()=>{
      stop();
      if(hovered||focused||window.matchMedia('(prefers-reduced-motion: reduce)').matches||document.hidden)return;
      state.heroTimer=setInterval(()=>renderHeroSlide((state.heroIndex+1)%HERO_SLIDES.length),6500);
    };
    $('#hero-prev').addEventListener('click',()=>{renderHeroSlide((state.heroIndex+HERO_SLIDES.length-1)%HERO_SLIDES.length);start();});
    $('#hero-next').addEventListener('click',()=>{renderHeroSlide((state.heroIndex+1)%HERO_SLIDES.length);start();});
    $('#hero-dots').addEventListener('click',event=>{const dot=event.target.closest('[data-slide]');if(!dot)return;renderHeroSlide(Number(dot.dataset.slide));start();});
    carousel.addEventListener('mouseenter',()=>{hovered=true;stop();});carousel.addEventListener('mouseleave',()=>{hovered=false;start();});
    carousel.addEventListener('focusin',()=>{focused=true;stop();});carousel.addEventListener('focusout',event=>{if(!carousel.contains(event.relatedTarget)){focused=false;start();}});
    document.addEventListener('visibilitychange',()=>document.hidden?stop():start());
    renderHeroSlide(0);start();
  }

  function downloadBlob(filename, blob) {
    const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
  }
  function mediaType(file) {
    if(file.type && (file.type.startsWith('image/')||file.type.startsWith('video/')))return file.type;
    const ext=(file.name.split('.').pop()||'').toLowerCase();
    const types={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',gif:'image/gif',heic:'image/heic',mp4:'video/mp4',mov:'video/quicktime',webm:'video/webm'};
    return types[ext]||'';
  }
  function openSendDialog(payload) {
    const files=payload.files||[];payload.files=files;
    if(files.some(file=>!mediaType(file))){toast('К заявке можно приложить только фотографии и видео.');return;}
    if(files.reduce((sum,file)=>sum+file.size,0)>12*1024*1024){toast('Общий размер фото и видео не должен превышать 12 МБ.');return;}
    state.pendingSend=payload;
    const settings=state.siteSettings||{};
    const wa=String(settings.whatsappNumber||'').replace(/\D/g,'');
    const recipient=String(settings.orderEmail||settings.email||'').trim();
    const waLink=$('#send-whatsapp');const mailLink=$('#send-gmail');
    let message=payload.text;
    if(message.length>2400){
      const summary=payload.text.split('\n').filter(line=>/^(Дата:|Организация \/ имя:|Контакт:|Комментарий:|Всего строк:)/.test(line));
      message=[payload.title,...summary,'','Подробный перечень, исходные строки и фотографии находятся в отдельном файле заявки. Я приложу его вручную.'].join('\n');
    }
    if(wa.length>=10&&wa.length<=15){waLink.href=`https://wa.me/${wa}?text=${encodeURIComponent(message)}`;waLink.removeAttribute('aria-disabled');waLink.classList.remove('is-disabled');waLink.hidden=false;}
    else{waLink.href='#';waLink.setAttribute('aria-disabled','true');waLink.classList.add('is-disabled');waLink.hidden=false;}
    if(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)){
      const url=new URL('https://mail.google.com/mail/');url.searchParams.set('view','cm');url.searchParams.set('fs','1');url.searchParams.set('to',recipient);url.searchParams.set('su',`Запрос AirT — ${new Date().toLocaleDateString('ru-RU')}`);url.searchParams.set('body',message);
      mailLink.href=url.href;mailLink.removeAttribute('aria-disabled');mailLink.classList.remove('is-disabled');mailLink.hidden=false;
    }else{mailLink.href='#';mailLink.setAttribute('aria-disabled','true');mailLink.classList.add('is-disabled');mailLink.hidden=false;}
    $('#send-summary').textContent=`${payload.title}. ${payload.files.length?`Прикреплено файлов: ${payload.files.length}.`:'Файлы не приложены.'} Выберите WhatsApp или Google Почту.`;
    const missing=[];if(!(wa.length>=10&&wa.length<=15))missing.push('номер WhatsApp');if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient))missing.push('адрес для получения заявок');
    $('#send-channel-hint').textContent=missing.length?`Для включения ${missing.join(' и ')} владелец должен заполнить tools/site-settings.html. Ссылки не отправляют сообщение сами: в приложении нужно нажать «Отправить». Вложения через ссылку не передаются — скачайте файл заявки и приложите его вручную.`:'После открытия WhatsApp или Gmail проверьте текст и нажмите «Отправить». Файлы через ссылку не передаются: скачайте файл заявки и приложите его вручную.';
    $('#send-choice-view').hidden=false;$('#send-opened-view').hidden=true;$('#send-thanks-view').hidden=true;
    $('#send-dialog').showModal();
  }
  function sendOpened(channel) {
    $('#send-choice-view').hidden=true;$('#send-opened-view').hidden=false;$('#send-thanks-view').hidden=true;
    $('#send-opened-title').textContent=channel==='WhatsApp'?'Перейдите в WhatsApp':'Перейдите в Google Почту';
    $('#send-opened-text').textContent=channel==='WhatsApp'?'Если чат открылся, проверьте получателя и текст, затем нажмите «Отправить». Файл заявки с фотографиями можно прикрепить к чату вручную.':'Если письмо открылось, проверьте адрес и текст, прикрепите скачанный файл заявки (если он нужен) и нажмите «Отправить». Сайт не может проверить результат во внешнем приложении.';
  }
  async function downloadPayloadPackage(payload) {
    const files=payload.files||[];
    const total=files.reduce((sum,file)=>sum+file.size,0);
    if(files.some(file=>!file.type.startsWith('image/')&&!file.type.startsWith('video/')))throw new Error('В заявку можно добавить только фото и видео.');
    if(total>12*1024*1024)throw new Error('Общий размер вложений не должен превышать 12 МБ.');
    const media=await Promise.all(files.map(async file=>({name:file.name,type:mediaType(file),data:await readFileAsDataUrl(file)})));
    const attachments=media.map(item=>item.type.startsWith('image/')?`<figure><img src="${item.data}" alt="${escapeHtmlAttribute(item.name)}"><figcaption>${escapeHtml(item.name)}</figcaption></figure>`:`<figure><video controls preload="metadata" src="${item.data}"></video><figcaption>${escapeHtml(item.name)}</figcaption></figure>`).join('');
    const doc=`<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AirT — заявка</title><style>body{font:15px Arial,sans-serif;max-width:900px;margin:40px auto;padding:0 20px;color:#202427}h1{color:#bd171f}pre{white-space:pre-wrap;line-height:1.55;background:#f4f4f2;padding:18px;border:1px solid #ddd;border-radius:8px}figure{display:inline-block;width:260px;max-width:45%;vertical-align:top;margin:12px 12px 12px 0}img,video{width:100%;height:auto;border-radius:6px;border:1px solid #ddd}figcaption{font-size:12px;color:#666;margin-top:6px}@media(max-width:600px){figure{max-width:100%;width:100%}}</style><h1>AirT · ${escapeHtml(payload.title)}</h1><pre>${escapeHtml(payload.text)}</pre>${media.length?'<h2>Приложенные материалы</h2>':''}${attachments}</html>`;
    downloadBlob(payload.filename||'airt-request.html',new Blob([doc],{type:'text/html;charset=utf-8'}));
    toast('Файл заявки подготовлен. При отправке приложите его в WhatsApp или письме.');
  }

  function addProductRequest(product) {
    state.rows.push(AirTParser.classify({ lineNumber: state.rows.length + 1, raw: `${product.sku}\t1`, code: product.sku, quantity: '1', quantityRaw: '', quantityInvalid: false, comment: '' }, state.products));
    state.rawSource = state.rawSource ? `${state.rawSource}\n${product.sku}\t1` : `${product.sku}\t1`;
    renderOrderRows(); renderCounters(); toast(`${product.sku} добавлен в запрос.`);
  }
  function toggleFavorite(id) {
    state.favorites = state.favorites.includes(id) ? state.favorites.filter(item => item !== id) : [...state.favorites,id];
    saveStorage(STORAGE.favorites,state.favorites); renderCatalog(); renderCounters();
  }
  function toggleCompare(id) {
    const product = byId(id);
    if (!product) return;
    const result = AirTCatalog.toggleSelection(state.compare, product, state.products, 4);
    if (!result.ok) return toast(result.reason);
    state.compare = result.ids;
    saveStorage(STORAGE.compare,state.compare); renderCatalog(); renderCounters();
    toast(result.action === 'added' ? 'Позиция добавлена в сравнение.' : 'Позиция удалена из сравнения.');
  }
  function openCompare() {
    if (state.compare.length < 2) return toast('Добавьте ещё хотя бы одну позицию той же группы.');
    const products = state.compare.map(byId).filter(Boolean);
    const comparison = AirTCatalog.comparisonRows(products);
    if (!comparison.ok) return toast(comparison.reason);
    const body = comparison.rows.map(row => `<tr><th>${escapeHtml(row.label)}</th>${row.values.map(value=>`<td class="${value.value==='Не указано'?'missing':''}">${escapeHtml(value.value)}${value.unit?` ${escapeHtml(value.unit)}`:''}${value.source?`<small class="detail-source">${escapeHtml(value.source)}</small>`:''}</td>`).join('')}</tr>`).join('');
    $('#compare-dialog-content').innerHTML = `<div class="compare-modal-heading"><div><p class="eyebrow">СРАВНЕНИЕ ТОВАРОВ</p><h2>Параметры выбранных позиций</h2><p>Пустые поля отмечены отдельно. Источник указан под каждым значением; совместимость не выводится без подтверждения.</p></div></div><div class="compare-table-wrap"><table class="compare-table"><thead><tr><th>Характеристика</th>${products.map(p=>`<th>${escapeHtml(p.title)}<br><small>${escapeHtml(p.sku)}</small></th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div><p class="modal-note">Если параметр не указан, запросите его проверку по конкретному артикулу.</p><div class="modal-actions"><button class="button button-red" type="button" id="compare-to-request">Добавить выбранные в запрос</button><button class="button button-outline" type="button" id="compare-clear">Очистить сравнение</button></div>`;
    $('#compare-dialog').showModal();
    $('#compare-to-request').addEventListener('click',()=>{products.forEach(addProductRequest);$('#compare-dialog').close();document.querySelector('#quick-order').scrollIntoView({behavior:'smooth'});},{once:true});
    $('#compare-clear').addEventListener('click',()=>{state.compare=[];saveStorage(STORAGE.compare,state.compare);renderAll();$('#compare-dialog').close();},{once:true});
  }

  function openProduct(id) {
    const product = byId(id); if (!product) return;
    const fields=(product.attributes||[]).map(attr=>`<tr><th>${escapeHtml(attr.name)}</th><td>${attr.value===null?'Не указано':`${escapeHtml(attr.value)}${attr.unit?` ${escapeHtml(attr.unit)}`:''}`}<small class="detail-source">${escapeHtml(attr.source || 'Источник не указан')}${attr.verification==='missing'?' · требуется заполнение':''}</small></td></tr>`).join('');
    const compatibilityLabels={confirmed:'Подтверждена',conditional:'Условная',requires_verification:'Требует проверки',incompatible:'Не подходит'};
    const compatibility=(product.compatibility||[]).length ? product.compatibility.map(item=>{const label=compatibilityLabels[item.status]||'Требует проверки';const evidence=[item.evidenceType,item.evidenceReference,item.verifiedAt,item.verifiedBy].filter(Boolean).map(escapeHtml).join(' · ');return `<p><b>${escapeHtml(item.toolBrand||'Инструмент')} ${escapeHtml(item.toolModel||'')}</b> — ${label}${evidence?`<small class="detail-source">${evidence}</small>`:''}${item.note?`<span>${escapeHtml(item.note)}</span>`:''}</p>`;}).join('') : '<p class="detail-copy">Записи о подтверждённой совместимости пока нет. Укажите точную модель инструмента для проверки.</p>';
    const extraImage=product.images?.[1]?`<img src="${escapeHtml(product.images[1])}" alt="Маркировка упаковки ${escapeHtml(product.sku)}" loading="lazy">`:'';
    $('#product-dialog-content').innerHTML=`<div class="detail-product-head"><img src="${escapeHtml(product.images?.[0]||'assets/images/placeholders/pneumatic-tools.jpg')}" alt="${escapeHtml(product.title)}"><div><p class="eyebrow">AirT · КАРТОЧКА ТОВАРА</p><span class="detail-sku">АРТИКУЛ ${escapeHtml(product.sku)}</span><h2>${escapeHtml(product.title)}</h2><p class="detail-copy">${escapeHtml(product.description||product.shortDescription||'')}</p><b>${priceText(product)}</b></div></div><h3>Характеристики</h3><table class="detail-table"><tbody>${fields}</tbody></table><h3>Совместимость</h3>${compatibility}${extraImage?`<h3>Маркировка упаковки</h3><div class="brand-visual">${extraImage}</div>`:''}<p class="modal-note">Наличие, цена и кратность заказа уточняются при обработке запроса.</p><div class="modal-actions"><button class="button button-red" type="button" id="detail-add">Добавить в запрос</button><button class="button button-outline" type="button" id="detail-check">Проверить совместимость</button></div>`;
    $('#product-dialog').showModal();
    $('#detail-add').addEventListener('click',()=>{addProductRequest(product);$('#product-dialog').close();document.querySelector('#quick-order').scrollIntoView({behavior:'smooth'});},{once:true});
    $('#detail-check').addEventListener('click',()=>{$('#compat-dialog').showModal();$('#compat-form [name="fastener"]').value=product.sku;$('#product-dialog').close();},{once:true});
  }

  function statusKind(row) {
    if (row.status === 'matched') return 'is-exact';
    if (['unknown','confusable','quantity_invalid'].includes(row.status)) return 'is-unknown';
    return 'is-review';
  }
  function getSummary() {
    return {
      total:state.rows.length,
      matched:state.rows.filter(r=>r.status==='matched').length,
      catalogReview:state.rows.filter(r=>r.status==='in_catalog_review').length,
      review:state.rows.filter(r=>['known_review','quantity_invalid','confusable'].includes(r.status)).length,
      unknown:state.rows.filter(r=>r.status==='unknown').length,
      duplicates:state.rows.filter(r=>r.duplicateOccurrence).length,
      missingQty:state.rows.filter(r=>!r.quantity && !r.quantityInvalid).length
    };
  }
  function reclassifyRows() {
    const counts=new Map();state.rows.forEach(row=>{const key=normalize(row.code);if(key)counts.set(key,(counts.get(key)||0)+1);});
    const seen=new Set();
    state.rows=state.rows.map(row=>{
      const parsed={lineNumber:row.lineNumber,raw:row.raw,code:row.code,quantity:row.quantity,quantityRaw:row.quantityRaw,quantityInvalid:row.quantity!=='' ? !AirTParser.isPositiveInt(row.quantity) : Boolean(row.quantityRaw && !AirTParser.isPositiveInt(row.quantityRaw)),comment:row.comment};
      const next=AirTParser.classify(parsed,state.products);const key=normalize(next.code);
      next.duplicate=Boolean(key&&counts.get(key)>1);next.duplicateOccurrence=Boolean(key&&seen.has(key));if(key)seen.add(key);return next;
    });
  }
  function updateOrderSummary() {
    const s=getSummary();$('#parsed-count').textContent=`${s.total} ${plural(s.total,'строка','строки','строк')}`;
    $('#parsed-summary').innerHTML=[['Всего строк',s.total],['Точное совпадение',s.matched],['Карточка требует сверки',s.catalogReview],['Другие проверки',s.review],['Не найдены',s.unknown],['Повторы',s.duplicates],['Без количества',s.missingQty]].map(([label,count])=>`<span class="summary-chip">${label}<b>${count}</b></span>`).join('');
  }
  function rowStatusMarkup(row) {
    return `<strong>${escapeHtml(row.label)}</strong>${row.duplicate?`<span class="duplicate-label">${row.duplicateOccurrence?'Повторная строка — сохранена':'В списке есть повтор — сохранён'}</span>`:''}${row.comment?`<br>${escapeHtml(row.comment)}`:''}`;
  }
  function renderOrderRows() {
    reclassifyRows();updateOrderSummary();
    $('#parsed-rows').innerHTML=state.rows.map((row,index)=>`<div class="parsed-row ${statusKind(row)}" data-row-index="${index}"><input data-field="code" aria-label="Артикул строки ${row.lineNumber}" value="${escapeHtml(row.code)}"><input data-field="quantity" aria-label="Количество строки ${row.lineNumber}" inputmode="numeric" value="${escapeHtml(row.quantity)}" placeholder="Кол-во"><span class="row-status">${rowStatusMarkup(row)}</span><button class="row-delete" type="button" data-action="delete-row" aria-label="Удалить строку">×</button><span class="row-source">Исходная строка: ${escapeHtml(row.raw)}</span></div>`).join('');
    $('#parsed-area').hidden=state.rows.length===0;renderCounters();
  }
  function refreshEditedRows() {
    reclassifyRows();updateOrderSummary();
    state.rows.forEach((row,index)=>{const node=$(`#parsed-rows [data-row-index="${index}"]`);if(!node)return;node.className=`parsed-row ${statusKind(row)}`;node.querySelector('.row-status').innerHTML=rowStatusMarkup(row);});
    renderCounters();
  }
  function parseBulkList() {
    const raw=$('#bulk-input').value;
    if(!raw.trim())return toast('Вставьте список позиций.');
    state.rawSource=raw;state.rows=AirTParser.parseLines(raw,state.products);renderOrderRows();
    $('#parsed-area').scrollIntoView({behavior:'smooth',block:'nearest'});
  }
  function addCode(code, quantity='1') {
    const parsed={lineNumber:state.rows.length+1,raw:`${code}\t${quantity}`,code,quantity:String(quantity),quantityRaw:'',quantityInvalid:false,comment:''};
    state.rows.push(AirTParser.classify(parsed,state.products));state.rawSource=state.rawSource?`${state.rawSource}\n${code}\t${quantity}`:`${code}\t${quantity}`;renderOrderRows();
  }
  function requestText(title='ЗАПРОС ПО СПИСКУ AirT') {
    const s=getSummary();const rows=[title,`Дата: ${new Date().toLocaleString('ru-RU')}`,`Организация / имя: ${$('#customer-name').value.trim()||'Не указано'}`,`Контакт: ${$('#customer-contact').value.trim()||'Не указан'}`,`Комментарий: ${$('#customer-note').value.trim()||'Нет'}`,'',`Всего строк: ${s.total}; точные совпадения: ${s.matched}; карточки требуют сверки: ${s.catalogReview}; другие проверки: ${s.review}; не найдены: ${s.unknown}; повторные строки: ${s.duplicates}`,'','ПОЗИЦИИ:'];
    state.rows.forEach((row,i)=>{rows.push(`${i+1}. Артикул: ${row.code||'не распознан'} | Количество: ${row.quantity||'не указано'}`);rows.push(`   Статус: ${row.label}${row.duplicate?' | повтор сохранён':''}`);if(row.comment)rows.push(`   Комментарий: ${row.comment}`);rows.push(`   Исходная строка: ${row.raw}`);});
    rows.push('','ИСХОДНЫЙ СПИСОК БЕЗ ИЗМЕНЕНИЙ:',state.rawSource||'','Этот исходный блок нужен для сверки с оригиналом; итоговые позиции и количества выше учитывают ваши ручные правки.','', 'Файл сформирован на устройстве пользователя; он ещё не отправлен продавцу.');
    return rows.join('\n');
  }
  function readFileAsDataUrl(file) { return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||''));reader.onerror=()=>reject(new Error(`Не удалось прочитать файл ${file.name}`));reader.readAsDataURL(file);}); }
  function escapeHtmlAttribute(value) { return escapeHtml(String(value??'')).replace(/`/g,'&#96;'); }
  async function downloadRequestPackage() {
    if (!state.rows.length) return toast('Сначала добавьте позиции в запрос.');
    await downloadPayloadPackage({title:'Запрос по списку',text:requestText(),files:[...($('#request-photos').files||[])],filename:'airt-request-with-photos.html'});
  }

  function downloadText(filename,text) {
    const blob=new Blob(['\ufeff',text],{type:'text/plain;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function copyText(text) {
    try{await navigator.clipboard.writeText(text);toast('Текст скопирован.');}
    catch{const box=document.createElement('textarea');box.value=text;document.body.appendChild(box);box.select();const ok=document.execCommand('copy');box.remove();toast(ok?'Текст скопирован.':'Копирование недоступно — скачайте файл.');}
  }
  function openList(kind) {
    const products=kind==='favorites'?state.favorites.map(byId).filter(Boolean):state.rows;
    const isProducts=kind==='favorites';
    $('#list-dialog-content').innerHTML=`<p class="eyebrow">${isProducts?'ИЗБРАННОЕ':'ВАШ ЗАПРОС'}</p><h2>${isProducts?'Избранные позиции':'Позиции в запросе'}</h2>${products.length? (isProducts?products.map(p=>`<div class="list-product"><div><b>${escapeHtml(p.title)}</b><small>${escapeHtml(p.sku)}</small></div><span>${priceText(p)}</span><button type="button" data-list-add="${escapeHtml(p.id)}">+</button><button type="button" data-list-fav-remove="${escapeHtml(p.id)}">×</button></div>`).join(''):products.map((r,i)=>`<div class="list-product"><div><b>${escapeHtml(r.code)}</b><small>${escapeHtml(r.label)}</small></div><input data-list-qty="${i}" value="${escapeHtml(r.quantity)}" aria-label="Количество ${escapeHtml(r.code)}"><span>${r.duplicate?'Повтор':''}</span><button type="button" data-list-remove="${i}">×</button></div>`).join('') ):'<div class="list-empty">Пока нет добавленных позиций.</div>'}<div class="modal-actions"><button class="button button-red" type="button" id="list-to-order">${isProducts?'Добавить всё в запрос':'Перейти к запросу'}</button><button class="button button-outline" type="button" data-close-dialog>Закрыть</button></div>`;
    const listDialog=$('#list-dialog');if(!listDialog.open)listDialog.showModal();
    $$('[data-list-add]').forEach(btn=>btn.addEventListener('click',()=>addProductRequest(byId(btn.dataset.listAdd))));
    $$('[data-list-fav-remove]').forEach(btn=>btn.addEventListener('click',()=>{state.favorites=state.favorites.filter(id=>id!==btn.dataset.listFavRemove);saveStorage(STORAGE.favorites,state.favorites);openList('favorites');renderAll();}));
    $$('[data-list-remove]').forEach(btn=>btn.addEventListener('click',()=>{state.rows.splice(Number(btn.dataset.listRemove),1);renderOrderRows();openList('request');}));
    $$('[data-list-qty]').forEach(inp=>inp.addEventListener('change',()=>{const row=state.rows[Number(inp.dataset.listQty)];row.quantity=inp.value;renderOrderRows();}));
    $('#list-to-order').addEventListener('click',()=>{if(isProducts)products.forEach(addProductRequest);$('#list-dialog').close();document.querySelector('#quick-order').scrollIntoView({behavior:'smooth'});},{once:true});
  }

  async function makeFormFile(form,title) {
    const fd=new FormData(form);const lines=[title,`Дата: ${new Date().toLocaleString('ru-RU')}`];
    for(const [key,value] of fd.entries())if(key!=='attachments')lines.push(`${key}: ${String(value).trim()||'Не указано'}`);
    lines.push('','Возможность приёма / совместимость / стоимость / сроки подтверждаются отдельно.');
    const files=[...(form.querySelector('[name="attachments"]')?.files||[])];
    if(files.some(file=>!mediaType(file)))return toast('Можно приложить только фото или видео.');
    const total=files.reduce((sum,file)=>sum+file.size,0);if(total>12*1024*1024)return toast('Общий размер вложений не должен превышать 12 МБ.');
    const text=lines.join('\n');
    openSendDialog({title,text,files,filename:'airt-individual-request.html'});
    form.reset();form.closest('dialog')?.close();
  }

  async function loadData() {
    try {
      const response=await fetch('data/products.json',{cache:'no-store'});if(!response.ok)throw new Error(`HTTP ${response.status}`);
      const data=await response.json();if(!Array.isArray(data))throw new Error('Формат каталога должен быть массивом.');
      state.products=data;state.compare=state.compare.filter(id=>Boolean(byId(id)));
      if(state.compare.length){const group=byId(state.compare[0])?.comparisonGroup;state.compare=state.compare.filter(id=>byId(id)?.comparisonGroup===group).slice(0,4);saveStorage(STORAGE.compare,state.compare);}
      state.favorites=state.favorites.filter(id=>Boolean(byId(id)));saveStorage(STORAGE.favorites,state.favorites);
      renderAll();await loadSiteSettings();
    } catch(error) {
      const embedded=$('#initial-products');
      if(embedded){
        try{const fallback=JSON.parse(embedded.textContent);if(Array.isArray(fallback)){state.products=fallback;renderAll();await loadSiteSettings();return;}}
        catch(fallbackError){console.error('Не удалось прочитать встроенный каталог',fallbackError);}
      }
      console.error(error);$('#product-grid').innerHTML='<div class="empty-catalog"><b>Не удалось загрузить каталог</b>Обновите страницу или проверьте наличие файла data/products.json.</div>';
      $('#catalog-total').textContent='Ошибка загрузки';
    }
  }

  // Header, search and categories
  $('#mobile-toggle').addEventListener('click',()=>{const nav=$('#main-nav');const open=!nav.classList.contains('is-open');nav.classList.toggle('is-open',open);$('#mobile-toggle').setAttribute('aria-expanded',String(open));});
  $$('#main-nav a').forEach(a=>a.addEventListener('click',()=>{$('#main-nav').classList.remove('is-open');$('#mobile-toggle').setAttribute('aria-expanded','false');}));
  $('#header-search').addEventListener('input',e=>{state.query=e.target.value;$('#catalog-search').value=state.query;renderCatalog();});
  $('#header-search').addEventListener('keydown',e=>{if(e.key==='Enter')$('#catalog').scrollIntoView({behavior:'smooth'});});
  $('#catalog-search').addEventListener('input',e=>{state.query=e.target.value;$('#header-search').value=state.query;renderCatalog();});
  $('#clear-search').addEventListener('click',()=>{state.query='';$('#catalog-search').value='';$('#header-search').value='';renderCatalog();});
  $('#sort-select').addEventListener('change',e=>{state.sort=e.target.value;renderCatalog();});
  $('#category-grid').addEventListener('click',e=>{const btn=e.target.closest('[data-category]');if(!btn)return;state.category=btn.dataset.category;renderCatalog();});
  $$('.category-chip').forEach(btn=>btn.addEventListener('click',()=>{state.category=btn.dataset.category;renderCatalog();$('#catalog').scrollIntoView({behavior:'smooth',block:'start'});}));
  $('#reset-filters').addEventListener('click',()=>{state.category='all';state.query='';state.sort='relevance';$('#catalog-search').value='';$('#header-search').value='';$('#sort-select').value='relevance';renderCatalog();});

  // Catalog cards
  $('#product-grid').addEventListener('click',e=>{const btn=e.target.closest('[data-action]');if(!btn)return;const {action,id}=btn.dataset;if(action==='favorite')toggleFavorite(id);if(action==='compare')toggleCompare(id);if(action==='details')openProduct(id);if(action==='add-request'){const p=byId(id);if(p)addProductRequest(p);document.querySelector('#quick-order').scrollIntoView({behavior:'smooth'});}});
  $('#favorites-open').addEventListener('click',()=>openList('favorites'));
  $('#request-open').addEventListener('click',()=>openList('request'));
  $('#compare-open').addEventListener('click',openCompare);
  $('#dock-compare').addEventListener('click',openCompare);
  $('#dock-clear').addEventListener('click',()=>{state.compare=[];saveStorage(STORAGE.compare,state.compare);renderAll();});

  // Quick order parser and editing
  async function loadBulkFile(file) {
    if(!file)return;
    const extension=(file.name.split('.').pop()||'').toLowerCase();
    if(!['csv','txt','tsv'].includes(extension))return toast('Поддерживаются CSV, TXT и TSV. XLSX сохраните из Excel как CSV UTF-8.');
    if(file.size>5*1024*1024)return toast('Файл списка должен быть меньше 5 МБ.');
    try{
      const text=await file.text();
      if(!text.trim())return toast('Выбранный файл пуст.');
      $('#bulk-input').value=text;
      $('#bulk-file-status').textContent=`Загружен файл: ${file.name} · ${(file.size/1024).toFixed(0)} КБ. Список разобран; проверьте количество строк.`;
      parseBulkList();
    }catch(error){toast('Не удалось прочитать файл. Сохраните его как CSV UTF-8 или TXT.');}
  }
  const bulkDrop=$('#bulk-file-drop');
  bulkDrop.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();$('#bulk-file').click();}});
  bulkDrop.addEventListener('dragover',event=>{event.preventDefault();bulkDrop.classList.add('is-dragover');});
  bulkDrop.addEventListener('dragleave',event=>{if(!bulkDrop.contains(event.relatedTarget))bulkDrop.classList.remove('is-dragover');});
  bulkDrop.addEventListener('drop',event=>{event.preventDefault();bulkDrop.classList.remove('is-dragover');loadBulkFile(event.dataTransfer?.files?.[0]);});
  $('#bulk-file').addEventListener('change',event=>{loadBulkFile(event.target.files?.[0]);event.target.value='';});
  $('#parse-list').addEventListener('click',parseBulkList);
  $('#clear-list').addEventListener('click',()=>{$('#bulk-input').value='';state.rows=[];state.rawSource='';renderOrderRows();});
  $('#parsed-rows').addEventListener('change',e=>{const input=e.target.closest('[data-field]');if(!input)return;const row=state.rows[Number(input.closest('[data-row-index]').dataset.rowIndex)];if(!row)return;if(input.dataset.field==='code')row.code=input.value;if(input.dataset.field==='quantity'){row.quantity=input.value;row.quantityRaw='';}refreshEditedRows();});
  $('#parsed-rows').addEventListener('click',e=>{const btn=e.target.closest('[data-action="delete-row"]');if(!btn)return;state.rows.splice(Number(btn.closest('[data-row-index]').dataset.rowIndex),1);renderOrderRows();});
  $('#download-request').addEventListener('click',()=>{downloadRequestPackage().catch(error=>toast(error.message||'Не удалось сформировать файл заявки.'));});
  $('#send-request').addEventListener('click',()=>{
    if(!state.rows.length)return toast('Сначала добавьте позиции в запрос.');
    const contact=$('#customer-contact').value.trim();
    if(!contact){toast('Укажите телефон или email для ответа.');$('#customer-contact').focus();return;}
    openSendDialog({title:'Запрос по списку',text:requestText(),files:[...($('#request-photos').files||[])],filename:'airt-request-with-photos.html'});
  });
  $('#copy-request').addEventListener('click',()=>{if(!state.rows.length)return toast('Сначала добавьте позиции в запрос.');copyText(requestText());});
  $('#send-whatsapp').addEventListener('click',event=>{if(event.currentTarget.getAttribute('aria-disabled')==='true'){event.preventDefault();toast('Номер WhatsApp получателя ещё не настроен.');return;}sendOpened('WhatsApp');});
  $('#send-gmail').addEventListener('click',event=>{if(event.currentTarget.getAttribute('aria-disabled')==='true'){event.preventDefault();toast('Адрес Google Почты получателя ещё не настроен.');return;}sendOpened('Gmail');});
  $('#send-download-package').addEventListener('click',()=>{if(!state.pendingSend)return;downloadPayloadPackage(state.pendingSend).catch(error=>toast(error.message||'Не удалось подготовить файл.'));});
  $('#send-copy-text').addEventListener('click',()=>{if(state.pendingSend)copyText(state.pendingSend.text);});
  $('#send-mark-complete').addEventListener('click',()=>{$('#send-opened-view').hidden=true;$('#send-thanks-view').hidden=false;});
  $('#send-back-to-options').addEventListener('click',()=>{$('#send-opened-view').hidden=true;$('#send-choice-view').hidden=false;});
  $('#request-photos').addEventListener('change',()=>{const files=[...$('#request-photos').files];$('#photo-help').textContent=files.length?`Выбрано файлов: ${files.length}; общий размер: ${(files.reduce((sum,f)=>sum+f.size,0)/1024/1024).toFixed(1)} МБ.`:'Можно приложить несколько изображений; они войдут в единый файл заявки.';});

  // Dialogs/forms
  document.addEventListener('click',e=>{const close=e.target.closest('[data-close-dialog]');if(close)close.closest('dialog')?.close();});
  $$('[data-open-dialog]').forEach(btn=>btn.addEventListener('click',()=>{$(`#${btn.dataset.openDialog}`).showModal();}));
  $$('[data-close-dialog]').forEach(btn=>btn.addEventListener('click',()=>btn.closest('dialog')?.close()));
  $('#compat-form').addEventListener('submit',e=>{e.preventDefault();makeFormFile(e.currentTarget,'Запрос на проверку совместимости AirT').catch(error=>toast(error.message||'Не удалось сформировать запрос.'));});
  $('#repair-form').addEventListener('submit',e=>{e.preventDefault();makeFormFile(e.currentTarget,'Предварительный запрос на ремонт AirT').catch(error=>toast(error.message||'Не удалось сформировать запрос.'));});
  $('#task-form').addEventListener('submit',e=>{e.preventDefault();makeFormFile(e.currentTarget,'Индивидуальный запрос AirT').catch(error=>toast(error.message||'Не удалось сформировать запрос.'));});
  $('#current-year').textContent=new Date().getFullYear();
  startHeroCarousel();
  loadData();
})();
