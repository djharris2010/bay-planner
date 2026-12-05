// Temporary probe (removed before PR): which NOAA ENC and OSM layers can give flounder structure in the planner's region.
const ENC = 'https://encdirect.noaa.gov/arcgis/rest/services/encdirect';
const B = { s: 28.3, w: -96.7, n: 29.8, e: -94.4 }; // planner region approx
const get = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(r.status + ' ' + u); return r.json(); };
const env = `${B.w},${B.s},${B.e},${B.n}`;
for (const svc of ['enc_harbour', 'enc_approach', 'enc_coastal']) {
  const j = await get(`${ENC}/${svc}/MapServer?f=json`);
  const want = (j.layers || []).filter((l) => /seabed|dredged|fairway|channel|navigation_line|recommended_track|sea_area|bottom|unsurveyed|deep_water/i.test(l.name));
  console.log(`\n## ${svc}: ${j.layers.length} layers; matches: ${want.map((l) => l.id + ':' + l.name).join(', ')}`);
  for (const l of want) {
    try {
      const q = new URLSearchParams({ geometry: env, geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', returnCountOnly: 'true', f: 'json' });
      const c = await get(`${ENC}/${svc}/MapServer/${l.id}/query?${q}`);
      const q2 = new URLSearchParams({ geometry: env, geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: '*', returnGeometry: 'false', resultRecordCount: '3', f: 'json' });
      const s = await get(`${ENC}/${svc}/MapServer/${l.id}/query?${q2}`);
      console.log(`- ${l.id} ${l.name}: count ${c.count}; geom ${s.geometryType}; sample ${JSON.stringify((s.features || []).slice(0, 2).map((f) => Object.fromEntries(Object.entries(f.attributes).filter(([k, v]) => v != null && v !== '' && !/^(OBJECTID|Shape|FID|LNAM|DSNM|RCID|PRIM|GRUP|AGEN|FIDN|FIDS|SORDAT|SORIND|CSCALE|cell_name|INFORM|NINFOM|TXTDSC|NTXTDS|SCAMIN|SCAMAX|RECDAT|RECIND|VERDAT)/i.test(k)))))}`.slice(0, 900));
    } catch (e) { console.log(`- ${l.id} ${l.name}: ERROR ${e.message}`); }
  }
}
// OSM waterways that reach the bays (drain / bayou / creek mouths)
const q = `[out:json][timeout:120];way["waterway"~"^(river|stream|canal|drain|tidal_channel)$"](${B.s},${B.w},${B.n},${B.e});out tags 2000;`;
for (const ep of ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter']) {
  try {
    const r = await fetch(ep, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    const j = await r.json(); const by = {};
    j.elements.forEach((e) => { const k = e.tags.waterway; by[k] = (by[k] || 0) + 1; });
    console.log(`\n## OSM waterways: ${j.elements.length}`, JSON.stringify(by), 'named sample:', j.elements.filter((e) => e.tags.name).slice(0, 12).map((e) => e.tags.name + '/' + e.tags.waterway).join('; '));
    break;
  } catch (e) { console.log('overpass', ep, e.message); }
}
