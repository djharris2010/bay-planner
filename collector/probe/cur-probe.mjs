const get = async (u) => { const r = await fetch(u, { headers: { 'User-Agent': 'bay-planner' } }); const t = await r.text(); try { return JSON.parse(t); } catch { return { _t: t.slice(0, 200), _s: r.status }; } };
const l = await get('https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json?type=currentpredictions&units=english');
const inb = (l.stations || []).filter((s) => s.lat > 28.3 && s.lat < 29.9 && s.lng > -96.7 && s.lng < -94.3);
console.log('current prediction stations in region:', inb.length);
for (const s of inb) console.log(` ${s.id} | ${s.name} | ${s.lat},${s.lng} | type ${s.type} | bin ${s.currbin} | depth ${s.depth}`);
for (const s of inb.slice(0, 40)) {
  const u = `https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=currents_predictions&station=${s.id}${s.currbin ? '&bin=' + s.currbin : ''}&interval=MAX_SLACK&units=english&time_zone=lst_ldt&begin_date=20261205&range=48&format=json&application=bay-planner`;
  const j = await get(u);
  const cp = j.current_predictions && j.current_predictions.cp;
  console.log(`${s.id} ${s.name}: ${cp ? cp.length + ' events, e.g. ' + JSON.stringify(cp.slice(0, 3)) : JSON.stringify(j).slice(0, 160)}`.slice(0, 500));
}
