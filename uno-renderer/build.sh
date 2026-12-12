#!/bin/sh
# Build the original MIT-licensed Unoverse client, with only NORA's transport adapter.
set -eu
SOURCE=8e53b1e91031be71df67ded308750fdbe3819421
HERE=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
WORK=${1:?pass an empty build directory}
OUT=${2:?pass an output directory}
mkdir -p "$WORK" "$OUT"
WORK=$(CDPATH= cd -- "$WORK" && pwd)
OUT=$(CDPATH= cd -- "$OUT" && pwd)
git -C "$WORK" init -q
git -C "$WORK" remote add origin https://github.com/tanmay-tiwari-20/Unoverse.git
git -C "$WORK" fetch --depth 1 origin "$SOURCE"
git -C "$WORK" checkout -q --detach FETCH_HEAD
test "$(git -C "$WORK" rev-parse HEAD)" = "$SOURCE"
cmp "$HERE/LICENSE" "$WORK/LICENSE"
cd "$WORK/frontend"
npm ci --no-audit --no-fund
cp "$HERE/entry.tsx" src/nora-entry.tsx
cp "$HERE/transport.ts" src/hooks/useSocket.ts
cp "$HERE/must-draw.ts" src/hooks/useMustDraw.ts
cp "$HERE/build-css.cjs" nora-build-css.cjs
cp "$HERE/smoke.mjs" nora-smoke.mjs
# Highlight only actions which the signed NORA API declared legal.
node <<'NODE'
const fs = require('node:fs');
const p = 'src/components/table/PlayerHandHUD.tsx';
let s = fs.readFileSync(p, 'utf8');
const before = 'const isPlayable = isMyTurn && canPlayCard(card, topCard, wildColor, pendingDrawType, houseRules, hand.length);';
if (!s.includes(before)) throw new Error('Upstream HUD changed');
s = s.replace(before, 'const isPlayable = isMyTurn && isServerPlayable(card.id);');
s = s.replace("import { useSocket } from '../../hooks/useSocket';", "import { useSocket, isServerPlayable } from '../../hooks/useSocket';");
fs.writeFileSync(p, s);
NODE
npm exec --yes --package=esbuild@0.25.12 -- esbuild src/nora-entry.tsx --bundle --format=esm --minify --legal-comments=inline --platform=browser --target=safari16,chrome110 --define:process.env.NODE_ENV='"production"' --define:process.env.NEXT_PUBLIC_PLATFORM='"web"' --define:process.env.NEXT_PUBLIC_BACKEND_URL='""' --alias:@platform-impl=./src/lib/platform/platformImpl.web.ts --outfile="$OUT/arena.js"
node nora-build-css.cjs "$OUT/arena.css"
cp "$HERE/index.html" "$OUT/index.html"
cp "$HERE/LICENSE" "$OUT/LICENSE.txt"
printf '%s\n' "$SOURCE" > "$OUT/UPSTREAM.txt"
