#!/bin/sh
# модель -> сжатые версии -> данные сайта
cd "$(dirname "$0")" && npx gltfpack -i model/aerion-gt.glb -o model/pack.glb -kn -km -kv -cc -noq >/dev/null && npx gltfpack -i model/aerion-gt.glb -o model/lite.glb -kn -km -kv -cc -noq -si 0.42 >/dev/null && node --experimental-default-type=module tools/pack.mjs "${1:-../aerion-gt-2045/dist}"
