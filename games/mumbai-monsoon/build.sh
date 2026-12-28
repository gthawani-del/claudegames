#!/usr/bin/env bash
# Rebuilds js/bundle.js from js/main.js and vendor/three.module.js after any source edit.
# index.html loads only js/bundle.js (a classic script) because type="module" scripts are
# blocked by CORS when the file is opened as file:// instead of served over http.
set -euo pipefail
cd "$(dirname "$0")"
npx --yes esbuild@0.24 js/main.js --bundle --format=iife --minify --outfile=js/bundle.js
