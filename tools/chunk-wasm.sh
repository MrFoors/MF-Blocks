#!/bin/bash
# src/core/world/chunk.rs → chunk.wasm.ts (модуль строкой base64). Нужен Rust со сборкой wasm32-unknown-unknown: rustup target add wasm32-unknown-unknown, или пакеты Ubuntu rustc-1.97 и libstd-rust-1.97-dev-wasm32 (RUSTC=/usr/lib/rust-1.97/bin/rustc)
# Память общая с миром и другими модулями (world/store.ts): стек — от 256 КБ вниз (первые 128 КБ — у path.rs и spawn.rs), свои данные — с 14 МБ
set -e; cd "$(dirname "$0")/../src/core/world"; T=$(mktemp -d); R=${RUSTC:-rustc}
"$R" --edition 2021 --crate-type cdylib --target wasm32-unknown-unknown -C opt-level=3 -C lto=fat -C panic=abort -C target-feature=+simd128 -C strip=symbols -C linker=${LD:-wasm-ld} -C link-arg=-zstack-size=262144 -C link-arg=--import-memory -C link-arg=--stack-first -C link-arg=--global-base=14680064 -o "$T/m.wasm" chunk.rs
{ echo '// Собрано из chunk.rs: bash tools/chunk-wasm.sh. Руками не править'; echo "export const CHUNK_WASM = '$(base64 -w0 "$T/m.wasm")';"; } > chunk.wasm.ts; ls -l "$T/m.wasm" | awk '{print $5, "байт"}'; rm -r "$T"
