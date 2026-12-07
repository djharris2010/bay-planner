// Shared Overpass API client. Public servers sometimes answer 502/504, rate-limit, or return an XML error page with
// HTTP 200, so try each in turn, four rounds with a growing pause.
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
export async function overpass(q, tag = 'overpass', rounds = 4) {
  let last;
  for (let round = 0; round < rounds; round++) {
    for (const url of OVERPASS) {
      try {
        const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: q }), headers: { 'User-Agent': 'bay-planner (https://github.com/djharris2010/bay-planner)' } });
        if (!r.ok) throw new Error(`HTTP ${r.status} from ${new URL(url).host}`);
        return await r.json();
      } catch (e) { last = e; console.warn(`${tag}: ${e.message}`); }
    }
    if (round < rounds - 1) await new Promise((res) => setTimeout(res, 15000 * (round + 1)));
  }
  throw last;
}
