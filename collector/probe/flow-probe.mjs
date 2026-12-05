// Temporary probe: USGS river discharge endpoints and gauge ids for the five rivers.
const get = async (u) => { const r = await fetch(u, { headers: { 'User-Agent': 'bay-planner' } }); const t = await r.text(); try { return { s: r.status, j: JSON.parse(t) }; } catch { return { s: r.status, t: t.slice(0, 200) }; } };
const sites = ['08066500', '08067000', '08067500', '08069000', '08070200', '08068000', '08072050', '08116650', '08114000', '08117500', '08162000', '08162500', '08162501'];
for (const v of ['v0', 'v1']) {
  const r = await get(`https://api.waterdata.usgs.gov/ogcapi/${v}/collections?f=json`);
  console.log(v, r.s, r.j ? (r.j.collections || []).map((c) => c.id).join(',') : r.t);
}
for (const id of sites) {
  for (const v of ['v0', 'v1']) {
    const r = await get(`https://api.waterdata.usgs.gov/ogcapi/${v}/collections/latest-continuous/items?monitoring_location_id=USGS-${id}&parameter_code=00060&f=json`);
    const f = r.j && r.j.features && r.j.features[0];
    console.log(`${v} ${id}: ${r.s} ${f ? JSON.stringify(f.properties).slice(0, 300) : (r.t || JSON.stringify(r.j).slice(0, 200))}`);
  }
  const m = await get(`https://api.waterdata.usgs.gov/ogcapi/v0/collections/monitoring-locations/items/USGS-${id}?f=json`);
  console.log(`   name: ${m.j && m.j.properties ? m.j.properties.monitoring_location_name : m.s}; ${m.j && m.j.geometry ? JSON.stringify(m.j.geometry.coordinates) : ''}`);
  const o = await get(`https://waterservices.usgs.gov/nwis/iv/?format=json&sites=${id}&parameterCd=00060&period=P1D`);
  const ts = o.j && o.j.value && o.j.value.timeSeries && o.j.value.timeSeries[0];
  console.log(`   old iv: ${o.s} ${ts ? ts.sourceInfo.siteName + ' last ' + JSON.stringify(ts.values[0].value.slice(-1)) : (o.t || '').slice(0, 80)}`);
}
const c = await get(`https://api.waterdata.usgs.gov/ogcapi/v0/collections/continuous/items?monitoring_location_id=USGS-08066500&parameter_code=00060&time=P2D&limit=5&f=json`);
console.log('continuous sample', c.s, c.j ? JSON.stringify((c.j.features || []).slice(0, 2).map((f) => f.properties)).slice(0, 500) : c.t, 'numberMatched', c.j && c.j.numberMatched);
