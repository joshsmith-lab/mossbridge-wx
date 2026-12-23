/**
 * Shared upstream fixtures and static server for the Playwright harnesses.
 *
 * tools/shots.mjs reviews the generated copy; tools/scene.mjs reviews the scene
 * and its motion. Both need the same mocked Open-Meteo / NOAA / weather.gov
 * shapes, so they live here rather than being written twice and drifting.
 *
 * Everything is written in local time. Run the harnesses with
 * TZ=America/New_York or the page and the fixture disagree about what time it
 * is and every sun, scene and golden-hour check is wrong.
 */
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { STORMS, stormAlerts, stormProducts, stormWssi } from "./storm-fixtures.mjs";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const MIME = { ".html": "text/html", ".js": "application/javascript", ".json": "application/json", ".png": "image/png" };

/** Serves the repo root, plus /f/*.woff2 out of PORCH_FONT_DIR when it is set. */
export function serve(port, fontDir = "") {
  const server = createServer((req, res) => {
    let p = req.url.split("?")[0];
    if (p === "/") p = "/index.html";
    if (p.startsWith("/f/") && fontDir) {
      const f = path.join(fontDir, path.basename(p));
      if (existsSync(f)) { res.writeHead(200, { "Content-Type": "font/woff2" }); return res.end(readFileSync(f)); }
    }
    const f = path.join(ROOT, p);
    if (!existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "text/plain" });
    res.end(readFileSync(f));
  });
  return new Promise((r) => server.listen(port, () => r(server)));
}

export const FONT_CSS = (port) =>
  `@font-face{font-family:"Bricolage Grotesque";src:url(http://localhost:${port}/f/bricolage.woff2) format("woff2-variations");font-weight:200 800;font-display:block}` +
  `@font-face{font-family:"Spline Sans Mono";src:url(http://localhost:${port}/f/spline.woff2) format("woff2-variations");font-weight:300 700;font-display:block}`;

const pad = (n) => String(n).padStart(2, "0");
/**
 * Open-Meteo returns naive local times for the place being asked about, so a fixture for
 * Denver has to be written on Denver's clock even when the harness itself runs in Eastern.
 * Without this the Denver scenes were fed Eastern sunrise and sunset, which is how a
 * mid-August Denver morning came out reading 8:12am.
 */
const partsIn = (d, tz) => {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, hour12: false,
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  return Object.fromEntries(f.formatToParts(d).filter((x) => x.type !== "literal").map((x) => [x.type, x.value]));
};
export const iso = (d, tz) => {
  if (!tz) return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const p = partsIn(d, tz);
  return `${p.year}-${p.month}-${p.day}T${p.hour === "24" ? "00" : p.hour}:${p.minute}`;
};
export const day = (d, tz) => {
  if (!tz) return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const p = partsIn(d, tz);
  return `${p.year}-${p.month}-${p.day}`;
};

/**
 * Eight days of plausible hourly and daily data shaped like the Open-Meteo response. The app
 * asks for eight so next Sunday is there on a Sunday (weekSpan in index.html). Hourly runs the
 * full eight too: day 8's high and low are read off its own 24 hours, and an empty slice turns
 * them into -Infinity and Infinity.
 */
export const DAYS = 8;
/** Which clock each location's forecast is written on, mirroring LOCS in index.html. */
export const LOC_TZ = { mb: "America/New_York", sp: "America/New_York", den: "America/Denver", bft: "America/New_York" };

/* Early-August sun for each place, so a Shady Spring scenario does not print Porters Neck's
   sunrise over a ridge whose sun is drawn from its own sky. A scenario can still set its own. */
const SUN = { mb: ["06:32", "20:14"], sp: ["06:28", "20:32"], den: ["06:02", "20:05"] };

/* The app asks for the day before too (past_days=1), for yesterday's high in the headline. A scenario with a
   `yesterday` gets the answer the way Open-Meteo gives it: a day on the front of every daily and hourly run */
export function withYesterday(f, o) {
  if (o.yesterday == null || !f.daily) return f;
  const back = (t) => { const d = new Date(t.slice(0, 10) + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10) + t.slice(10); };
  const daily = Object.fromEntries(Object.entries(f.daily).map(([k, v]) => [k, Array.isArray(v) ? [typeof v[0] === "string" ? back(v[0]) : k === "temperature_2m_max" ? o.yesterday : v[0], ...v] : v]));
  const n = f.hourly.time.filter((t) => t.slice(0, 10) === f.hourly.time[0].slice(0, 10)).length;
  const hourly = Object.fromEntries(Object.entries(f.hourly).map(([k, v]) => [k, Array.isArray(v) ? [...v.slice(0, n).map((x) => (k === "time" ? back(x) : x)), ...v] : v]));
  return { ...f, daily, hourly };
}
export function forecast(now, o, tz, loc = "mb") {
  /* a scenario can hand over a real Open-Meteo answer whole (tools/beaufort/fixtures/), with the
     reading it says stands for now */
  if (o.forecast) return o.current ? { ...o.forecast, current: { ...o.forecast.current, ...o.current } } : o.forecast;
  // midnight on the location's clock, not the harness's
  const start = new Date(now);
  if (tz) { const p = partsIn(now, tz); start.setTime(now.getTime() - (+p.hour % 24) * 3600e3 - (+p.minute) * 60e3); }
  else start.setHours(0, 0, 0, 0);
  const time = [], temp = [], apparent = [], pop = [], code = [], wind = [], dir = [], gust = [], uv = [];
  const feelDelta = Number(o.feels) - Number(o.nowTemp);
  /* The day is a sine around baseTemp, but the scenario's current reading is what the header
     shows, and a curve that ignores it put a 7° cliff into the first hour of the chart. Lean
     the hours around now toward the reading, fading out over six hours either side. */
  const nowI = Math.floor((now.getTime() - start.getTime()) / 3600e3);
  const sine = (i) => o.baseTemp + Math.sin((((i % 24) - 5) / 24) * 2 * Math.PI) * 9;
  const lean = Number.isFinite(Number(o.nowTemp)) ? Number(o.nowTemp) - sine(nowI) : 0;
  for (let i = 0; i < 24 * DAYS; i++) {
    const t = new Date(start.getTime() + i * 3600e3), hr = t.getHours();
    const diurnal = Math.sin(((hr - 5) / 24) * 2 * Math.PI);
    time.push(iso(t, tz));
    const temperature = Math.round(o.baseTemp + diurnal * 9 + lean * Math.max(0, 1 - Math.abs(i - nowI) / 6));
    // A shaped day keeps the hourly curve and its computed daily high/low in agreement.
    temp.push(o.tempCurve ? o.tempCurve(i, hr, temperature) : temperature);
    /* Heat index and wind chill fade toward the gentler end of the daily cycle. The exact
       curve is less important than giving the touch explorer a plausible changing signal. */
    apparent.push(Math.round(temp[i] + feelDelta * (.3 + .7 * Math.max(0, diurnal))));
    pop.push(Math.max(0, Math.round(o.popCurve(i, hr))));
    const frozen = [56, 57, 66, 67, 71, 73, 75, 77, 85, 86].includes(o.code);
    /* A wet hour used to be flattened to plain rain showers even in a thunderstorm
       scenario, so the hourly run said 80 while the current conditions said 95. Open-Meteo
       does not do that, and the app reads the hourly run to decide whether there is thunder
       in the picture, so the fixture has to stop lying about it. `hourlyCode` lets a
       scenario say something different is coming in the hours ahead, which is the ordinary
       coastal case: rain in the cell now, thunderstorms two hours out. */
    const thunder = [95, 96, 99].includes(o.code);
    const wetCode = thunder ? o.code : 80;
    code.push(frozen ? o.code : o.hourlyCode?.(i, hr) ?? (pop[i] >= 55 ? wetCode : pop[i] >= 35 ? 3 : o.code));
    const w = Math.round(6 + Math.abs(diurnal) * o.windAmp);
    wind.push(o.windCurve ? o.windCurve(i, hr, w) : w);
    /* where the wind comes from, as Open-Meteo gives it: the scenario's own direction all run long
       unless `dirCurve` turns it hour by hour */
    dir.push(((Math.round(o.dirCurve ? o.dirCurve(i, hr) : (Number(o.nowDir) || 0)) % 360) + 360) % 360);
    /* the diurnal gust is 10 at five o'clock whatever the wind, so a day that blows through needs
       its own: `gustCurve` reshapes the run hour by hour, the way tempCurve does the temperature */
    const g = Math.round(10 + Math.abs(diurnal) * o.gustAmp);
    gust.push(o.gustCurve ? o.gustCurve(i, hr, g) : g);
    uv.push(Math.max(0, +(Math.max(0, diurnal) * o.uvMax).toFixed(1)));
  }
  const dtime = [], dmax = [], dmin = [], dcode = [], dpop = [], dsun = [], dset = [], duv = [], dwmax = [];
  for (let d0 = 0; d0 < DAYS; d0++) {
    const d = new Date(start.getTime() + d0 * 864e5);
    const sl = temp.slice(d0 * 24, (d0 + 1) * 24), pl = pop.slice(d0 * 24, (d0 + 1) * 24), cl = code.slice(d0 * 24, (d0 + 1) * 24);
    dtime.push(day(d, tz)); dmax.push(Math.max(...sl)); dmin.push(Math.min(...sl));
    dcode.push(Math.max(...cl)); dpop.push(Math.max(...pl));
    dsun.push(`${day(d, tz)}T${o.sunrise || (SUN[loc] || SUN.mb)[0]}`); dset.push(`${day(d, tz)}T${o.sunset || (SUN[loc] || SUN.mb)[1]}`);
    duv.push(o.uvMax); dwmax.push(18);
  }
  if (o.dailyPop) o.dailyPop(dpop, dcode);
  /* the hourly sine repeats one day eight times, which draws a flat week; a scenario can shape it */
  if (o.dailyTemps) o.dailyTemps(dmax, dmin, dcode);
  return {
    current: {
      time: iso(now, tz), interval: 900, temperature_2m: o.nowTemp, relative_humidity_2m: o.rh,
      apparent_temperature: o.feels, is_day: o.isDay, weather_code: o.code, cloud_cover: o.cloud,
      wind_speed_10m: o.nowWind, wind_direction_10m: o.nowDir, wind_gusts_10m: o.nowGust, uv_index: o.nowUv,
    },
    hourly: { time, temperature_2m: temp, apparent_temperature: apparent, precipitation_probability: pop, weather_code: code, wind_speed_10m: wind, wind_direction_10m: dir, wind_gusts_10m: gust, uv_index: uv },
    daily: { time: dtime, weather_code: dcode, temperature_2m_max: dmax, temperature_2m_min: dmin, sunrise: dsun, sunset: dset, precipitation_probability_max: dpop, wind_speed_10m_max: dwmax, uv_index_max: duv },
    minutely_15: o.nowcast
      ? { time: Array.from({ length: 12 }, (_, i) => iso(new Date(now.getTime() + i * 9e5), tz)), precipitation: [0, 0, 0, 0.2, 0.6, 0.9, 0.4, 0.1, 0, 0, 0, 0] }
      : null,
  };
}

/**
 * Semidiurnal highs and lows shaped like the NOAA predictions response.
 * `phase` shifts the first extreme so a scenario can choose whether the water
 * is on its way in or on its way out right now.
 */
export function tides(now, phase = 0, table = null) {
  /* a station's real table (NOAA's hilo predictions for the year, lst_ldt), cut to what the page
     asks for: from yesterday, 96 hours */
  if (table) {
    const from = new Date(now); from.setDate(from.getDate() - 1); from.setHours(0, 0, 0, 0);
    const to = from.getTime() + 96 * 3600e3;
    return { predictions: table.filter((p) => { const t = new Date(p.t.replace(" ", "T")).getTime(); return t >= from.getTime() && t <= to; }) };
  }
  const preds = [], t0 = new Date(now); t0.setHours(1, 12, 0, 0);
  t0.setTime(t0.getTime() + phase * 3600e3);
  for (let i = 0; i < 10; i++) {
    const t = new Date(t0.getTime() + i * 6.2 * 3600e3);
    preds.push({ t: `${day(t)} ${pad(t.getHours())}:${pad(t.getMinutes())}`, v: i % 2 ? "0.4" : "4.3", type: i % 2 ? "L" : "H" });
  }
  return { predictions: preds };
}

/**
 * Two days of hourly seas shaped like the Open-Meteo marine response, on the location's clock.
 * `wave` is today's height (null is a run with no reading in it) and `waveNext` tomorrow's.
 */
export function marine(now, o, tz) {
  const start = new Date(now), p = partsIn(now, tz);
  start.setTime(now.getTime() - (+p.hour % 24) * 3600e3 - (+p.minute) * 60e3);
  const w0 = "wave" in o ? o.wave : 2.4, w1 = "waveNext" in o ? o.waveNext : w0, time = [], wave = [];
  for (let i = 0; i < 48; i++) { time.push(iso(new Date(start.getTime() + i * 3600e3), tz)); wave.push(i < 24 ? w0 : w1); }
  return { hourly: { time, wave_height: wave } };
}

/**
 * NOAA CO-OPS answers for the tide station: the hi/lo table the chart draws, and the water that
 * is there (the latest water temperature, the last hour of the six-minute gauge and the table's
 * six-minute marks it is read against). `waterTemp` null is a station with no thermometer
 * reading, and `surge` is how far the gauge runs off the table (0 puts no tag beside the boat).
 */
export function coops(url, now, o, tidePhase = 0) {
  const q = new URL(url).searchParams, product = q.get("product");
  if (product === "predictions" && q.get("interval") === "hilo") return tides(now, tidePhase, o.tideTable);
  const stamp = (d) => `${day(d)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const last = new Date(now); last.setMinutes(last.getMinutes() - (last.getMinutes() % 6) - 6, 0, 0);
  const marks = Array.from({ length: 11 }, (_, i) => new Date(last.getTime() - (10 - i) * 6 * 6e4));
  const table = (d) => (2 + Math.sin(d.getTime() / 7.1e6)).toFixed(3);
  if (product === "water_temperature")
    return o.waterTemp === null ? { error: { message: "No data was found." } } : { data: [{ t: stamp(last), v: String(o.waterTemp ?? 77.0), f: "0,0,0" }] };
  if (product === "water_level")
    return { data: marks.map((d) => ({ t: stamp(d), v: (+table(d) + (o.surge || 0)).toFixed(3), s: "0.05", f: "1,0,0,0", q: "p" })) };
  if (product === "predictions") return { predictions: marks.map((d) => ({ t: stamp(d), v: table(d) })) };
  return { error: { message: "unknown product" } };
}

/**
 * SECOORA's ERDDAP for the Masonboro Inlet buoy (41110): its water temperature every half hour, in
 * Celsius at UTC instants, the way the server writes it. `buoyTemp` is the reading in Fahrenheit
 * (as `waterTemp` is) and `buoyAge` how many minutes old the latest one is, to the minute, with the
 * ones before it every half hour (the real buoy posts each about half an hour after it reads, so
 * its newest is 30 to 60 minutes old). A scenario that does not
 * ask for the buoy gets one that last read three hours ago, too old to say, so it shows exactly what
 * it showed before there was a buoy and still checks that an old reading is not said. `buoyTemp:
 * null` is a buoy with nothing in the day asked for, which the server answers with a 404.
 */
export function erddap(now, o) {
  if (o.buoyTemp === null) return null;
  const temp = o.buoyTemp ?? 70, age = o.buoyTemp == null ? 180 : o.buoyAge ?? 4;
  const last = Math.floor((now.getTime() - age * 6e4) / 6e4) * 6e4, c = (temp - 32) * 5 / 9;
  const rows = [3, 2, 1, 0].map((k) => [new Date(last - k * 18e5).toISOString().replace(".000Z", "Z"), +c.toFixed(1), o.buoyQc ?? 1]);
  return { table: { columnNames: ["time", "sea_water_temperature", "sea_water_temperature_qc_agg"],
    columnTypes: ["String", "double", "int"], columnUnits: ["UTC", "degree_Celsius", null], rows } };
}

export const SEVERE = (now) => [{
  properties: {
    event: "Severe Thunderstorm Warning", severity: "Severe",
    ends: new Date(now.getTime() + 45 * 6e4).toISOString(), expires: null,
    description: "The National Weather Service in Wilmington has issued a Severe Thunderstorm Warning.\n\n* WHAT...Sixty mph wind gusts and quarter size hail.\n\n* WHERE...Porters Neck and northeastern New Hanover County.\n\n* WHEN...Until 515 PM EDT.\n\n* IMPACTS...Expect damage to roofs, siding, and trees.",
    instruction: "Move to an interior room on the lowest floor of a building.",
  },
}];

/**
 * Point every upstream at a fixture and shift the page clock onto `now`.
 *
 * The clock is shifted rather than frozen: the scene runs off real `new Date()`
 * and solar position, not the API timestamps, and freezing it would also stop
 * every CSS animation we are here to look at.
 */
export async function stage(page, { now, loc, o, tidePhase = 0, fontDir = "", port }) {
  /* a storm scenario (tools/storm-fixtures.mjs) answers the Weather Service's alerts and the hurricane
     centers' advisories with its real products; without one, nothing here changes */
  const storm = o.storm == null ? null : typeof o.storm === "string" ? STORMS[o.storm] : o.storm;
  if (o.storm != null && !storm) throw new Error(`no storm fixture called ${o.storm}`);
  await page.addInitScript((cfg) => {
    try { localStorage.setItem("mbwx-loc", cfg.id); } catch {}
    const off = cfg.t - Date.now(), RD = Date;
    const F = function (...a) { return a.length ? new RD(...a) : new RD(RD.now() + off); };
    F.now = () => RD.now() + off; F.parse = RD.parse; F.UTC = RD.UTC; F.prototype = RD.prototype;
    window.Date = F;
  }, { id: loc, t: now.getTime() });

  // Regex, not a **host** glob. Playwright 1.55 does not match that glob, so the
  // harness was painting the live forecast and calling it the fixture.
  if (fontDir) {
    await page.route(/fonts\.googleapis\.com/, (r) => r.fulfill({ contentType: "text/css", body: FONT_CSS(port) }));
    await page.route(/fonts\.gstatic\.com/, (r) => r.abort());
  }
  await page.route(/api\.open-meteo\.com/, (r) => r.fulfill({ json: withYesterday(forecast(now, o, LOC_TZ[loc], loc), o) }));
  // two days of seas, because after dark the boat's sentence speaks for tomorrow
  await page.route(/marine-api\.open-meteo\.com/, (r) => r.fulfill({ json: marine(now, o, LOC_TZ[loc]) }));
  await page.route(/tidesandcurrents\.noaa\.gov/, (r) => r.fulfill({ json: coops(r.request().url(), now, o, tidePhase) }));
  await page.route(/erddap\.secoora\.org/, (r) => { const j = erddap(now, o);
    return j ? r.fulfill({ json: j }) : r.fulfill({ status: 404, contentType: "text/plain", body: 'Error {\n    code=404;\n    message="Not Found: Your query produced no matching results.";\n}\n' }); });
  /* a marine zone's alerts (Beaufort asks AMZ362, the coastal waters off it, for its advisories) are the
     scenario's `marineAlerts`, and none without them */
  await page.route(/api\.weather\.gov\/alerts/, (r) => r.fulfill({ json: { features: /[?&]zone=AMZ\d+/.test(r.request().url()) ? (o.marineAlerts ? o.marineAlerts(now) : [])
    : storm ? stormAlerts(storm, r.request().url()) : o.code >= 95 ? SEVERE(now) : [] } }));
  await page.route(/api\.weather\.gov\/products/, (r) => {
    if (!storm) return r.fulfill({ json: { "@graph": [] } });
    const j = stormProducts(storm, r.request().url());
    return j ? r.fulfill({ json: j }) : r.fulfill({ status: 404, json: { title: "Not Found", status: 404 } });
  });
  /* WPC's Winter Storm Severity Index, which the farm asks for while a Winter Storm Warning stands: the
     scenario's answer, else the farm's real one outside winter, no features */
  await page.route(/mapservices\.weather\.noaa\.gov/, (r) => r.fulfill({ json: stormWssi(storm) }));
}
