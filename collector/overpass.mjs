// Shared Overpass API client. Public servers sometimes answer 502/504 or rate-limit, so try each in turn, twice.
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
export async function overpass(q, tag = 'overpass') {
  let last;
  for (let round = 0; round < 2; round++) {
    for (const url of OVERPASS) {
      try {
        const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: q }), headers: { 'User-Agent': 'bay-planner (https://github.com/djharris2010/bay-planner)' } });
        if (!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(url).host}`);
        return await r.json();
      } catch (e) { last = e; console.warn(`${tag}: ${e.message}`); }
    }
    await new Promise((res) => setTimeout(res, 10000));
  }
  throw last;
}
