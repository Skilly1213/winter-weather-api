#!/usr/bin/env node
// 8-day winter outlook for US cities using NWS gridpoint model data (NBM blend) + active winter alerts.
// Usage: node winter.js                 -> all default cities + national alerts
//        node winter.js 44.98,-93.27    -> one lat,lon
//        node winter.js --alerts        -> only active winter alerts nationwide
const UA = { "User-Agent": "nws-winter-outlook (cli)", Accept: "application/geo+json" };
const CITIES = [
  ["Seattle, WA",47.61,-122.33],["Denver, CO",39.74,-104.99],["Salt Lake City, UT",40.76,-111.89],
  ["Minneapolis, MN",44.98,-93.27],["Chicago, IL",41.88,-87.63],["Detroit, MI",42.33,-83.05],
  ["Buffalo, NY",42.89,-78.88],["New York, NY",40.71,-74.01],["Boston, MA",42.36,-71.06],
  ["Burlington, VT",44.48,-73.21],["Fargo, ND",46.88,-96.79],["Anchorage, AK",61.22,-149.9],
  ["Kansas City, MO",39.1,-94.58],["Atlanta, GA",33.75,-84.39],["Dallas, TX",32.78,-96.8]];
const WINTER = /winter|snow|blizzard|ice|freez|frost|cold|chill|lake effect|sleet/i;

async function get(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    const r = await fetch(url, { headers: UA });
    if (r.ok) return r.json();
    if (i === tries - 1) throw new Error(`${r.status} ${url}`);
    await new Promise(s => setTimeout(s, 1500));
  }
}
// Expand NWS "validTime" (e.g. 2026-12-05T18:00:00+00:00/PT6H) into per-day buckets
function dur(iso) { const m = iso.match(/P(?:(\d+)D)?(?:T(?:(\d+)H)?)?/); return ((+m[1]||0)*24 + (+m[2]||0)); }
function byDay(layer, mode) {
  const out = {};
  for (const v of layer?.values ?? []) {
    if (v.value == null) continue;
    const [start, d] = v.validTime.split("/"); const hrs = Math.max(dur(d), 1);
    for (let h = 0; h < hrs; h++) {
      const day = new Date(Date.parse(start) + h * 3600e3).toISOString().slice(0, 10);
      const val = mode === "sum" ? v.value / hrs : v.value;
      out[day] = out[day] == null ? val : mode === "sum" ? out[day] + val
        : mode === "min" ? Math.min(out[day], val) : Math.max(out[day], val);
    }
  }
  return out;
}
const F = c => c == null ? "  -- " : `${Math.round(c * 9 / 5 + 32)}°F`.padStart(5);
const IN = mm => mm == null || mm < 0.5 ? "  -  " : `${(mm / 25.4).toFixed(1)}"`.padStart(5);
const MPH = k => k == null ? " -- " : `${Math.round(k * 0.621)}`.padStart(4);

async function outlook(name, lat, lon) {
  const pt = await get(`https://api.weather.gov/points/${lat},${lon}`);
  const g = (await get(pt.properties.forecastGridData)).properties;
  const hi = byDay(g.maxTemperature, "max"), lo = byDay(g.minTemperature, "min");
  const snow = byDay(g.snowfallAmount, "sum"), ice = byDay(g.iceAccumulation, "sum");
  const chill = byDay(g.windChill, "min"), gust = byDay(g.windGust, "max"), pop = byDay(g.probabilityOfPrecipitation, "max");
  const days = Object.keys({ ...hi, ...lo, ...snow }).sort().slice(0, 8);
  console.log(`\n=== ${name || `${lat},${lon}`}  (NWS ${pt.properties.gridId} ${pt.properties.gridX},${pt.properties.gridY}) ===`);
  console.log("Date        Hi     Lo    Chill  PoP  Snow   Ice   Gust  Flag");
  for (const d of days) {
    const flags = [];
    if ((snow[d] ?? 0) >= 152) flags.push("HEAVY SNOW"); else if ((snow[d] ?? 0) >= 25) flags.push("snow");
    if ((ice[d] ?? 0) >= 6) flags.push("ICE");
    if ((chill[d] ?? 99) <= -28.9) flags.push("DANGEROUS CHILL");
    if ((gust[d] ?? 0) >= 56 && (snow[d] ?? 0) >= 25) flags.push("BLOWING SNOW");
    console.log(`${d}  ${F(hi[d])}  ${F(lo[d])}  ${F(chill[d])}  ${String(Math.round(pop[d] ?? 0)).padStart(3)}% ${IN(snow[d])}  ${IN(ice[d])}  ${MPH(gust[d])}  ${flags.join(", ")}`);
  }
  if (days.length < 8) console.log(`(NWS model data covers ${days.length} days here)`);
}

async function alerts() {
  const a = await get("https://api.weather.gov/alerts/active?status=actual&message_type=alert,update");
  const w = a.features.filter(f => WINTER.test(f.properties.event));
  const by = {};
  for (const f of w) (by[f.properties.event] ??= new Set()).add((f.properties.areaDesc || "").split(";")[0].trim());
  console.log(`\n### Active winter alerts nationwide: ${w.length} ###`);
  for (const [ev, areas] of Object.entries(by).sort((x, y) => y[1].size - x[1].size))
    console.log(`- ${ev} (${areas.size}): ${[...areas].slice(0, 6).join("; ")}${areas.size > 6 ? " ..." : ""}`);
}

const arg = process.argv[2];
if (arg === "--serve") {
  // Background mode: refresh every 30 min, save latest.json, serve http://localhost:3000/api/winter
  const { createServer } = await import("node:http");
  const { writeFileSync } = await import("node:fs");
  let latest = { status: "loading" };
  const refresh = async () => {
    try {
      const a = await get("https://api.weather.gov/alerts/active?status=actual&message_type=alert,update");
      const alertsList = a.features.filter(f => WINTER.test(f.properties.event)).map(f => ({ event: f.properties.event, area: f.properties.areaDesc }));
      const outlooks = [];
      for (const [n, la, lo] of CITIES) {
        try {
          const pt = await get(`https://api.weather.gov/points/${la},${lo}`);
          const g = (await get(pt.properties.forecastGridData)).properties;
          const hi = byDay(g.maxTemperature, "max"), low = byDay(g.minTemperature, "min"), sn = byDay(g.snowfallAmount, "sum"), ic = byDay(g.iceAccumulation, "sum"), ch = byDay(g.windChill, "min");
          const c2f = c => c == null ? null : Math.round(c * 9 / 5 + 32), mm = v => Math.round((v ?? 0) / 25.4 * 10) / 10;
          outlooks.push({ name: n, days: Object.keys(hi).sort().slice(0, 8).map(d => ({ date: d, highF: c2f(hi[d]), lowF: c2f(low[d]), windChillF: c2f(ch[d]), snowIn: mm(sn[d]), iceIn: mm(ic[d]) })) });
        } catch { /* skip city this round */ }
      }
      latest = { generated: new Date().toISOString(), alertCount: alertsList.length, alerts: alertsList, outlooks };
      writeFileSync("latest.json", JSON.stringify(latest, null, 2));
      console.log(`[${new Date().toLocaleString()}] updated: ${alertsList.length} winter alerts, ${outlooks.length} cities`);
    } catch (e) { console.log(`[${new Date().toLocaleString()}] update failed: ${e.message}`); }
  };
  const port = Number(process.env.PORT) || 3000;
  createServer((req, res) => { res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }); res.end(JSON.stringify(latest)); })
    .listen(port, () => console.log(`Running. Open http://localhost:${port}/api/winter  (Ctrl+C to stop)`));
  await refresh(); setInterval(refresh, 30 * 60e3);
} else try {
  if (arg === "--alerts") await alerts();
  else if (arg && /^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/.test(arg)) { const [la, lo] = arg.split(","); await outlook(null, +la, +lo); }
  else {
    await alerts();
    for (const [n, la, lo] of CITIES) await outlook(n, la, lo).catch(e => console.log(`\n${n}: unavailable (${e.message})`));
  }
  console.log("\nSource: National Weather Service api.weather.gov gridpoint model data (NBM). Not an official forecast product.");
} catch (e) { console.error("Error:", e.message); process.exit(1); }
