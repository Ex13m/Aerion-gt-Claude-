# AERION GT, наша версия

Вторая версия презентации аэромобиля AERION GT: та же марка и те же опции, что на [aeriongt.netlify.app](https://aeriongt.netlify.app/), но 3D-модель, движок и полёт написаны заново.

## Запуск

```sh
python3 -m http.server 8080 --directory site
```

Откройте <http://localhost:8080/>. Сборка не нужна: обычные ES-модули и локальная копия three.js 0.180. Для Netlify корень публикации `site`.

## Что внутри

| Папка | Содержание |
| --- | --- |
| `model/` | Исходник машины на Python: поля расстояний, точная резка панелей, запечённое затенение. `python3 build.py` пересобирает `aerion-gt.glb` за 20 секунд |
| `site/js/gt.js` | Материалы, двери, роторы, разборка на узлы, купола, экраны приборов |
| `site/js/world.js` | Долина Кампильо в WebGL: рельеф, тени хребтов, небо, лес, дома, подъёмники, погода |
| `site/js/flight.js` | Экскурсии, ручной полёт, камеры, карта, метки |
| `site/js/stage.js` | HDR, свечение, один холст на все разделы |
| `tools/pack.mjs` | Упаковка модели и данных долины в `site/data` |

Для пересборки модели: `pip install numpy scipy scikit-image matplotlib fast-simplification trimesh embreex`, затем `npx gltfpack` с флагами `-kn -km -kv -cc -noq` и `node --experimental-default-type=module tools/pack.mjs путь/к/aerion-gt-2045/dist`.

## Проверено и не проверено

- Все пять маршрутов просчитаны от начала до конца: разрывов нет, скорость не выше 325 км/ч, высота над рельефом не ниже 53 м вне посадки.
- Кадры проверены в программном рендере Chrome, на компьютере и на экране 390 × 800. Частота кадров на реальном телефоне и видеокарте не измерена, качество подстраивается само.
- Запасы для манекенов измерены по сетке модели. Лётные данные относятся к вымышленному концепту.

## Данные

Рельеф Copernicus WorldDEM-30 © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018, provided under COPERNICUS by the European Union and ESA. Карта © OpenStreetMap contributors, ODbL. Записи гида, презентации и музыка взяты из репозитория `aerion-gt-2045`. three.js и meshoptimizer: MIT. Inter: OFL. Погода: Open-Meteo, CC BY 4.0.
