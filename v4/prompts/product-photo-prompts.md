# Промпты для недостающих фотографий AirT

## Общее правило

Для конкретного артикула сначала нужна фотография настоящего образца или настоящей упаковки. Название и размеры из таблицы не заменяют референс: генератор не должен придумывать геометрию неизвестной скобы, гвоздя или инструмента.

Для всех SKU используйте этот базовый блок, добавляя описание кадра ниже:

```text
You are a senior industrial product photographer and precision retoucher. Use the uploaded real product photograph as the immutable identity reference. Preserve the exact physical item: geometry, dimensions, number of pieces, arrangement, head shape, shank profile, points, crown width, leg length, wire section, coating, collation, angle, labels, packaging, logos and all manufacturing details. Do not redesign, simplify, add, remove, duplicate or replace any component. Improve only studio lighting, exposure, white balance, background, realistic shadow, camera framing and photographic clarity. Do not invent text, measurements, standards, certifications, compatibility, brand claims or packaging. If a detail is not visible in the reference, leave it unknown. The result must look like a real high-end industrial catalogue photograph, not a 3D render or illustration. No text overlays, no extra logos, no watermark.
```

## 1. PSE90EG — кольцевые гвозди

**Целевой файл:** `assets/images/products/pse90eg-ring-nails.jpg`  
**Кадр:** 4:3, 1200×900 или больше.

Добавить к базовому блоку:

```text
Photograph the real AirT PSE90EG ring-shank nail sample from the uploaded reference. Show 5–8 actual nails in a neat, readable arrangement on a matte neutral light-grey surface. Make the ring-shank detail, head, point and galvanized finish visible. If the actual product is collated, show the real collation only when it is present in the reference; do not invent a strip angle or collation geometry. Keep a little negative space around the group. Soft directional studio light, crisp focus across the product, neutral catalogue composition.
```

**Референс:** фото реального PSE90EG плюс фотография реальной упаковки. Предоставленная маркировка указывает 90 мм, 3,05 мм, оцинковку и 2 000 шт.; отдельно не придумывать новые значения.

## 2. B06BAAP — обивочная скоба

**Целевой файл:** `assets/images/products/b06baap.jpg`  
**Кадр:** 4:3, 1200×900 или больше.

```text
Create a clean industrial studio photograph of the exact B06BAAP upholstery staple supplied in the uploaded real sample photo. Show one real strip and a small group of loose staples beside it, only if both are present in the reference. Focus on the actual crown, legs, wire thickness, coating and strip bond. Preserve the real staple profile exactly. Neutral warm-grey background, soft shadows, no dimension labels and no text.
```

## 3. C06BAAP — обивочная скоба

**Целевой файл:** `assets/images/products/c06baap.jpg`  
**Кадр:** 4:3, 1200×900 или больше.

```text
Photograph the actual C06BAAP sample supplied in the reference. Use a slightly elevated three-quarter camera angle; show the strip profile and several individual staples separately if the reference includes them. Preserve every physical feature exactly. Do not reuse or imitate B06BAAP geometry. Clean catalogue studio lighting, light neutral background, sharp metal texture, no printed labels or claims.
```

## 4. M17BAB — каркасная скоба

**Целевой файл:** `assets/images/products/m17bab.jpg`  
**Кадр:** 4:3, 1200×900 или больше.

```text
Create a precise catalogue photograph of the real M17BAB framing staple from the uploaded sample. Show the real profile, crown width, legs, wire section and collation without changing their proportions. Arrange one strip and a few individual staples only if they exist in the source. Neutral grey studio surface, soft directional light, high detail, no text or measurement graphics.
```

## 5. N21BAB — каркасная скоба

**Целевой файл:** `assets/images/products/n21bab.jpg`  
**Кадр:** 4:3, 1200×900 или больше.

```text
Photograph the real N21BAB framing staple from the uploaded sample reference. Keep its exact geometry and distinguish it from M17BAB; do not infer dimensions from the article code. Show the crown, legs, wire and finish with enough detail for a buyer to visually compare the item. Neutral industrial studio background, soft shadows, no text, no invented packaging.
```

## 6. Пневмостеплер или нейлер — только после выбора точной модели

**Целевой файл:** `assets/images/products/tool-[точная-модель].jpg`  
**Кадр:** 4:3, 1400×1050 или больше.

```text
Photograph the exact pneumatic tool in the supplied real reference. Preserve housing shape, trigger, magazine, nose, air fitting, safety mechanism, fasteners, model markings, brand mark and all visible details. Create a three-quarter product view on a neutral light-grey studio surface. Add no accessories or parts that are not in the reference. No compatibility statement, no fictional model number, no text overlay.
```

## 7. Запчасти и ремкомплект — только по реальному комплекту

**Целевой файл:** `assets/images/products/repair-kit-[точная-модель].jpg`  
**Кадр:** 4:3, 1200×900 или больше.

```text
Photograph the exact repair-kit contents from the uploaded reference. Preserve the precise count, shape and arrangement of every component. Lay the components out cleanly on a neutral surface, with enough separation to identify individual parts. Do not add seals, springs, screws or tools that are absent from the source. No text labels or compatibility claims.
```

## Проверка после генерации

1. Сравнить кадр с оригинальным физическим образцом, а не только с предыдущей AI-картинкой.
2. Проверить количество деталей, форму, профиль, покрытие, маркировку и упаковку.
3. При любом изменении геометрии отклонить изображение.
4. Сохранить под целевым именем из этого файла.
5. Заменить файл в `assets/images/products/`; путь карточки уже задан в `data/products.json` или должен быть добавлен для нового SKU.
