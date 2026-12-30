#!/bin/bash
# src/core/worldgen/decor.rs → decor.wasm.ts (модуль строкой base64). Нужен Rust со сборкой wasm32-unknown-unknown: rustup target add wasm32-unknown-unknown, или пакеты Ubuntu rustc-1.97 и libstd-rust-1.97-dev-wasm32 (RUSTC=/usr/lib/rust-1.97/bin/rustc)
set -e; cd "$(dirname "$0")/../src/core/worldgen"; T=$(mktemp -d); R=${RUSTC:-rustc}
"$R" --edition 2021 --crate-type cdylib --target wasm32-unknown-unknown -C opt-level=3 -C lto=fat -C panic=abort -C target-feature=+simd128 -C strip=symbols -C linker=${LD:-wasm-ld} -C link-arg=-zstack-size=65536 -o "$T/m.wasm" decor.rs
{ echo '// Собрано из decor.rs: bash tools/decor-wasm.sh. Руками не править'; echo "export const DECOR_WASM = '$(base64 -w0 "$T/m.wasm")';"; } > decor.wasm.ts; ls -l "$T/m.wasm" | awk '{print $5, "байт"}'; rm -r "$T"
