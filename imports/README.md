# Шаблон товарного импорта

`catalog-import-template.csv` — только заголовок, без демонстрационных SKU. Кодировка UTF-8, разделитель `;`. Это заготовка схемы импорта, а не работающая админка: в текущем frontend-файле загрузка/публикация CSV/XLSX не реализована.

JSON-колонки (`attributes_json`, `package_json`, `compatibilityRecordIds_json`, `images_json`, `documents_json`, `verification_fields_json`) должны содержать валидный JSON. Пустое поле при импорте не должно молча очищать существующее значение. До production необходимы mapping, preview, отчёт конфликтов, backup, draft/publish и audit log.
