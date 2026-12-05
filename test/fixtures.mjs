// Synthetic inputs shaped like the real NWS and CO-OPS responses. Not real forecasts.
export function nwsGridFixture(startIso = '2026-12-05T06:00:00+00:00', hours = 156) {
  const t0 = Date.parse(startIso);
  const iso = (h) => new Date(t0 + h * 3600000).toISOString().replace('.000Z', '+00:00');
  const layer = (uom, fn, step = 1) => ({ uom, values: Array.from({ length: Math.ceil(hours / step) }, (_, i) => ({ validTime: `${iso(i * step)}/PT${step}H`, value: fn(i * step) })) });
  return {
    updateTime: iso(0),
    windSpeed: layer('wmoUnit:km_h-1', (h) => (h < 60 ? 15 : 30)), // ~9.3 mph then ~18.6 mph
    windGust: layer('wmoUnit:km_h-1', () => 35),
    windDirection: layer('wmoUnit:degree_(angle)', (h) => (h < 60 ? 180 : 350)),
    temperature: layer('wmoUnit:degC', (h) => (h < 60 ? 22 : 12), 3),
    skyCover: layer('wmoUnit:percent', () => 40, 6),
    probabilityOfPrecipitation: layer('wmoUnit:percent', (h) => (h < 24 ? 60 : 10), 6),
    quantitativePrecipitation: layer('wmoUnit:mm', (h) => (h < 24 ? 2.54 : 0), 6)
  };
}

// Two highs and two lows on day 0, one high and one low on day 1.
export const hiloFixture = [
  { t: '2026-12-05 02:00', v: '1.500', type: 'H' },
  { t: '2026-12-05 08:00', v: '0.300', type: 'L' },
  { t: '2026-12-05 14:00', v: '1.200', type: 'H' },
  { t: '2026-12-05 20:00', v: '0.100', type: 'L' },
  { t: '2026-12-06 09:00', v: '1.400', type: 'H' },
  { t: '2026-12-06 21:00', v: '0.000', type: 'L' },
  { t: '2026-12-07 10:00', v: '1.300', type: 'H' }
];
