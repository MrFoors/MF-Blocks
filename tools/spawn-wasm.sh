#!/bin/bash
# src/core/entity/spawn.rs → spawn.wasm.ts (модуль строкой base64). Нужен Rust со сборкой wasm32-unknown-unknown: rustup target add wasm32-unknown-unknown, или пакеты Ubuntu rustc-1.97 и libstd-rust-1.97-dev-wasm32 (RUSTC=/usr/lib/rust-1.97/bin/rustc)
# Память общая с миром и другими модулями (world/store.ts): стек — от 128 КБ вниз (первые 64 КБ — у path.rs), свои данные — с 13 МБ
set -e; cd "$(dirname "$0")/../src/core/entity"; T=$(mktemp -d); R=${RUSTC:-rustc}
"$R" --edition 2021 --crate-type cdylib --target wasm32-unknown-unknown -C opt-level=3 -C lto=fat -C panic=abort -C target-feature=+simd128 -C strip=symbols -C linker=${LD:-wasm-ld} -C link-arg=-zstack-size=131072 -C link-arg=--import-memory -C link-arg=--stack-first -C link-arg=--global-base=13631488 -o "$T/m.wasm" spawn.rs
{ echo '// Собрано из spawn.rs: bash tools/spawn-wasm.sh. Руками не править'; echo "export const SPAWN_WASM = '$(base64 -w0 "$T/m.wasm")';"; } > spawn.wasm.ts; ls -l "$T/m.wasm" | awk '{print $5, "байт"}'; rm -r "$T"
