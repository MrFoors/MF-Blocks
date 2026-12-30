#!/bin/bash
# src/core/worldgen/noise.rs → noise.wasm.ts (модуль строкой base64: одинаково грузится в Node, в браузере и в потоке). Что поставить — в tools/land-wasm.sh
set -e; cd "$(dirname "$0")/../src/core/worldgen"; T=$(mktemp -d); R=${RUSTC:-rustc}
"$R" --edition 2021 --crate-type cdylib --target wasm32-unknown-unknown -C opt-level=3 -C lto=fat -C panic=abort -C target-feature=+simd128 -C strip=symbols -C linker=${LD:-wasm-ld} -C link-arg=-zstack-size=65536 -C link-arg=--import-memory -C link-arg=--max-memory=67108864 -o "$T/m.wasm" noise.rs
{ echo '// Собрано из noise.rs: bash tools/noise-wasm.sh. Руками не править'; echo "export const NOISE_WASM = '$(base64 -w0 "$T/m.wasm")';"; } > noise.wasm.ts; ls -l "$T/m.wasm" | awk '{print $5, "байт"}'; rm -r "$T"
