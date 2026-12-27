// Gzip the assembly-generated tree stream so GitHub Pages ships ~21 MB instead of 58 MB.
// Run automatically before `npm run dev` and `npm run build`.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = process.cwd();
const src = path.join(root, 'public', 'tree.bin');
const dst = path.join(root, 'public', 'tree.bin.gz');
if (!fs.existsSync(src)) {
  if (fs.existsSync(dst)) { console.log('[pack] public/tree.bin.gz already present'); process.exit(0); }
  console.error('[pack] public/tree.bin is missing — run .\\build.ps1 first'); process.exit(1);
}
const raw = fs.readFileSync(src);
const gz = zlib.gzipSync(raw, { level: 9 });
fs.writeFileSync(dst, gz);
console.log('[pack] tree.bin ' + raw.length.toLocaleString('en-US') + ' B → tree.bin.gz ' + gz.length.toLocaleString('en-US') + ' B (' + (100 * gz.length / raw.length).toFixed(1) + '%)');
