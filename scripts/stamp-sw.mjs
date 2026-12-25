import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const swPath = join(process.cwd(), 'dist', 'sw.js');
if (!existsSync(swPath)) {
  console.warn('[stamp-sw] dist/sw.js not found, skipping.');
  process.exit(0);
}

const version = Date.now().toString(36);
const content = readFileSync(swPath, 'utf8');
const updated = content.replace(/__SW_CACHE_VERSION__/g, version);
writeFileSync(swPath, updated, 'utf8');
console.log(`[stamp-sw] Stamped dist/sw.js cache version: badi-darts-${version}`);
