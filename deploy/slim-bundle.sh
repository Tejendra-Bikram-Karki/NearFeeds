#!/bin/sh
# Trims a `pnpm deploy` output so the production image carries only what runs.
#   sh deploy/slim-bundle.sh app <dir>       API or worker: keeps dist, node_modules, package.json
#   sh deploy/slim-bundle.sh migrate <dir>   Migrations and seed: also drops build and test tools
# Every step removes files Node never loads at run time: source maps, type
# declarations, docs, the app's sources and tests, and the Prisma query compilers
# for databases other than PostgreSQL.
set -eu

kind="$1"
dir="$2"
cd "$dir"

if [ "$kind" = "app" ]; then
  find . -mindepth 1 -maxdepth 1 ! -name dist ! -name node_modules ! -name package.json \
    -exec rm -rf {} +
fi

if [ "$kind" = "migrate" ]; then
  # Build, lint and test tools come in as the database package's dev dependencies.
  # The Prisma CLI and tsx (which run migrations and the seed) stay.
  (
    cd node_modules/.pnpm
    rm -rf typescript@* eslint@* eslint-* @eslint* @typescript-eslint* vitest@* @vitest* \
      vite@* rollup@* @rollup* rolldown@* @rolldown* tsup@* lightningcss* @types+*
  )
fi

find node_modules -type f \( \
  -name '*.map' -o -name '*.d.ts' -o -name '*.d.mts' -o -name '*.d.cts' \
  -o -name '*.md' -o -name '*.markdown' -o -name '*.tsbuildinfo' \
  \) -delete
# Prisma ships a query compiler for every database; NearFeeds uses the small
# PostgreSQL one (compilerBuild = "small" in schema.prisma).
find node_modules -path '*@prisma*client*/runtime/query_compiler_*' \
  ! -name 'query_compiler_small_bg.postgresql.*' -delete

du -sh . | sed "s|^|$kind bundle: |"
