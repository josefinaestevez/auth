#!/usr/bin/env bash
# Checks the package the way Phase and Veyra consume it: packs it with `npm pack`,
# lints the tarball with publint and attw, checks which bundles may reach the browser,
# then installs it into a throwaway copy of fixtures/next-app and type-checks and
# builds that Next.js app.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

cd "$root"

echo "==> Packing (runs the build via prepack)"
npm pack --pack-destination "$work"
tarball="$(ls "$work"/*.tgz)"

echo "==> publint"
npx --no-install publint run "$tarball" --strict

echo "==> attw"
# ESM-only package: the esm-only profile skips the node10 and node16 (from CJS)
# resolutions, where `require()` of an ESM file is the expected result.
npx --no-install attw "$tarball" --profile esm-only

echo "==> Bundle boundaries"
mkdir "$work/unpacked"
tar -xzf "$tarball" -C "$work/unpacked"
dist="$work/unpacked/package/dist"
# Next.js needs the directive at the top of the client entry. It comes from the top of
# src/react.ts; esbuild keeps an entry file's directive, but not a directive in a shared chunk.
if ! grep -qE '^"use client";?$' <(head -n 1 "$dist/react.js"); then
  echo "error: dist/react.js lost its \"use client\" directive" >&2
  exit 1
fi
# Only the server entry may import next/headers. Next.js tree-shakes unused exports,
# so the fixture build alone wouldn't notice it leaking into a browser entry. Checks
# each entry and the shared chunks it imports.
for entry in index react supabase/client supabase/proxy supabase/callback; do
  file="$dist/$entry.js"
  dir="$(dirname "$file")"
  files=("$file")
  while IFS= read -r chunk; do
    files+=("$dir/$chunk")
  done < <(grep -oE '"\.\.?/[A-Za-z0-9_./-]+\.js"' "$file" | tr -d '"' || true)
  for f in "${files[@]}"; do
    if grep -qF "next/headers" "$f"; then
      echo "error: dist/$entry.js reaches next/headers (in ${f#"$dist"/})" >&2
      exit 1
    fi
  done
done

echo "==> Fixture app (fixtures/next-app)"
# Copied outside the repo so its install can't touch the root lockfile or resolve
# anything from the root node_modules. Its own lockfile pins every dependency but
# the package under test; scripts are off because nothing in it needs them and
# the Release workflow shouldn't run third-party install scripts.
app="$work/next-app"
cp -R "$root/fixtures/next-app" "$app"
rm -rf "$app/node_modules" "$app/.next" "$app/next-env.d.ts"
cd "$app"
npm ci --ignore-scripts --no-audit --no-fund
npm install --no-save --ignore-scripts --no-audit --no-fund "$tarball"
npm run typecheck
# A client component in the fixture reads the settings through the package, so the
# browser bundle must contain the inlined URL.
export NEXT_PUBLIC_SUPABASE_URL="https://fixture-project.supabase.co"
export NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="sb_publishable_fixture"
NEXT_TELEMETRY_DISABLED=1 npm run build

echo "==> Checking the browser bundle"
if ! grep -rqF "$NEXT_PUBLIC_SUPABASE_URL" .next/static; then
  echo "error: NEXT_PUBLIC_SUPABASE_URL was not inlined into the browser bundle" >&2
  exit 1
fi

echo "Package check passed."
