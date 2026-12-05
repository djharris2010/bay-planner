// Temporary probe (removed before PR): topobathy DEM point sampling + tide station datums.
const get = async (u) => { const r = await fetch(u, { headers: { 'User-Agent': 'bay-planner' } }); const t = await r.text(); try { return JSON.parse(t); } catch { return { _status: r.status, _text: t.slice(0, 200) }; } };
const base = 'https://gis.ngdc.noaa.gov/arcgis/rest/services';
const folder = await get(`${base}/DEM_mosaics?f=json`);
console.log('DEM_mosaics services:', JSON.stringify((folder.services || []).map((s) => s.name + ':' + s.type)), folder._text || '');
const pts = [[29.19, -94.99, 'West Bay mid'], [29.23, -94.95, 'reef edge'], [29.083, -95.118, 'San Luis Pass'], [28.6, -96.1, 'Matagorda Bay'], [29.36, -94.83, 'ship channel']];
for (const svc of (folder.services || []).filter((s) => s.type === 'ImageServer').map((s) => s.name)) {
  const info = await get(`${base}/${svc}/ImageServer?f=json`);
  console.log(`\n## ${svc}: bands ${info.bandCount} pixel ${info.pixelSizeX} wkid ${info.spatialReference && info.spatialReference.wkid} desc ${(info.description || '').replace(/<[^>]+>/g, '').slice(0, 200)}`);
  for (const [lat, lng, n] of pts) {
    const g = JSON.stringify({ x: lng, y: lat, spatialReference: { wkid: 4326 } });
    const j = await get(`${base}/${svc}/ImageServer/identify?geometry=${encodeURIComponent(g)}&geometryType=esriGeometryPoint&returnGeometry=false&returnCatalogItems=true&f=json`);
    const cat = j.catalogItems && j.catalogItems.features ? j.catalogItems.features.slice(0, 3).map((f) => f.attributes.Name || f.attributes.name || JSON.stringify(f.attributes).slice(0, 120)) : null;
    console.log(`- ${n}: value ${j.value} ${j.error ? JSON.stringify(j.error).slice(0, 150) : ''} catalog ${JSON.stringify(cat)}`.slice(0, 400));
  }
  const mp = JSON.stringify({ points: pts.map(([a, b]) => [b, a]), spatialReference: { wkid: 4326 } });
  const s = await get(`${base}/${svc}/ImageServer/getSamples?geometry=${encodeURIComponent(mp)}&geometryType=esriGeometryMultipoint&returnFirstValueOnly=true&f=json`);
  console.log(`  getSamples: ${s.samples ? s.samples.map((x) => x.value).join(', ') : JSON.stringify(s).slice(0, 200)}`);
}
for (const st of ['8771450', '8771341', '8771013', '8771972', '8772440', '8773146', '8773767', '8771486']) {
  const d = await get(`https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations/${st}/datums.json?units=metric`);
  const m = Object.fromEntries((d.datums || []).map((x) => [x.name, x.value]));
  console.log(`datums ${st}: MLLW ${m.MLLW} NAVD88 ${m.NAVD88} MSL ${m.MSL} ${d._text || ''}`);
}
