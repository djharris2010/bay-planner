// Topobathy depth from NOAA NCEI CUDEM (Continuously Updated DEM, 1/9 arc-second, ~3 m; bathymetry + lidar
// topography, NAVD88 meters), sampled through NCEI's DEM_all ImageServer. Depths are converted to feet below MLLW
// using the nearest CO-OPS tide station that publishes both MLLW and NAVD88 datums.
import { milesBetween, round1 } from './lib.mjs';
const DEM = 'https://gis.ngdc.noaa.gov/arcgis/rest/services/DEM_mosaics/DEM_all/ImageServer';
const MDAPI = 'https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi';
const M_TO_FT = 3.28084;
export const DEM_SOURCE = { label: 'NOAA NCEI CUDEM 1/9 arc-second topobathy (DEM_all ImageServer)', url: DEM };

// Ring offsets in miles around a point: the point, then 16 compass directions at 0.025, 0.05, 0.075 and 0.1 mi
// (65 points), so a hole, ledge or channel edge between the old 8-point rings is not missed.
export const RING_MI = [0.025, 0.05, 0.075, 0.1];
export function ringPoints(lat, lng) {
  const pts = [[lat, lng]], k = 1 / 69, kx = 1 / (69 * Math.cos((lat * Math.PI) / 180));
  for (const r of RING_MI) for (let i = 0; i < 16; i++) { const a = (i * Math.PI) / 8; pts.push([+(lat + r * k * Math.cos(a)).toFixed(6), +(lng + r * kx * Math.sin(a)).toFixed(6)]); }
  return pts;
}
// NAVD88 elevations (m) at the ring -> depths in ft below MLLW. mllwRelNavd = MLLW minus NAVD88 at the station (m).
// Returns null when the point itself is not under water at MLLW or has no data.
export function depthsFromRing(zs, mllwRelNavd) {
  const dft = zs.map((z) => (z == null || !isFinite(z) ? null : round1((mllwRelNavd - z) * M_TO_FT)));
  if (dft[0] == null || dft[0] <= 0) return null;
  const wet = dft.filter((x) => x != null && x > 0);
  return { atFt: dft[0], shallowFt: Math.min(...wet), deepFt: Math.max(...wet) };
}
export async function datumStations(getJson, bounds) {
  const [[s, w], [n, e]] = bounds;
  const list = await getJson(`${MDAPI}/stations.json?type=waterlevels`);
  const inside = (list.stations || []).filter((x) => x.lat >= s - 0.2 && x.lat <= n + 0.2 && x.lng >= w - 0.2 && x.lng <= e + 0.2);
  const out = [];
  for (const st of inside) {
    try {
      const d = await getJson(`${MDAPI}/stations/${st.id}/datums.json?units=metric`);
      const m = Object.fromEntries((d.datums || []).map((x) => [x.name, x.value]));
      if (m.MLLW != null && m.NAVD88 != null) out.push({ id: st.id, name: st.name, lat: st.lat, lng: st.lng, mllwRelNavd: m.MLLW - m.NAVD88 });
    } catch { /* station without datums */ }
  }
  return out;
}
export function nearestDatum(stations, lat, lng) {
  let best = null, bd = Infinity;
  for (const s of stations) { const d = milesBetween([lat, lng], [s.lat, s.lng]); if (d < bd) { bd = d; best = s; } }
  return best ? { ...best, mi: bd } : null;
}
export async function sampleNavd(getJson, pts) {
  const g = JSON.stringify({ points: pts.map(([a, b]) => [b, a]), spatialReference: { wkid: 4326 } });
  const j = await getJson(`${DEM}/getSamples?geometry=${encodeURIComponent(g)}&geometryType=esriGeometryMultipoint&returnFirstValueOnly=true&outFields=Name&f=json`);
  const z = new Array(pts.length).fill(null);
  for (const s of j.samples || []) { const v = Number(s.value); if (s.locationId != null && isFinite(v)) z[s.locationId] = v; }
  const tile = (j.samples || []).find((s) => s.locationId === 0);
  return { z, tile: tile && tile.attributes ? tile.attributes.Name : null };
}

/* NOAA BlueTopo (Office of Coast Survey best-available bathymetry, public domain) through collector/bluetopo.py,
 * which needs python3 + rasterio. groups: [{k, pts}]. Resolves to {tileScheme, groups: {k: {z, src, measuredShare}}}. */
export const BLUETOPO_SOURCE = { label: 'NOAA BlueTopo (Office of Coast Survey, 2-16 m, measured vs interpolated per cell)', url: 'https://nauticalcharts.noaa.gov/data/bluetopo.html' };
export function bluetopoSample(groups, scriptPath, timeoutMs = 20 * 60000) {
  return new Promise((ok, fail) => {
    import('node:child_process').then(({ spawn }) => {
      const p = spawn('python3', [scriptPath], { stdio: ['pipe', 'pipe', 'pipe'] });
      let out = '', err = '';
      const timer = setTimeout(() => { p.kill('SIGKILL'); fail(new Error('timed out')); }, timeoutMs);
      p.stdout.on('data', (d) => { out += d; });
      p.stderr.on('data', (d) => { err += d; });
      p.on('error', (e) => { clearTimeout(timer); fail(e); });
      p.on('close', (code) => {
        clearTimeout(timer);
        if (err.trim()) console.warn(err.trim().split('\n').slice(-5).join('\n'));
        if (code !== 0) return fail(new Error(`exit ${code}: ${err.trim().split('\n').pop() || ''}`));
        try { ok(JSON.parse(out)); } catch (e) { fail(new Error('bad JSON: ' + e.message)); }
      });
      p.stdin.end(JSON.stringify({ points: groups }));
    }, fail);
  });
}
// Short plain-English source for a BlueTopo cell: "measured, TPWD 2016 survey" or "interpolated from 1935 NOAA soundings".
export function surveyLabel(src) {
  if (!src) return null;
  const by = src.by || '';
  const who = /Parks and Wildlife/.test(by) ? 'TPWD' : /Water Development/.test(by) ? 'TWDB' : /JALBTCX/.test(by) ? 'USACE lidar' : /USACE|Army Corps/.test(by) ? 'USACE' : /NGS/.test(by) ? 'NOAA lidar' : /NOAA|NOS/.test(by) ? 'NOAA' : by.split(' -- ')[0].slice(0, 30);
  const yr = src.year ? src.year + ' ' : '';
  return src.measured ? `measured, ${who} ${yr}survey` : `interpolated from ${yr}${who} soundings`;
}
