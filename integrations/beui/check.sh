#!/usr/bin/env bash
# Run from the workspace root. All third-party source stays in the disposable host.
set -euo pipefail
sdk=$PWD
example=$sdk/integrations/beui
mkdir -p dist
host=$(mktemp -d "$sdk/dist/beui-XXXXXXXX")
mkdir -p "$host/src" "$host/build"
for name in genui-core genui-react; do
  (cd "$sdk/packages/$name" && npm pack --ignore-scripts --silent --pack-destination "$host")
done
cd "$host"
cp "$example/components.json" "$example/tsconfig.json" .
cat > package.json <<'JSON'
{
  "name": "genui-beui-host",
  "private": true,
  "type": "module",
  "dependencies": { "react": "^19.2.0", "react-dom": "^19.2.0", "tailwindcss": "4" },
  "devDependencies": { "@types/react": "^19.2.0", "@types/react-dom": "^19.2.0" }
}
JSON
printf '@import "tailwindcss";\n@import "@yitom/genui-react/theme.css";\n' > src/index.css
# npm resolves React's Core dependency from the local tarball even before this minor is published.
npm install --ignore-scripts --no-audit --no-fund ./yitom-genui-*.tgz
bunx --bun shadcn add @beui/bookshelf @beui/star-rating -y
npm ls @yitom/genui-core @yitom/genui-react
cp "$example"/*.ts "$example"/*.tsx src/
cp "$example/index.html" build/
"$sdk/node_modules/.bin/tsc" -p tsconfig.json
"$sdk/node_modules/.bin/tailwindcss" -i src/index.css -o build/styles.css --minify
bun build src/main.tsx --outdir build --target browser --splitting --production --chunk-naming '[name]-[hash].[ext]'
node "$example/check-browser.mjs" "$host/build"
printf 'Demo directory: %s/build\n' "$host"
