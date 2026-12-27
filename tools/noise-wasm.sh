#!/bin/bash
# src/core/worldgen/noise.c → noise.wasm.ts (модуль строкой base64: одинаково грузится в Node, в браузере и в потоке)
set -e; cd "$(dirname "$0")/../src/core/worldgen"; T=$(mktemp)
clang --target=wasm32 -O3 -msimd128 -ffp-contract=off -nostdlib -Wl,--no-entry -Wl,--import-memory -Wl,--strip-all -o "$T" noise.c
{ echo '// Собрано из noise.c: bash tools/noise-wasm.sh. Руками не править'; echo "export const NOISE_WASM = '$(base64 -w0 "$T")';"; } > noise.wasm.ts; ls -l "$T" | awk '{print $5, "байт"}'; rm "$T"
