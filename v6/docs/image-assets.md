# Изображения AirT v6

## Источник изображений

В v6 используются фотографии, уже лежащие в соседней папке `v5/assets/images/`. На GitHub Pages v6 в первую очередь загружает именно их — это сохраняет последние изображения, которые владелец самостоятельно обновлял в v5. Если v6 переносится отдельно и папки v5 рядом нет, переключается локальная копия `v6/assets/images/`.

| Назначение | Основной источник на GitHub Pages | Локальный резерв |
|---|---|---|
| Скобы | `../v5/assets/images/categories/staples.jpg` | `assets/images/categories/staples.jpg` |
| Гвозди | `../v5/assets/images/categories/nails.jpg` | `assets/images/categories/nails.jpg` |
| Штифты и шпильки | `../v5/assets/images/categories/pins.jpg` | `assets/images/categories/pins.jpg` |
| Пневмоинструмент | `../v5/assets/images/categories/tools.jpg` | `assets/images/categories/tools.jpg` |
| Пять карточек каталога | соответствующие файлы `../v5/assets/images/products/` | те же имена в `assets/images/products/` |
| Фото упаковки PSE90EG | `../v5/assets/images/products/pse90eg-package-reference.jpg` | локальный аналог |
| Hero-фотография | `../v5/assets/images/hero/hero-ring-nails.jpg` | `assets/images/hero/hero-ring-nails.jpg` |

## Категорийные изображения

Текстовые заголовки и счётчики не запечены в изображениях. Название, число позиций и стрелка размещаются HTML/CSS в одной и той же зоне каждой кнопки. Это предотвращает перемещение и обрезку надписей при изменении масштаба. Внутренние маркировки AirT на фотографиях остаются частью самих фотографий; они не используются как интерфейсные заголовки.

## Замена изображения

Для обычного обновления на GitHub заменяйте изображение в `v5/assets/images/...` — v6 подхватит его автоматически. Для автономного переноса v6 без v5 замените резервный файл с тем же именем в `v6/assets/images/...`. Ни CSS, ни JavaScript менять не нужно.

## Фавикон

`favicon.ico`, `assets/images/brand/favicon-16.png`, `favicon-32.png`, `favicon-48.png`, `favicon-180.png` получены кадрированием точного красно-белого знака из предоставленного логотипа AirT. Это не перерисованный символ.
