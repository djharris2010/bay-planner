// Copy the last good OpenStreetMap answers (.cache/<region>/osm/*.json, saved by overpass.mjs) into a folder that the
// deploy pushes to the `osm-backup` branch, gzipped, so a rebuild still works when Overpass is down AND the Actions
// cache is gone (Fable review, DJ OK'd Dec 8). Adds and overwrites, never deletes: a region that lost its cache this
// run keeps last week's backup. The drop guard's last-good-candidates.json is included (it lives in the same folder).
// Usage: node collector/osm-backup.mjs [cacheRoot=.cache] [backupRoot=.osm-backup]
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';

export function packBackup(cacheRoot, backupRoot) {
  const out = { written: [], same: 0, bytes: 0 };
  if (!existsSync(cacheRoot)) return out;
  for (const region of readdirSync(cacheRoot)) {
    const dir = join(cacheRoot, region, 'osm');
    if (!existsSync(dir) || !statSync(dir).isDirectory()) continue;
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.json'))) {
      const raw = readFileSync(join(dir, f));
      try { JSON.parse(raw); } catch { continue; } // never back up a truncated file
      const dest = join(backupRoot, region, f + '.gz');
      if (existsSync(dest) && gunzipSync(readFileSync(dest)).equals(raw)) { out.same++; out.bytes += statSync(dest).size; continue; }
      mkdirSync(join(backupRoot, region), { recursive: true });
      const gz = gzipSync(raw, { level: 9 });
      if (gz.length > 90e6) { console.warn(`osm-backup: ${region}/${f} is ${(gz.length / 1e6).toFixed(0)} MB gzipped, over GitHub's file limit; skipped`); continue; }
      writeFileSync(dest, gz); out.written.push(`${region}/${f}`); out.bytes += gz.length;
    }
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = packBackup(process.argv[2] || '.cache', process.argv[3] || '.osm-backup');
  console.log(`osm-backup: ${r.written.length} written, ${r.same} unchanged, ${(r.bytes / 1e6).toFixed(1)} MB total${r.written.length ? ': ' + r.written.join(', ') : ''}`);
}
