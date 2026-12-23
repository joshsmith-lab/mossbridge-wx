/**
 * Copy and layout review for Porch Weather.
 *
 * Renders index.html across a spread of scenarios with mocked upstream data and
 * a shifted clock, writes screenshots to tools/shots/, and prints the copy the
 * app generated so wording changes are reviewable as text.
 *
 * For the scene and its motion, use tools/scene.mjs instead.
 *
 *   npm i playwright && npx playwright install chromium
 *   TZ=America/New_York node tools/shots.mjs
 *
 * Run it with TZ=America/New_York. The mocked data is written in local time, so
 * under any other zone the page and the fixture disagree about what time it is
 * and every sun, scene and golden-hour check is wrong.
 *
 * Set PORCH_FONT_DIR to a folder holding bricolage.woff2 and spline.woff2 when
 * Google Fonts is unreachable. Without the real faces the type metrics are wrong
 * and alignment work is misleading.
 */
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { serve, stage } from "./fixtures.mjs";
import { STORMS } from "./storm-fixtures.mjs";
/* a short-fuse warning as the API sends one, for the storm cases that put one under Florence */
const FUSE = (event, k, ends, endZ, description, instruction) => ({ properties: { id: `urn:fixture:${k}.180913`, event,
  severity: k === "TO.W" ? "Extreme" : "Severe", certainty: "Observed", urgency: "Immediate", sent: "2018-09-13T11:40:00-04:00", onset: "2018-09-13T11:40:00-04:00",
  ends, expires: ends, description, instruction, parameters: { VTEC: [`/O.NEW.KILM.${k}.0031.180913T1540Z-${endZ}/`], AWIPSidentifier: [k === "TO.W" ? "TORILM" : "FFWILM"] } } });
const FLO_LANES = /^WIND gusts to 105 mph · at the beach 115 \| RAIN more than two feet \| SURGE 2–4 ft( above ground)? · at the beach 6–9 ft \| TORNADOES a few possible$/;

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "shots");
const FONT_DIR = process.env.PORCH_FONT_DIR || "";
const PORT = Number(process.env.PORCH_PORT || 8799);
const ONLY = process.argv.slice(2);

let chromium;
try {
  ({ chromium } = await import("playwright"));
} catch {
  console.error("playwright is not installed.\n  npm i playwright && npx playwright install chromium");
  process.exit(1);
}

const CASES = [
  { name: "01-day-porters-neck", loc: "mb", when: "2026-08-02T14:20:00",
    o: { baseTemp: 86, nowTemp: 93, feels: 101, rh: 66, isDay: 1, code: 1, cloud: 22, nowWind: 9, nowDir: 214, nowGust: 16, nowUv: 8.4, uvMax: 9, windAmp: 9, gustAmp: 14,
      popCurve: (i, hr) => (i >= 38 && i <= 44 ? 55 : hr > 14 && hr < 20 ? 22 : 5),
      dailyPop: (p) => { p[1] = 35; p[2] = 72; p[3] = 40; p[4] = 25; p[5] = 20; p[6] = 15; } } },
  /* the day, then yesterday (Josh's wording, December 23 2026), on the source's own answer with the day before in
     front: the week, the hours and the high all still start at today */
  { name: "98-than-yesterday-farm", loc: "sp", when: "2026-12-23T07:30:00",
    o: { yesterday: 53, baseTemp: 48, nowTemp: 47, feels: 41, rh: 80, isDay: 1, code: 3, cloud: 95, nowWind: 20, nowDir: 133, nowGust: 37, nowUv: 0, uvMax: 1, windAmp: 6, gustAmp: 6, sunrise: "07:36", sunset: "17:09",
      tempCurve: (i, hr, t) => (i < 24 ? Math.min(57, t) : t), gustCurve: () => 38, popCurve: (i, hr) => (i >= 11 && i <= 19 ? 80 : 12), dailyPop: (p) => p.fill(20) },
    expect: { headline: "Windy all day, rain by late morning. A little warmer than yesterday." } },
  { name: "99-than-yesterday-coast", loc: "mb", when: "2026-12-16T09:10:00",
    o: { yesterday: 64, baseTemp: 45, nowTemp: 42, feels: 38, rh: 50, isDay: 1, code: 0, cloud: 5, nowWind: 8, nowDir: 330, nowGust: 14, nowUv: 1, uvMax: 3, windAmp: 4, gustAmp: 6, sunrise: "07:11", sunset: "17:03",
      popCurve: () => 3, dailyPop: (p) => p.fill(5) },
    expect: { headline: "Sunny. 14° cooler than yesterday." } },
  { name: "02-night-porters-neck", loc: "mb", when: "2026-08-02T23:10:00",
    o: { baseTemp: 80, nowTemp: 78, feels: 82, rh: 84, isDay: 0, code: 2, cloud: 48, nowWind: 5, nowDir: 38, nowGust: 9, nowUv: 0, uvMax: 9, windAmp: 6, gustAmp: 9,
      popCurve: () => 8, dailyPop: (p) => p.fill(20) } },
  { name: "03-storm-porters-neck", loc: "mb", when: "2026-08-02T16:45:00",
    o: { baseTemp: 84, nowTemp: 81, feels: 88, rh: 88, isDay: 1, code: 95, cloud: 96, nowWind: 17, nowDir: 250, nowGust: 34, nowUv: 1.2, uvMax: 8, windAmp: 14, gustAmp: 26, nowcast: true,
      popCurve: (i, hr) => (hr >= 14 && hr <= 21 ? 78 : 20),
      dailyPop: (p) => { p[0] = 85; p[1] = 65; p[2] = 45; } },
    // thunder reported now is thunder in the now pill
    expect: { xp: { hourly: /^now 81° feels 88° thunder \d+%/ } } },
  { name: "04-morning-shady-spring", loc: "sp", when: "2026-08-02T09:05:00",
    o: { baseTemp: 70, nowTemp: 71, feels: 71, rh: 72, isDay: 1, code: 2, cloud: 55, nowWind: 7, nowDir: 305, nowGust: 12, nowUv: 4.1, uvMax: 7, windAmp: 7, gustAmp: 11,
      popCurve: (i, hr) => (hr >= 15 && hr <= 19 ? 30 : 8),
      dailyPop: (p) => { p.fill(25); p[3] = 45; } } },
  { name: "05-dusk-shady-spring", loc: "sp", when: "2026-08-02T19:58:00",
    o: { baseTemp: 70, nowTemp: 72, feels: 72, rh: 74, isDay: 1, code: 1, cloud: 18, nowWind: 5, nowDir: 290, nowGust: 9, nowUv: 0.4, uvMax: 7, windAmp: 6, gustAmp: 10,
      popCurve: () => 6, dailyPop: (p) => p.fill(15) } },
  { name: "06-dusk-porters-neck", loc: "mb", when: "2026-08-02T19:58:00",
    o: { baseTemp: 84, nowTemp: 86, feels: 92, rh: 70, isDay: 1, code: 1, cloud: 20, nowWind: 8, nowDir: 200, nowGust: 14, nowUv: 0.5, uvMax: 9, windAmp: 8, gustAmp: 13,
      popCurve: () => 10, dailyPop: (p) => p.fill(20) } },
  // a fine farm afternoon: nothing to plan around, so the card is the bite line and nothing else
  { name: "07-fine-afternoon-shady-spring", loc: "sp", when: "2026-08-02T15:10:00",
    o: { baseTemp: 72, nowTemp: 78, feels: 78, rh: 52, isDay: 1, code: 1, cloud: 12, nowWind: 6, nowDir: 280, nowGust: 11, nowUv: 6.2, uvMax: 8, windAmp: 6, gustAmp: 10,
      popCurve: () => 5, dailyPop: (p) => p.fill(10) } },
  // a washout at the coast: the headline carries it, and the water section says only the water
  { name: "08-washout-porters-neck", loc: "mb", when: "2026-08-02T13:40:00",
    o: { baseTemp: 84, nowTemp: 88, feels: 97, rh: 80, isDay: 1, code: 3, cloud: 85, nowWind: 14, nowDir: 210, nowGust: 26, nowUv: 3.1, uvMax: 8, windAmp: 12, gustAmp: 22,
      popCurve: (i, hr) => (hr >= 13 && hr <= 20 ? 80 : 15),
      dailyPop: (p) => { p[0] = 85; p[1] = 20; } } },
  // after midnight, "Tonight" means the hours still left before this morning's sunrise
  { name: "09-after-midnight-porters-neck", loc: "mb", when: "2026-08-02T01:15:00",
    o: { baseTemp: 80, nowTemp: 76, feels: 79, rh: 88, isDay: 0, code: 1, cloud: 20, nowWind: 4, nowDir: 35, nowGust: 7, nowUv: 0, uvMax: 9, windAmp: 5, gustAmp: 8,
      popCurve: () => 3, dailyPop: (p) => p.fill(10) } },
  // and the water two feet over the tide table, the way it ran on September 27 2026
  { name: "13-shoulder-season-porters-neck", loc: "mb", when: "2026-09-28T14:40:00",
    note: "UV peaks at 4: the mild sentence, no schedule — a moderate day must not read like July",
    o: { baseTemp: 72, nowTemp: 76, feels: 78, rh: 60, isDay: 1, code: 1, cloud: 24, nowWind: 8, nowDir: 40, nowGust: 13, nowUv: 3.8, uvMax: 4.2,
      windAmp: 7, gustAmp: 11, sunrise: "07:04", sunset: "18:59", surge: 1.9,
      popCurve: () => 8, dailyPop: (p) => p.fill(12) },
    expect: { say: null, tide: /^77° · seas ~2 ft$/, level: "Running 2 ft above the tide table.", marine: 1,
      xp: { tide: /^now ~\d+\.\d ft$/, tideHour: / by the table$/ } } },
  // the week as lines: a late-September swing from a cool snap to a warm run
  { name: "14-week-porters-neck", loc: "mb", when: "2026-09-24T17:10:00",
    o: { baseTemp: 66, nowTemp: 68, feels: 68, rh: 70, isDay: 1, code: 3, cloud: 70, nowWind: 15, nowDir: 5, nowGust: 30, nowUv: .6, uvMax: 6,
      windAmp: 8, gustAmp: 14, sunrise: "07:02", sunset: "19:06",
      popCurve: () => 4, dailyPop: (p) => p.splice(0, 8, 20, 4, 1, 0, 1, 6, 5, 10),
      dailyTemps: (hi, lo, c) => { hi.splice(0, 8, 70, 67, 80, 82, 82, 84, 85, 83); lo.splice(0, 8, 63, 57, 53, 59, 61, 68, 72, 70); c.splice(0, 8, 61, 3, 2, 1, 2, 3, 3, 2); } },
    // with the boat season switched on: gusting 30 at five is the evening you are in, never tomorrow's
    boat: true, expect: { sayTitle: "The boat", say: "Too windy for the boat.", sayCls: "no", tide: /^77° · seas ~2 ft$/ } },
  // a wet, stormy week: three-digit heat, 100% odds, a storm and a washout next to dry days.
  // A Sunday, so it is also the eight-column week: next Saturday and Sunday are days 7 and 8
  { name: "15-wet-week-shady-spring", loc: "sp", when: "2026-08-02T12:20:00",
    o: { baseTemp: 84, nowTemp: 90, feels: 97, rh: 70, isDay: 1, code: 2, cloud: 40, nowWind: 6, nowDir: 250, nowGust: 12, nowUv: 8, uvMax: 9,
      windAmp: 6, gustAmp: 10, popCurve: () => 10, dailyPop: (p) => p.splice(0, 8, 35, 85, 100, 45, 10, 0, 65, 20),
      dailyTemps: (hi, lo, c) => { hi.splice(0, 8, 96, 101, 88, 84, 83, 86, 90, 87); lo.splice(0, 8, 74, 76, 71, 66, 64, 66, 70, 68); c.splice(0, 8, 2, 95, 63, 80, 1, 0, 81, 2); } },
    expect: { cols: 8, weekend: ["Sat", "Sun"], moon: true, say: null, fish: true, xp: { week: /^Mon 8\/3 101° \/ 76° thunder 85%$/ } } },
  // a Saturday with the boat season switched on: the weekend is today and tomorrow, so the note
  // names only Sunday, and the water is an easy day in words
  { name: "16-saturday-porters-neck", loc: "mb", when: "2026-09-26T10:30:00",
    o: { baseTemp: 74, nowTemp: 75, feels: 75, rh: 58, isDay: 1, code: 1, cloud: 18, nowWind: 7, nowDir: 60, nowGust: 12, nowUv: 4.6, uvMax: 5.8,
      windAmp: 7, gustAmp: 10, sunrise: "07:03", sunset: "19:02", popCurve: () => 6, dailyPop: (p) => p.splice(0, 7, 8, 45, 20, 10, 5, 10, 15),
      dailyTemps: (hi, lo, c) => { hi.splice(0, 7, 79, 81, 77, 75, 78, 80, 82); lo.splice(0, 7, 64, 67, 62, 58, 60, 63, 65); c.splice(0, 7, 1, 80, 3, 2, 1, 2, 2); } },
    boat: true, expect: { cols: 7, weekend: ["Today", "Sun"], note: /^Sun \d+° 45% rain$/, sayTitle: "The boat", say: "Easy out there.", sayCls: "go",
      tide: /^77° · seas ~2 ft$/ } },
  // a Saturday in mid-November: no boat sentence, and the seas and the water are read all the same
  { name: "17-off-season-saturday-porters-neck", loc: "mb", when: "2026-11-14T11:15:00",
    o: { baseTemp: 58, nowTemp: 61, feels: 61, rh: 55, isDay: 1, code: 2, cloud: 35, nowWind: 9, nowDir: 330, nowGust: 15, nowUv: 2.9, uvMax: 3.2,
      windAmp: 7, gustAmp: 10, sunrise: "06:48", sunset: "17:09", waterTemp: 63.1, buoyTemp: 59, popCurve: () => 5, dailyPop: (p) => p.fill(10),
      dailyTemps: (hi, lo, c) => { hi.splice(0, 7, 62, 60, 58, 62, 65, 61, 57); lo.splice(0, 7, 46, 43, 40, 44, 49, 45, 39); } },
    // The station's thermometer is in, so it is said and the buoy's 59° is not.
    // The sun sentence stays neutral at the coast. The 3.1 still to come crosses into moderate,
    // so its ring stays even when the live reading is still below 3.
    expect: { cols: 7, weekend: ["Today", "Sun"], say: null, tide: /^63° · seas ~2 ft$/, level: null, marine: 1,
      sun: "Strongest sun noon to 1 p.m.", uvBar: /^UV 2\.9 now, low, peaking at 3\.1 around noon\.$/ } },
  // a cold, clear January morning on the coast: the headline owns the cold, the water section says
  // only the water, and the sun card steps aside. The station's thermometer is down and the buoy has
  // nothing either: no water temperature at all
  { name: "18-january-porters-neck", loc: "mb", when: "2027-01-14T08:40:00",
    o: { baseTemp: 32, nowTemp: 28, feels: 20, rh: 58, isDay: 1, code: 0, cloud: 4, nowWind: 11, nowDir: 340, nowGust: 19, nowUv: 0.6, uvMax: 2.4,
      windAmp: 7, gustAmp: 10, sunrise: "07:22", sunset: "17:25", waterTemp: null, popCurve: () => 3, dailyPop: (p) => p.fill(5),
      dailyTemps: (hi, lo, c) => { hi.splice(1, 6, 44, 51, 55, 47, 40, 36); lo.splice(1, 6, 26, 33, 39, 31, 25, 21); c.splice(1, 6, 1, 2, 3, 3, 1, 0); } },
    expect: { say: null, tide: /^seas ~2 ft$/, sun: "(steps aside)", marine: 1, xp: { year: /^Jan 57° \/ 36° rain 3\.8 in$/ } } },
  // October 10 2026: the station's thermometer went quiet on August 12, so the Masonboro Inlet
  // buoy's is said in its place, the same size beside the seas (Josh: "a data point I always want")
  { name: "18b-buoy-water-porters-neck", loc: "mb", when: "2026-10-10T10:00:00",
    o: { baseTemp: 74, nowTemp: 75, feels: 75, rh: 70, isDay: 1, code: 2, cloud: 45, nowWind: 12, nowDir: 60, nowGust: 20, nowUv: 3.4, uvMax: 5.1,
      windAmp: 7, gustAmp: 10, sunrise: "07:12", sunset: "18:43", waterTemp: null, buoyTemp: 76.3, buoyAge: 34, popCurve: () => 8, dailyPop: (p) => p.fill(10) },
    expect: { tide: /^76° · seas ~2 ft$/ } },
  // and the buoy's last reading an hour and forty minutes old, past its hour and a half, with the
  // station quiet: no water temperature rather than an old one
  { name: "18c-buoy-stale-porters-neck", loc: "mb", when: "2026-10-10T10:00:00",
    o: { baseTemp: 74, nowTemp: 75, feels: 75, rh: 70, isDay: 1, code: 2, cloud: 45, nowWind: 12, nowDir: 60, nowGust: 20, nowUv: 3.4, uvMax: 5.1,
      windAmp: 7, gustAmp: 10, sunrise: "07:12", sunset: "18:43", waterTemp: null, buoyTemp: 76.3, buoyAge: 100, popCurve: () => 8, dailyPop: (p) => p.fill(10) },
    expect: { tide: /^seas ~2 ft$/ } },
  // the boat season on, with the marine run answering but carrying no seas: never green, and said once
  { name: "19-no-seas-porters-neck", loc: "mb", when: "2026-09-15T10:10:00",
    o: { baseTemp: 76, nowTemp: 77, feels: 78, rh: 62, isDay: 1, code: 1, cloud: 20, nowWind: 6, nowDir: 190, nowGust: 10, nowUv: 5.2, uvMax: 6.4,
      windAmp: 6, gustAmp: 8, sunrise: "06:56", sunset: "19:21", wave: null, popCurve: () => 6, dailyPop: (p) => p.fill(10),
      dailyTemps: (hi, lo, c) => { hi.splice(1, 6, 83, 84, 81, 79, 82, 84); lo.splice(1, 6, 68, 70, 67, 64, 66, 69); c.splice(1, 6, 1, 2, 2, 1, 1, 2); } },
    boat: true, expect: { sayTitle: "The boat", say: "Seas unavailable.", sayCls: "caution", tide: /^77°$/ } },
  // the gauge two feet over the table half an hour before the 1:36p high: the skiff rides the curve
  // with "+2 ft" beside it, and the high's time steps over both
  { name: "21-surge-at-high-porters-neck", loc: "mb", when: "2026-09-27T13:05:00",
    o: { baseTemp: 74, nowTemp: 78, feels: 78, rh: 70, isDay: 1, code: 3, cloud: 70, nowWind: 14, nowDir: 45, nowGust: 22, nowUv: 3, uvMax: 5,
      windAmp: 9, gustAmp: 13, sunrise: "07:04", sunset: "18:59", surge: 2.1, popCurve: () => 10, dailyPop: (p) => p.fill(15) },
    expect: { level: "Running 2 ft above the tide table.", tide: /^77° · seas ~2 ft$/, xp: { tide: /^now ~\d+\.\d ft$/, tideHour: / by the table$/ } } },
  // a winter northwester blowing the water out a foot and a half under the table at the 7:24a low:
  // the skiff stays on the curve at the low and "−1.5 ft" keeps off the bed and the line
  { name: "22-blown-out-low-porters-neck", loc: "mb", when: "2027-01-14T07:10:00",
    o: { baseTemp: 36, nowTemp: 33, feels: 24, rh: 55, isDay: 1, code: 0, cloud: 5, nowWind: 16, nowDir: 320, nowGust: 28, nowUv: 0.2, uvMax: 2.4,
      windAmp: 8, gustAmp: 12, sunrise: "07:22", sunset: "17:25", surge: -1.6, waterTemp: 48, popCurve: () => 3, dailyPop: (p) => p.fill(5) },
    expect: { level: "Running 1.5 ft below the tide table.", tide: /^48° · seas ~2 ft$/, xp: { tide: /^now ~−?\d+\.\d ft$/, tideHour: / by the table$/ } } },
  // the water two feet over the table at the 7:24a low, the September 27 case the level exists for:
  // stamped beside the bow the tag sat on the rising flank, so it is placed where the line is not
  { name: "23-surge-at-low-porters-neck", loc: "mb", when: "2027-01-14T07:24:00",
    o: { baseTemp: 44, nowTemp: 46, feels: 41, rh: 80, isDay: 1, code: 3, cloud: 80, nowWind: 18, nowDir: 60, nowGust: 26, nowUv: 0.2, uvMax: 2.4,
      windAmp: 8, gustAmp: 12, sunrise: "07:22", sunset: "17:25", surge: 2.1, waterTemp: 50, popCurve: () => 12, dailyPop: (p) => p.fill(15) },
    expect: { level: "Running 2 ft above the tide table." } },
  // a northeaster blowing the water out a foot under the table at the 1:36p high, where the tag sat
  // on the falling flank
  { name: "25-blown-out-high-porters-neck", loc: "mb", when: "2026-09-27T13:36:00",
    o: { baseTemp: 70, nowTemp: 72, feels: 72, rh: 60, isDay: 1, code: 2, cloud: 40, nowWind: 16, nowDir: 330, nowGust: 26, nowUv: 3.5, uvMax: 5,
      windAmp: 9, gustAmp: 13, sunrise: "07:04", sunset: "18:59", surge: -1, popCurve: () => 4, dailyPop: (p) => p.fill(5) },
    expect: { level: "Running 1 ft below the tide table." } },
  // the water half a foot under the table an hour before the 7:48p low: the boat sits close to the
  // bed, and the tag goes beside it, never on it or on the line
  { name: "27-under-the-table-near-low-porters-neck", loc: "mb", when: "2026-09-27T18:46:00",
    o: { baseTemp: 76, nowTemp: 74, feels: 74, rh: 70, isDay: 1, code: 2, cloud: 35, nowWind: 12, nowDir: 330, nowGust: 20, nowUv: 0.3, uvMax: 6,
      windAmp: 6, gustAmp: 9, sunrise: "07:03", sunset: "19:07", surge: -0.5, waterTemp: 76, popCurve: () => 5, dailyPop: (p) => p.fill(10) } },
  // the water two feet over the table on the 1:36p high, and 54 minutes before it: the tag over the
  // boat sat right under the chart's top, so the high's time was printed on it and the explorer's
  // pill rose into the title. No tag goes higher than a high's time needs over it
  { name: "91-over-the-table-at-the-high-porters-neck", loc: "mb", when: "2026-09-27T13:36:00",
    o: { baseTemp: 74, nowTemp: 78, feels: 78, rh: 70, isDay: 1, code: 3, cloud: 70, nowWind: 14, nowDir: 45, nowGust: 22, nowUv: 3, uvMax: 5,
      windAmp: 9, gustAmp: 13, sunrise: "07:04", sunset: "18:59", popCurve: () => 10, dailyPop: (p) => p.fill(15), surge: 2.1 },
    expect: { level: "Running 2 ft above the tide table." } },
  { name: "92-over-the-table-before-the-high-porters-neck", loc: "mb", when: "2026-09-27T12:42:00",
    o: { baseTemp: 74, nowTemp: 78, feels: 78, rh: 70, isDay: 1, code: 3, cloud: 70, nowWind: 14, nowDir: 45, nowGust: 22, nowUv: 3, uvMax: 5,
      windAmp: 9, gustAmp: 13, sunrise: "07:04", sunset: "18:59", popCurve: () => 10, dailyPop: (p) => p.fill(15), surge: 2.1 },
    expect: { level: "Running 2 ft above the tide table." } },
  // two and a half hours past the high, a seven-character tag (+0.5 ft, −2.5 ft) at 320: every row
  // beside and under the boat is crossed by one flank or the other, so the search reaches rows over it
  { name: "93-half-over-falling-porters-neck", loc: "mb", when: "2026-09-27T16:06:00",
    o: { baseTemp: 74, nowTemp: 78, feels: 78, rh: 70, isDay: 1, code: 3, cloud: 70, nowWind: 14, nowDir: 45, nowGust: 22, nowUv: 3, uvMax: 5,
      windAmp: 9, gustAmp: 13, sunrise: "07:04", sunset: "18:59", popCurve: () => 10, dailyPop: (p) => p.fill(15), surge: 0.6 },
    expect: { level: "Running half a foot above the tide table." } },
  { name: "94-blown-out-falling-porters-neck", loc: "mb", when: "2026-09-27T16:06:00",
    o: { baseTemp: 74, nowTemp: 78, feels: 78, rh: 70, isDay: 1, code: 3, cloud: 70, nowWind: 14, nowDir: 45, nowGust: 22, nowUv: 3, uvMax: 5,
      windAmp: 9, gustAmp: 13, sunrise: "07:04", sunset: "18:59", popCurve: () => 10, dailyPop: (p) => p.fill(15), surge: -2.6 },
    expect: { level: "Running 2.5 ft below the tide table." } },
  // a wet weekend of one kind, 40% and 100%: the noun is said once, so at 320 the note stays on the
  // title's line
  { name: "26-wet-weekend-porters-neck", loc: "mb", when: "2026-08-06T14:20:00",
    o: { baseTemp: 84, nowTemp: 88, feels: 95, rh: 70, isDay: 1, code: 2, cloud: 40, nowWind: 9, nowDir: 200, nowGust: 16, nowUv: 7, uvMax: 9,
      windAmp: 6, gustAmp: 9, sunrise: "06:25", sunset: "20:08", popCurve: () => 10,
      dailyPop: (p, c) => { p.fill(10); p[2] = 40; p[3] = 100; c[2] = 80; c[3] = 63; },
      dailyTemps: (hi) => { hi.splice(2, 2, 100, 101); } },
    expect: { note: /^Sat 100° 40% · Sun 101° 100% rain$/ } },
  // a wet weekend of two kinds at the farm, rain then snow: both nouns are said, and at 320 the
  // note still stays on the title's line
  { name: "28-rain-then-snow-weekend-shady-spring", loc: "sp", when: "2027-01-15T12:20:00",
    o: { baseTemp: 38, nowTemp: 41, feels: 36, rh: 70, isDay: 1, code: 3, cloud: 80, nowWind: 8, nowDir: 250, nowGust: 14, nowUv: 1.5, uvMax: 2,
      windAmp: 5, gustAmp: 8, sunrise: "07:30", sunset: "17:25", popCurve: () => 10,
      dailyPop: (p, c) => { p.fill(10); p[1] = 60; p[2] = 100; c[1] = 63; c[2] = 73; },
      dailyTemps: (hi, lo) => { hi.splice(1, 2, 44, 34); lo.splice(1, 2, 33, 24); } },
    expect: { note: /^Sat 44° 60% rain · Sun 34° 100% snow$/ } },
  // a cold October morning at the farm: the card speaks for the morning rounds, in amber, over the bite times
  { name: "20-cold-morning-shady-spring", loc: "sp", when: "2026-10-22T07:40:00",
    o: { baseTemp: 44, nowTemp: 31, feels: 27, rh: 80, isDay: 1, code: 0, cloud: 5, nowWind: 4, nowDir: 320, nowGust: 8, nowUv: 0.2, uvMax: 3.5,
      windAmp: 5, gustAmp: 8, sunrise: "07:32", sunset: "18:40", popCurve: () => 3, dailyPop: (p) => p.fill(5),
      dailyTemps: (hi, lo, c) => { hi.splice(0, 8, 53, 58, 61, 57, 55, 60, 63, 59); lo.splice(0, 8, 29, 33, 38, 41, 35, 34, 39, 42); c.splice(0, 8, 0, 1, 2, 3, 3, 2, 1, 2); } },
    expect: { moon: true, sayTitle: "Piddling", say: "Cold one. Bundle up for the morning rounds.", sayCls: "caution", fish: true, year: /^The year · Shady Spring \/ \d+° cooler this week$/,
      xp: { year: /^Oct 64° \/ 44° rain 2\.7 in snow 1 in$/ } } },
  // a gale through the day and night at the farm (Josh, October 10 2026: "where did my fishing times
  // go?"): every fishing time goes for the wind, the pond's surface is choppy under the moon, and the
  // note beside the title says why, after the phase where both fit and alone where they do not
  { name: "29-gale-shady-spring", loc: "sp", when: "2026-10-10T12:30:00",
    o: { baseTemp: 61, nowTemp: 63, feels: 63, rh: 60, isDay: 1, code: 3, cloud: 80, nowWind: 24, nowDir: 290, nowGust: 41, nowUv: 2.2, uvMax: 3,
      windAmp: 8, gustAmp: 7, sunrise: "07:28", sunset: "18:51", popCurve: () => 5, dailyPop: (p) => p.fill(10),
      gustCurve: (i) => 32 + ((i * 7) % 20) },
    expect: { moon: true, fish: false, moonNote: /^(new moon · )?too windy$/, moonSaid: /none clear, too windy\.$/, chop: 2, sayTitle: "Piddling", sayCls: "no" } },
  // and a fine farm morning: every fishing time keeps its fish resting in the pond, the water is
  // flat in a calm, and the note is the phase alone
  { name: "30-calm-fishing-shady-spring", loc: "sp", when: "2026-10-07T10:20:00",
    o: { baseTemp: 61, nowTemp: 65, feels: 65, rh: 55, isDay: 1, code: 1, cloud: 15, nowWind: 4, nowDir: 240, nowGust: 7, nowUv: 3, uvMax: 4,
      windAmp: 1, gustAmp: 2, sunrise: "07:25", sunset: "18:55", popCurve: () => 5, dailyPop: (p) => p.fill(10) },
    expect: { moon: true, fish: true, moonNote: /^waning crescent$/, chop: 0, say: null } },
  // rain before dawn and a dry day after it: TODAY in the week is the rest of today, its sky and its odds
  // (November 26 2026 at Porters Neck: a heavy rain cloud and 89% under TODAY at 10:30 beside "Sunny, then cloudy.")
  { name: "31-after-the-rain-porters-neck", loc: "mb", when: "2026-11-26T10:30:00",
    o: { baseTemp: 58, nowTemp: 60, feels: 60, rh: 70, isDay: 1, code: 1, cloud: 20, nowWind: 9, nowDir: 300, nowGust: 16, nowUv: 2.2, uvMax: 3,
      windAmp: 7, gustAmp: 10, sunrise: "06:52", sunset: "17:03",
      popCurve: (i) => (i < 6 ? 89 : i < 24 ? 3 : 6), hourlyCode: (i, hr) => (i < 6 ? 65 : i < 24 ? (hr < 13 ? 1 : 3) : 1) },
    expect: { today: /^Today, Thursday, November 26\. Partly cloudy\. High \d+, low \d+\. 3 percent chance of rain\.$/ } },
  // and the same morning with the rain still to come that afternoon: the cloud and its odds stay
  { name: "32-rain-to-come-porters-neck", loc: "mb", when: "2026-11-26T10:30:00",
    o: { baseTemp: 58, nowTemp: 60, feels: 60, rh: 70, isDay: 1, code: 3, cloud: 80, nowWind: 9, nowDir: 300, nowGust: 16, nowUv: 1.2, uvMax: 3,
      windAmp: 7, gustAmp: 10, sunrise: "06:52", sunset: "17:03",
      popCurve: (i) => (i < 6 ? 89 : i >= 14 && i < 18 ? 70 : i < 24 ? 10 : 6), hourlyCode: (i) => (i < 6 ? 65 : i >= 14 && i < 18 ? 61 : 3) },
    expect: { today: /^Today, Thursday, November 26\. Light rain\. High \d+, low \d+\. 70 percent chance of rain\.$/ } },
  // October copy previews: ordinary afternoons and evenings that look ahead to a real change.
  // The temperature callback shapes the hourly run and its daily highs together.
  { name: "words-day-porters-neck", loc: "mb", when: "2026-10-10T14:20:00",
    o: { baseTemp: 68, nowTemp: 76, feels: 76, rh: 52, isDay: 1, code: 1, cloud: 18,
      nowWind: 5, nowDir: 40, nowGust: 9, nowUv: 3.4, uvMax: 4.8, windAmp: 3, gustAmp: 4,
      sunrise: "07:13", sunset: "18:44", popCurve: () => 5, dailyPop: (p) => p.fill(5) } },
  { name: "words-night-porters-neck", loc: "mb", when: "2026-10-10T20:40:00",
    o: { baseTemp: 68, nowTemp: 64, feels: 64, rh: 66, isDay: 0, code: 0, cloud: 8,
      nowWind: 4, nowDir: 40, nowGust: 8, nowUv: 0, uvMax: 4.8, windAmp: 3, gustAmp: 4,
      sunrise: "07:13", sunset: "18:44", popCurve: () => 5, dailyPop: (p) => p.fill(5),
      tempCurve: (i, hr, t) => t - (i >= 24 ? 7 : 0) } },
  { name: "words-day-shady-spring", loc: "sp", when: "2026-10-10T14:20:00",
    o: { baseTemp: 66, nowTemp: 74, feels: 74, rh: 50, isDay: 1, code: 1, cloud: 16,
      nowWind: 5, nowDir: 285, nowGust: 9, nowUv: 3.1, uvMax: 4.4, windAmp: 3, gustAmp: 4,
      sunrise: "07:25", sunset: "18:54", popCurve: () => 5, dailyPop: (p) => p.fill(5) } },
  { name: "words-night-shady-spring", loc: "sp", when: "2026-10-10T20:40:00",
    o: { baseTemp: 60, nowTemp: 56, feels: 56, rh: 65, isDay: 0, code: 0, cloud: 8,
      nowWind: 4, nowDir: 285, nowGust: 8, nowUv: 0, uvMax: 4.4, windAmp: 3, gustAmp: 4,
      sunrise: "07:25", sunset: "18:54", popCurve: () => 5, dailyPop: (p) => p.fill(5),
      tempCurve: (i, hr, t) => t + (i >= 24 ? 7 : 0) } },
  /* The storm card (October 10 2026), on tools/storm-fixtures.mjs's real products. The bar is high: a
     day like October 10 2026 at Wilmington, a Flood Watch credited to tropical moisture and a Coastal
     Flood Advisory with Isaias 329 miles off, shows nothing about the storm, and Erin a Category 4 far
     out shows nothing either. Under a storm the headline is the storm's, the cards under it say only
     what to do, nothing is green, and the card names its warnings and what to do in the Weather
     Service's words. A named storm with nothing major here is one quiet line */
  ...[
    ["florence-coast", { stormTier: "storm", stormTitle: "Hurricane Florence", stormNote: "Category 2 · 145 mi ESE", headline: "Hurricane Florence is closest Friday morning.",
      stormWarns: "Hurricane Warning · Storm Surge Warning", stormSay: /^Now is the time to shelter from life-threatening wind\./, stormAsOf: "Weather Service 10:55 am · advisory 57 10:44 am",
      strip: /^Hurricane Warning · \+2 more$/, tonight: "Down to 71° tonight.", tonightCls: null, say: null, stormLegends: ["hurricane force", "high tides"], stormFades: 1, stormLanes: FLO_LANES }],
    /* every number on Debby's card is the beach zone's, and is said as the beach's */
    ["debby-flood-coast", { stormTier: "storm", stormTitle: "Tropical Storm Debby", headline: "Tropical Storm Debby is closest Thursday morning.",
      stormWarns: "Tropical Storm Warning at the beach", stormSay: /^Heed any flood watches and warnings\./, stormAsOf: "Weather Service 10:58 am · advisory 21 10:55 am",
      strip: /^Flood Watch · until 8:00 am Fri$/, tonightCls: null,
      stormLanes: /^RAIN (at the )?beach 4–8 inches \| SURGE (at the )?beach 1–3 ft( above ground)? \| WIND (at the )?beach gusts to 45 mph \| TORNADOES (at the )?beach a few possible$/,
      stormWords: /Rain, at the beach 4–8 inches: Flood Watch until [\s\S]*Surge, at the beach 1–3 ft above ground: storm surge at the beach/ }],
    /* a storm with no name is titled by the warning's own sentence, whole: RLX's 2016 warning has no WHAT
       line, so its headline, in sentence case. Its lane says what it is for and no number */
    ["blizzard-farm", { stormTier: "storm", stormTitle: "Winter storm warning remains in effect until 1 AM EST Sunday", stormNote: "", headline: "Winter storm until 1 a.m. Sunday.",
      stormWarns: "Winter Storm Warning", stormSay: "Only travel in an emergency.", stormAsOf: "Weather Service 12:49 pm", stormLanes: /^SNOW$/,
      sayTitle: "Piddling", say: "Feed early and keep a path open.", sayCls: "no", fish: false, tonightCls: null }],
    ["isaias-farm-today", { stormTier: "named", stormLine: "Isaias's remnants pass 33 mi north Sunday evening · gusts to 50", headline: /^(?!Isaias)/,
      sayTitle: "Piddling", say: "Chores can wait.", strip: /^Wind Advisory · until 11:00 am Sun$/ }],
    ["isaias-coast-today", { stormTier: null, headline: /^(?!.*(Isaias|Tropical))/, strip: /^Flood Watch · until 11:00 am Sun · \+1 more$/, stripLines: 2 }],
    ["quiet-distant", { stormTier: null, headline: /^(?!.*Erin)/ }],
    /* RLX's January 23 2026 warning from the winter corpus, with WPC's index at Moderate at the farm: no
       card, and the warning is the strip's */
    ["ice-farm", { stormTier: null, strip: /^Winter Storm Warning · until 7:00 am Mon$/ }],
    /* RLX's January 5 2025 warning, with WPC's index at Major at the farm on its second day: the card, titled
       by the warning's own sentence (never numbers rebuilt from it), one lane for what it is for, from its
       noon start, which the headline and the chart's spoken label both say. At 320 the sentence will not fit
       three lines at 17px, so the title is the warning's shorter sentence and the whole one is under the chart.
       Its chart's pill at NOW names the warning and its start, as the headline does */
    ["snow-ice-farm", { stormTier: "storm", stormTitle: "Total snow accumulations between 4 and 10 inches and ice accumulations between one tenth and one half of an inch.", stormNote: "", stormFull: null,
      stormTitle320: "Heavy mixed precipitation expected.", stormFull320: "Total snow accumulations between 4 and 10 inches and ice accumulations between one tenth and one half of an inch.",
      headline: "Winter storm from noon until 6 a.m. Tuesday.", stormWarns: "Winter Storm Warning", stormSay: /^If you must travel, keep an extra flashlight, food, and water in your vehicle/,
      stormAsOf: "Weather Service 5:24 am", stormLanes: /^SNOW AND ICE$/, stormWords: /Snow and ice: Winter Storm Warning from noon until Tuesday at 6 am/, strip: /^Winter Storm Warning · until 6:00 am Tue$/,
      sayTitle: "Piddling", sayCls: "no", fish: false, tonightCls: null, xp: { storm: /^now Winter Storm Warning from 12p$/ } }],
    /* the corpus's longest sentence, 153 characters (RLX, February 17 2021): too long for three lines at a
       readable size, so the title is the warning's own shorter sentence and the whole one is said under the
       chart in the card's own type, never cut */
    ["long-quote-farm", { stormTier: "storm", stormTitle: "Heavy mixed precipitation.", stormNote: "",
      stormFull: "Additional snow accumulations of 3 to 5 inches, ice accumulations of one tenth to three tenths of an inch and sleet accumulations of around half an inch.",
      stormTitle320: "Heavy mixed precipitation.", stormFull320: "Additional snow accumulations of 3 to 5 inches, ice accumulations of one tenth to three tenths of an inch and sleet accumulations of around half an inch.",
      headline: "Winter storm until 10 a.m. Friday.", stormWarns: "Winter Storm Warning", stormLanes: /^SNOW AND ICE$/, stormWords: /^Heavy mixed precipitation\.[\s\S]*Additional snow accumulations of 3 to 5 inches/,
      sayTitle: "Piddling", sayCls: "no", fish: false, tonightCls: null }],
  ].map(([name, expect]) => ({ name, loc: STORMS[name].loc, when: STORMS[name].when, o: { ...STORMS[name].o, storm: name }, expect })),
  /* Florence with a routine short-fuse warning issued under it, in the API's own shape (ILM issued dozens
     of these): the warning leads the strip with its own words, and is never a lane's hours. The rain
     keeps the Flash Flood Watch's hours to Saturday, and the tornadoes keep their row with no bar. And a
     thunderstorm overhead under the Hurricane Warning still leads the headline */
  ...[
    ["florence-ffw", (st) => ({ ...st, point: [...st.point, FUSE("Flash Flood Warning", "FF.W", "2018-09-13T17:30:00-04:00", "180913T2130Z",
      "* WHAT...Flash flooding caused by excessive rainfall.\n\n* WHERE...Northeastern New Hanover County.\n\n* WHEN...Until 530 PM EDT.", "Turn around, don't drown when encountering flooded roads.")] }), {},
      { stormTier: "storm", stormTitle: "Hurricane Florence", strip: /^Flash Flood Warning · until 5:30 pm · \+3 more$/, stormLanes: FLO_LANES,
        stormWords: /Rain, more than two feet: Flash Flood Watch until Saturday/ }],
    ["florence-tor", (st) => ({ ...st, point: [...st.point, FUSE("Tornado Warning", "TO.W", "2018-09-13T12:15:00-04:00", "180913T1615Z",
      "* WHAT...A tornado moving ashore from a waterspout.\n\n* WHERE...Porters Neck and Ogden.", "TAKE COVER NOW! Move to an interior room on the lowest floor of a sturdy building.")] }), {},
      { stormTier: "storm", stormTitle: "Hurricane Florence", strip: /^Tornado Warning · until 12:15 pm · \+3 more$/, stormLanes: FLO_LANES,
        stormWords: /Tornadoes, a few possible, no hours given/, stormNoWords: /Tornadoes, a few possible: Tornado Warning/ }],
    ["florence-thunder", (st) => st, { code: 95 },
      { stormTier: "storm", headline: "Storms overhead. Head inside. Hurricane Florence is closest Friday morning.", tonight: "Thunder likely tonight, with a low of 71°." }],
  ].map(([name, edit, o, expect]) => { const st = edit(STORMS["florence-coast"]); return { name, loc: st.loc, when: st.when, o: { ...st.o, ...o, storm: { ...st, name } }, expect }; }),
];

/* labels are placed, not stamped: every chart's words sit inside its frame and clear of every
   other word, whatever the forecast, water or moon is doing, and the skiff's
   level tag rides on the water, never on the bed under it (seaY is H-34). Run at every width,
   because an hour or a tide is a few pixels narrower at 320 and that is where they meet. */
async function crowded(page) {
  const out = await page.evaluate(() => {
    const measure = document.createElement("canvas").getContext("2d");
    /* SVG getBBox includes the font's full ascent/descent, even for a row of digits. The
       heavier proportional face needs its actual glyph ink, not the old mono estimate. */
    const inkBox = (el, svg) => {
      const style = getComputedStyle(el), text = el.textContent;
      measure.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      measure.fontKerning = style.fontKerning;
      if ("letterSpacing" in measure) measure.letterSpacing = style.letterSpacing === "normal" ? "0px" : style.letterSpacing;
      const m = measure.measureText(text), advance = el.getComputedTextLength();
      const anchor = style.textAnchor === "middle" ? advance / 2 : style.textAnchor === "end" ? advance : 0;
      const x = el.x.baseVal.getItem(0).value - anchor, y = el.y.baseVal.getItem(0).value;
      const matrix = svg.getScreenCTM().inverse().multiply(el.getScreenCTM());
      const points = [[x-m.actualBoundingBoxLeft,y-m.actualBoundingBoxAscent], [x+m.actualBoundingBoxRight,y-m.actualBoundingBoxAscent],
        [x-m.actualBoundingBoxLeft,y+m.actualBoundingBoxDescent], [x+m.actualBoundingBoxRight,y+m.actualBoundingBoxDescent]]
        .map(([a,b]) => new DOMPoint(a,b).matrixTransform(matrix));
      const left = Math.min(...points.map(p=>p.x)), top = Math.min(...points.map(p=>p.y));
      return {x:left,y:top,width:Math.max(...points.map(p=>p.x))-left,height:Math.max(...points.map(p=>p.y))-top};
    };
    const halfStroke = (line, svg) => {
      const style = getComputedStyle(line), scale = Math.hypot(svg.getScreenCTM().a,svg.getScreenCTM().b);
      return (parseFloat(style.strokeWidth)||0) / 2 / (style.vectorEffect === "non-scaling-stroke" ? scale : 1);
    };
    return ["stormSvg", "hourlySvg", "weekSvg", "tideSvg", "moonSvg", "yearSvg"].flatMap((id) => {
    const svg = document.getElementById(id); if (!svg || !svg.getBoundingClientRect().height) return [];
    const proportional = id === "hourlySvg" || id === "weekSvg";
    const vb = svg.viewBox.baseVal, boxes = [...svg.querySelectorAll("text")].filter(e=>e.textContent.trim())
      .map((e) => ({ t:e.textContent, b:proportional?inkBox(e,svg):e.getBBox() }));
    const out = boxes.filter(({ b }) => b.x < -1 || b.y < -1 || b.x + b.width > vb.width + 1 || b.y + b.height > vb.height + 1).map((x) => `${id} "${x.t}" off the chart`);
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i].b, c = boxes[j].b, w = Math.min(a.x + a.width, c.x + c.width) - Math.max(a.x, c.x), h = Math.min(a.y + a.height, c.y + c.height) - Math.max(a.y, c.y);
      if (w > 1 && h > 1) out.push(`${id} "${boxes[i].t}" runs into "${boxes[j].t}"`);
    }
    /* A paper halo can hide a line through a number. Check the actual line edge against the
       number's ink as well as checking numbers against one another. */
    if (proportional) for (const line of svg.querySelectorAll(".tline,.rv-line2")) {
      const length = line.getTotalLength(), pad = halfStroke(line,svg) + .5;
      if (!length) continue;
      const matrix = svg.getScreenCTM().inverse().multiply(line.getScreenCTM()), samples = [];
      for (let d=0;d<=length;d+=1) { const p=line.getPointAtLength(d); samples.push(new DOMPoint(p.x,p.y).matrixTransform(matrix)); }
      for (const {t,b} of boxes) if (samples.some(p=>p.x>b.x-pad&&p.x<b.x+b.width+pad&&p.y>b.y-pad&&p.y<b.y+b.height+pad))
        out.push(`${id} "${t}" sits on a temperature line`);
    }
    if (id === "tideSvg") {
      const tag = boxes.find((x) => /^[+−][\d.]+ ft$/.test(x.t)), sea = vb.height - 34;
      if (tag && tag.b.y + tag.b.height > sea + .5) out.push(`tideSvg "${tag.t}" sits on the bed (${(tag.b.y + tag.b.height).toFixed(1)} under ${sea})`);
      /* The tag's real glyph ink and the line's actual painted width decide clearance. */
      const el = [...svg.querySelectorAll("text")].find((e) => /^[+−][\d.]+ ft$/.test(e.textContent)), line = svg.querySelector(".wline");
      if (el && line) {
        const b = inkBox(el,svg), top=b.y, base=b.y+b.height, pad=2+halfStroke(line,svg);
        const L = line.getTotalLength();
        for (let d = 0; d <= L; d += 1) { const q = line.getPointAtLength(d);
          if (q.x > b.x - pad && q.x < b.x + b.width + pad && q.y > top - pad && q.y < base + pad) { out.push(`tideSvg "${el.textContent}" sits on the tide line at ${q.x.toFixed(0)},${q.y.toFixed(0)}`); break; } }
        /* and never on the boat it is about: the skiff rides the curve and the tag rides beside it
           (Josh's pick, September 28 2026), so the two are measured on the screen, where the boat's
           scale and roll are already applied */
        const boat = [...svg.querySelectorAll("g[transform]")].find((g) => /scale\(1\.15\)/.test(g.getAttribute("transform")));
        if (boat) { const tb = el.getBoundingClientRect(), bb = boat.getBoundingClientRect();
          if (tb.left < bb.right && tb.right > bb.left && tb.top < bb.bottom && tb.bottom > bb.top) out.push(`tideSvg "${el.textContent}" sits on the boat`); }
      }
    }
    return out;
    });
  });
  /* the hourly axis is words in a row too: the hour beside NOW gives way to it */
  const hr = await page.evaluate(() => { const b = [...document.querySelectorAll("#hrLabels span")].filter((e) => e.textContent).map((e) => ({ t: e.textContent, r: e.getBoundingClientRect() }));
    return b.slice(1).flatMap((x, i) => x.r.left < b[i].r.right - .5 ? [`hourly axis "${b[i].t}" runs into "${x.t}"`] : []); });
  const rows = await page.evaluate(() => [
    ["week days","#weekRows .wk-name","#weekRows"], ["week rain odds","#weekRows .wk-rain","#weekRows"],
    ["year months","#yearMonths span","#yearMonths"]
  ].flatMap(([name,selector,parent])=>{
    const host=document.querySelector(parent);if(!host||!host.getBoundingClientRect().height)return[];
    const frame=host.getBoundingClientRect(), boxes=[...document.querySelectorAll(selector)].filter(e=>e.textContent.trim()).map(el=>{
      const range=document.createRange();range.selectNodeContents(el);return{t:el.textContent,r:range.getBoundingClientRect()};
    });
    const errors=boxes.filter(({r})=>r.left<frame.left-1||r.right>frame.right+1).map(({t})=>`${name} "${t}" runs off its row`);
    for(let i=1;i<boxes.length;i++)if(boxes[i].r.left<boxes[i-1].r.right-.5)errors.push(`${name} "${boxes[i-1].t}" runs into "${boxes[i].t}"`);
    return errors;
  }));
  return [...out, ...hr, ...rows];
}

/* every line runs the same width (Josh, October 9 2026: "everything should be even"): the hours, the
   week, the water, the moon and the year each start their line and its fill CHART_IN inside the
   content edge and end CHART_IN inside the other, within a pixel, measured on the screen with each
   chart's clip applied (the year wraps past both edges and is clipped to them). A line whose first or
   last reading is missing stops at its last known point, which is honest, so it is left out. The
   rows under them follow: each day's sky is centred under its point, its name too unless the
   content edge holds it in, and each month under its own point */
async function even(page) {
  return page.evaluate(() => {
    const out = [], spans = [];
    const clipX = (el) => { let lo = -Infinity, hi = Infinity;
      for (let a = el; a && a.tagName !== "svg"; a = a.parentElement) {
        const id = (a.getAttribute("clip-path") || "").match(/#([^)]+)/)?.[1], c = id && document.getElementById(id);
        const r = c && !c.querySelector("path") && c.querySelector("rect");
        if (r) { lo = Math.max(lo, r.x.baseVal.value); hi = Math.min(hi, r.x.baseVal.value + r.width.baseVal.value); }
      }
      return [lo, hi];
    };
    for (const [id, k] of [["hourlySvg", "hourly"], ["weekSvg", "week"], ["tideSvg", "tide"], ["moonSvg", "moon"], ["yearSvg", "year"]]) {
      const svg = document.getElementById(id), sec = svg?.closest("section,.week");
      if (!svg || !sec || sec.hidden || getComputedStyle(sec).display === "none" || !svg.getBoundingClientRect().height) continue;
      const D = XP[k]?.D, line = svg.querySelector(".tline,.wline");
      if (!D || !line) { out.push(`${k} has no line to measure`); continue; }
      if ((k === "hourly" || k === "week") && !(Number.isFinite(D.y[0][0]) && Number.isFinite(D.y.at(-1)[0]))) continue;
      const m = svg.getScreenCTM(), sx = (x) => m.a * x + m.e, cs = getComputedStyle(sec), r = sec.getBoundingClientRect();
      const want = [r.left + parseFloat(cs.paddingLeft) + CHART_IN, r.right - parseFloat(cs.paddingRight) - CHART_IN];
      const b = line.getBBox(), [lo, hi] = clipX(line);
      const fill = svg.querySelector(".rv-fill"), area = fill && document.getElementById(fill.parentElement.getAttribute("clip-path").match(/#([^)]+)/)[1]).querySelector("path").getBBox();
      const [flo, fhi] = fill ? clipX(fill.parentElement) : [0, 0];
      for (const [what, a, z] of [["line", Math.max(b.x, lo), Math.min(b.x + b.width, hi)],
        ...(fill ? [["fill", Math.max(area.x, fill.x.baseVal.value, flo), Math.min(area.x + area.width, fill.x.baseVal.value + fill.width.baseVal.value, fhi)]] : [])]) {
        const s = [sx(a), sx(z)];
        if (Math.abs(s[0] - want[0]) > 1 || Math.abs(s[1] - want[1]) > 1) out.push(`${k} ${what} runs ${s.map((v) => v.toFixed(1)).join("–")}, not ${want.map((v) => v.toFixed(1)).join("–")}`);
        spans.push([k, what, s]);
      }
      const at = (i) => sx(D.x[i]);
      if (k === "week") [...document.querySelectorAll("#weekRows .wk-day")].forEach((d, i) => {
        const ic = d.querySelector(".wk-icon svg")?.getBoundingClientRect(), nm = d.querySelector(".wk-name"), rg = document.createRange();
        rg.selectNodeContents(nm); const nb = rg.getBoundingClientRect(), edge = nb.left < want[0] - CHART_IN + .5 || nb.right > want[1] + CHART_IN - .5;
        if (ic && Math.abs(ic.left + ic.width / 2 - at(i)) > 1) out.push(`week ${nm.textContent} sky sits ${(ic.left + ic.width / 2 - at(i)).toFixed(1)}px off its point`);
        const off = nb.left + nb.width / 2 - at(i);
        if (Math.abs(off) > 1 && !(Math.abs(off) <= 4 && (nb.left >= want[0] - CHART_IN - .5 && nb.left <= want[0] - CHART_IN + .5 || nb.right >= want[1] + CHART_IN - .5 && nb.right <= want[1] + CHART_IN + .5)))
          out.push(`week ${nm.textContent} sits ${off.toFixed(1)}px off its point${edge ? " past the content edge" : ""}`);
      });
      if (k === "year") document.querySelectorAll("#yearMonths span").forEach((el, i) => {
        const rg = document.createRange(); rg.selectNodeContents(el); const mb = rg.getBoundingClientRect();
        if (Math.abs(mb.left + mb.width / 2 - at(i)) > 1) out.push(`year ${el.textContent} (month ${i + 1}) sits ${(mb.left + mb.width / 2 - at(i)).toFixed(1)}px off its point`);
      });
    }
    if (spans.length < 4) out.push(`only ${spans.length} spans measured`);
    return out;
  });
}

/* A strip that wraps starts its next line with "· until ..." and never leaves a lone dot at the end of a
   line: each " · " rides with the words after it. The same goes for every other line that joins its parts
   with a dot, the storm card's warnings and sources and the named storm's line: at 320 and 330 the sources
   read "Weather Service 10:55 am ·" / "advisory 57 10:44 am". Each line as it is laid out, character by
   character, at every width */
const DOT_LINES = { "#alertStrip.on .alert-head": "the strip", "#stormWarns": "the storm card's warnings", "#stormAsOf": "the storm card's sources", "#stormLineText": "the named storm's line" };
const laidOut = (page, sel) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  if (!el || !el.getClientRects().length || el.closest("[hidden]")) return null;
  const r = document.createRange(), lines = [], walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node; (node = walk.nextNode());) for (let i = 0; i < node.length; i++) {
    r.setStart(node, i); r.setEnd(node, i + 1); const b = [...r.getClientRects()].find((x) => x.width > 0); if (!b) continue;
    let ln = lines.find((l) => Math.abs(l.top - b.top) < 4); if (!ln) lines.push(ln = { top: b.top, s: "" }); ln.s += node.data[i];
  }
  return lines.sort((a, b) => a.top - b.top).map((l) => l.s.replace(/\s+/g, " ").trim()).filter(Boolean);
}, sel);
async function stripWrap(page) {
  const out = [];
  for (const [sel, name] of Object.entries(DOT_LINES)) {
    const said = await laidOut(page, sel);
    if (said && said.length > 1 && said.some((x) => /·$/.test(x))) out.push(`${name} wraps on a lone dot: ${said.map((x) => `"${x}"`).join(" / ")}`);
  }
  return out;
}

/* A winter warning's quoted title is at most three lines, at 18px at the least (17 under 360), and never
   cut: when its sentence will not fit it is the warning's own shorter sentence or its name, and then the
   whole sentence is on the card under the chart, once */
async function stormTitleRule(page) {
  return page.evaluate(() => {
    const q = typeof STORM_FIT !== "undefined" && STORM_FIT, sec = document.getElementById("stormSection");
    if (!q || sec.hidden) return [];
    const t = document.getElementById("stormTitle"), head = document.getElementById("stormHead"), full = document.getElementById("stormFull"), out = [], shown = t.textContent;
    const cs = getComputedStyle(t), px = parseFloat(cs.fontSize), lines = Math.round(t.getBoundingClientRect().height / parseFloat(cs.lineHeight)), min = innerWidth < 360 ? 17 : 18;
    if (![q.text, q.short, q.name].includes(shown)) out.push(`the storm title "${shown}" is none of the warning's own sentences or its name`);
    if (head.classList.contains("storm-quote") && (lines > 3 || px < min)) out.push(`the storm title is ${lines} lines at ${px}px: "${shown}"`);
    if (shown !== q.text && (full.hidden || full.textContent !== q.text)) out.push(`the title is "${shown}" and the whole sentence is not under the chart: "${full.hidden ? "" : full.textContent}"`);
    if (shown === q.text && !full.hidden) out.push(`the whole sentence is said twice: "${full.textContent}"`);
    return out;
  });
}

async function titlesFit(page) {
  return page.evaluate(() => [...document.querySelectorAll(".eyebrow")].filter((e) => e.offsetParent && !e.closest("[hidden]")).flatMap((e) => {
    const b = e.querySelector("b"), sp = e.querySelector("span"); if (!b || !sp || !sp.textContent.trim()) return [];
    return Math.abs(sp.getBoundingClientRect().top - b.getBoundingClientRect().top) > 4 ? [`"${b.textContent}" note "${sp.textContent}" drops under its title`] : [];
  }));
}

/* a reading never covers what it reads: at every stop of every chart the pill stays clear of the
   stop's rings (it rises over the top of a chart, the week's warmest day, July on the coast, a hot
   hour under a two-line pill) and clear of the section's title above it */
async function pillClear(page) {
  return page.evaluate(() => Object.values(XP).filter((X) => X.D).flatMap((X) => {
    const out = [], eb = X.box.closest("section,.week").querySelector(".eyebrow").getBoundingClientRect();
    for (let i = 0; i < X.D.x.length; i++) {
      xpShow(X, i); const p = X.peek.getBoundingClientRect();
      for (const c of X.D.svg.querySelectorAll(".xp-cursor circle")) {
        const b = c.getBoundingClientRect(), w = Math.min(b.right, p.right) - Math.max(b.left, p.left), h = Math.min(b.bottom, p.bottom) - Math.max(b.top, p.top);
        if (w > 1 && h > 1) { out.push(`${X.k} pill "${X.peek.textContent}" covers its ring`); break; }
      }
      if (p.top < eb.bottom - 1) out.push(`${X.k} pill "${X.peek.textContent}" runs into the title`);
      /* at the water's now the skiff is the mark, and it has no ring: the pill clears its box */
      const skiff = X.k === "tide" && i === X.D.start && X.D.svg.querySelector(".boat-flag")?.closest('g[transform*="scale(1.15)"]');
      if (skiff) { const b = skiff.getBoundingClientRect(), w = Math.min(b.right, p.right) - Math.max(b.left, p.left), h = Math.min(b.bottom, p.bottom) - Math.max(b.top, p.top);
        if (w > 1 && h > 1) out.push(`tide pill "${X.peek.textContent}" covers the skiff by ${h.toFixed(1)}px`); }
    }
    xpHide(X); return out.slice(0, 3);
  }));
}

const cases = ONLY.length ? CASES.filter((c) => ONLY.some((q) => c.name.includes(q))) : CASES;
if (!cases.length) { console.error(`no screenshot matched ${ONLY.join(" ")}`); process.exit(1); }

mkdirSync(OUT, { recursive: true });
const server = await serve(PORT, FONT_DIR);
if (!FONT_DIR) console.warn("PORCH_FONT_DIR is unset: falling back to whatever Google Fonts returns. Type metrics may be wrong.\n");

const browser = await chromium.launch(process.env.PORCH_CHROME_PATH
  ? { executablePath: process.env.PORCH_CHROME_PATH }
  : {});
let failures = 0;
for (const cs of cases) {
  for (const vp of [{ w: 390, h: 1500, tag: "phone" }, { w: 900, h: 1500, tag: "wide" }, { w: 320, h: 1500, tag: "narrow" }]) {
    const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: 2, timezoneId: "America/New_York" });
    const page = await ctx.newPage();
    const now = new Date(cs.when);
    await stage(page, { now, loc: cs.loc, o: cs.o, fontDir: FONT_DIR, port: PORT });

    const errs = [];
    page.on("pageerror", (e) => errs.push(String(e)));
    page.on("console", (m) => { if (m.type() === "error") errs.push("console: " + m.text()); });
    // the seas are asked for every day of the year, so count the asks rather than the answers
    let marineAsks = 0;
    page.on("request", (r) => { if (r.url().includes("marine-api.open-meteo.com")) marineAsks++; });

    // the boat season is off until Josh says, so a scenario that shows the boat's sentence serves
    // the page with the season switched back on, and fails if there was nothing to switch
    if (cs.boat) await page.route("**/index.html", async (r) => {
      const res = await r.fetch(), src = await res.text(), on = src.replace("boatSeason:null", 'boatSeason:["03-15","10-31"]');
      if (on === src) errs.push("no boatSeason:null to switch on");
      await r.fulfill({ response: res, body: on });
    });
    await page.goto(`http://localhost:${PORT}/index.html`, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => document.fonts.ready).catch(() => {});
    await page.waitForTimeout(1400);
    await page.evaluate(() => typeof PAINT !== "undefined" && PAINT);
    // settle the charts' entrance (a one-shot sweep that waits to be on screen) before looking
    await page.evaluate(() => typeof finishReveal === "function" && finishReveal());
    for (const m of [...await crowded(page), ...await pillClear(page), ...await even(page), ...await stripWrap(page), ...await stormTitleRule(page)]) { failures++; console.log(`!! ${cs.name} at ${vp.w}: ${m}`); }
    /* the narrowest phone is only measured: its words are the ones that crowd, and every title keeps
       its note on its own line */
    if (vp.tag === "narrow") {
      const wrapped = await titlesFit(page);
      /* and the strip's head, which tied whole clauses together once and went to three lines here */
      if (cs.expect?.stripLines) { const ln = await laidOut(page, "#alertStrip.on .alert-head"); if (!ln || ln.length > cs.expect.stripLines) wrapped.push(`the strip's head is ${ln ? ln.length : 0} lines, not ${cs.expect.stripLines} at most: ${(ln || []).map((x) => `"${x}"`).join(" / ")}`); }
      /* and the storm card's title where the narrowest phone gives it less room */
      for (const [k, id] of [["stormTitle320", "stormTitle"], ["stormFull320", "stormFull"]]) if (cs.expect && k in cs.expect) {
        const got = await page.evaluate((id) => { const e = document.getElementById(id); return !e || e.hidden ? null : e.textContent.trim(); }, id);
        if (got !== cs.expect[k]) wrapped.push(`${id} "${got}", expected "${cs.expect[k]}"`);
      }
      for (const m of wrapped) { failures++; console.log(`!! ${cs.name} at 320: ${m}`); }
      if (errs.length) { failures++; console.log(`!! ${cs.name} ${vp.tag}: ${errs.join(" | ")}`); }
      await ctx.close(); continue;
    }
    await page.screenshot({ path: path.join(OUT, `${cs.name}-${vp.tag}.png`), fullPage: vp.tag === "wide" });

    if (vp.tag === "phone") {
      for (const [sel, suffix] of [[".sky", "hero"], ["#tideSection", "tide"]]) {
        if (await page.locator(sel).isVisible())
          await page.locator(sel).screenshot({ path: path.join(OUT, `${cs.name}-${suffix}.png`) });
      }
      try {
        if (await page.locator("#alertStrip.on").count()) {
          await page.locator("#alertStrip").click();
          await page.waitForTimeout(500);
          await page.locator("#alertStrip").screenshot({ path: path.join(OUT, `${cs.name}-alert.png`) });
        }
      } catch {}
      const copy = await page.evaluate(() => {
        const T = (id) => { const e = document.getElementById(id); return e ? e.textContent.trim() : null; };
        /* what is on screen: the compass point and the bite windows' framing are spoken only */
        const seen = (el) => { if (!el) return null; const k = el.cloneNode(true); k.querySelectorAll(".sr-only").forEach((x) => x.remove()); return k.textContent.replace(/\s+/g, " ").trim(); };
        const shown = (id) => { const e = document.getElementById(id); return !e || e.hidden ? null : seen(e); };
        const sunOff = document.getElementById("sunCard")?.hidden;
        return {
          verdict: T("verdict"), condition: T("condLabel"), stamp: T("stamp"),
          feels: document.getElementById("feelsRow")?.hidden ? null : T("feels"),
          chips: [...document.querySelectorAll(".chip")].map(seen),
          nowcast: document.getElementById("nowcast")?.classList.contains("on") ? T("ncText") : null,
          // the water: the note beside its title, and the gauge against the table, said with the chart
          // and marked by the skiff
          water: getComputedStyle(document.getElementById("tideSection")).display === "none" ? null : { note: T("tideNote"),
            level: (document.getElementById("tideSvg").getAttribute("aria-label").match(/Running .+? the tide table\./) || [null])[0],
            tag: [...document.querySelectorAll("#tideSvg text")].map((x) => x.textContent).find((s) => /^[+−]\d/.test(s)) || null },
          // the farm's moon: its phase and the almanac's fishing times it speaks
          moon: document.getElementById("moonSection").hidden ? null : { note: T("moonNote"), said: document.getElementById("moonSvg").getAttribute("aria-label"),
            /* the pond under the moon: how many fish rest in it (one a fishing time), and how rough its
               surface is drawn (0 flat, 1 a light chop, 2 choppy with its wavelets) */
            fish: document.querySelectorAll("#moonSvg .fish-bite").length,
            chop: (() => { const d = document.querySelector("#moonSvg .pond-line")?.getAttribute("d") || "", ys = [...d.matchAll(/[\d.]+ ([\d.]+)/g)].map((m) => +m[1]);
              const span = ys.length ? Math.max(...ys) - Math.min(...ys) : 0; return span < .5 ? 0 : span < 3.2 ? 1 : 2; })() },
          // the sentence card, when there is something to say: its title, its sentence and colour
          card: document.getElementById("sayCard").hidden ? null : { title: T("sayTitle"), say: T("saySay"),
            cls: document.getElementById("saySay").className.replace("lead", "").trim() || null },
          // the year at the foot
          year: document.getElementById("yearSection").hidden ? null : T("yearTitle") + " / " + T("yearNote"),
          // the sun card steps aside when nothing is left today; the bar speaks its reading
          sun: sunOff ? "(steps aside)" : T("uvLead"),
          uvBar: sunOff || document.getElementById("uvDetails")?.style.display === "none"
            ? null : document.getElementById("uvSvg")?.getAttribute("aria-label"),
          tonight: T("eveLead"), tonightCls: document.getElementById("eveLine").className.replace(/\b(lead|tonight-line)\b/g, "").trim() || null,
          // the storm card and the named storm's line: what the page says when there is a storm
          storm: { tier: typeof STORM_NOW !== "undefined" && STORM_NOW ? STORM_NOW.tier : null,
            card: document.getElementById("stormSection").hidden ? null : { title: T("stormTitle"), note: T("stormNote"), full: shown("stormFull"), warns: shown("stormWarns"), say: shown("stormSay"), asOf: shown("stormAsOf"),
              lanes: [...document.querySelectorAll("#stormSvg text")].filter((x) => x.getAttribute("font-size") === "10.5").map((x) => [x.textContent, x.nextElementSibling?.tagName === "text" && x.nextElementSibling.getAttribute("font-size") !== "10.5" ? x.nextElementSibling.textContent : ""].join(" ").trim()),
              words: document.getElementById("stormSection").innerText + " " + document.getElementById("stormSvg").getAttribute("aria-label"),
              /* the marks say what they are on the chart, and a window's ends are clean: the only fade is
                 a window with no end yet, off the right edge */
              legends: [...document.querySelectorAll("#stormSvg .storm-leg")].map((x) => x.textContent),
              fades: [...document.querySelectorAll("#stormSvg linearGradient")].filter((g) => /^sg\d+f$/.test(g.id)).length,
              bars: document.querySelectorAll("#stormSvg clipPath").length },
            line: shown("stormLine") },
          strip: document.getElementById("alertStrip").classList.contains("on") ? document.querySelector("#alertStrip .alert-head").textContent.trim() : null,
          tideNote: getComputedStyle(document.getElementById("tideSection")).display === "none" ? null : T("tideNote"),
          hourlyNote: T("hourlyNote"), weekNote: T("weekNote"),
          // the week's days, with the weekend's banded columns in brackets
          week: [...document.querySelectorAll("#weekRows .wk-day")].map((d) => { const n = d.querySelector(".wk-name").textContent; return d.classList.contains("we") ? `[${n}]` : n; }).join(" "),
          // TODAY's column as the chart speaks it: the sky and the odds still to come today
          today: XP.week?.D ? XP.week.D.read(0).said : null,
          /* each chart's pill where it starts (the hours and the water and the moon at now, the week
             tomorrow, the year this month), and the water an hour on, as the finger would read them */
          xp: Object.fromEntries(Object.entries(XP).filter(([, X]) => X.D).flatMap(([k, X]) => {
            const say = (i) => X.D.read(i).parts.map((q) => q[0]).join(" "), out = [[k, say(k === "week" ? 1 : X.D.start)]];
            if (k === "tide") { const t = X.D.t[X.D.start] + 36e5, i = X.D.t.findIndex((v) => v >= t); if (i >= 0) out.push(["tideHour", say(i)]); }
            return out;
          })),
        };
      });
      console.log(`\n### ${cs.name}`);
      console.log(JSON.stringify(copy, null, 1));

      if (cs.name === "01-day-porters-neck") {
        const box = await page.locator("#hourlySvg").boundingBox();
        if (!box) { failures++; console.log("!! hourly explorer: chart has no box"); }
        else {
          const target = await page.evaluate(() => {
            const { D } = XP.hourly, h = LAST.d.hourly;
            const i = h.temp.findIndex((t, i) => i > 0 && Math.abs(Math.round(h.feels?.[i]) - Math.round(t)) >= 3);
            return { i, share: i < 0 ? 0 : D.x[i] / D.W };
          });
          if (target.i < 0) { failures++; console.log("!! hourly explorer: fixture has no meaningful feels-like difference"); }
          await page.mouse.move(box.x + target.share * box.width, box.y + box.height / 2);
          const peek = page.locator("#hourlyExplore .xp-peek:not([hidden])");
          const peekText = await peek.count() ? await peek.innerText() : "";
          if (!/feels \d+°/.test(peekText)) { failures++; console.log(`!! hourly explorer: missing meaningful feels-like readout (${peekText || "hidden"})`); }
          await page.locator("#hourlyExplore").screenshot({ path: path.join(OUT, `${cs.name}-peek.png`) });
          await page.mouse.move(5, 5);
          await page.locator("#hourlyExplore .xp-key").focus();
          // Paint the changed forecast through the real chart path. The stored full run and
          // the chart's 24-hour view are separate copies, so mutating LAST cannot update it.
          // The paint lands in stages (the hours a frame after the picture), so wait for it: read at once,
          // the arrow key spoke the hour the old paint drew.
          await page.evaluate(async () => { const d=structuredClone(LAST.d); d.hourly.pop[1]=3; render(d,true); await PAINT; });
          await page.keyboard.press("ArrowRight");
          const spoken = await page.locator("#hourlyExplore .xp-key").getAttribute("aria-valuetext");
          if (!/degrees/.test(spoken || "")) { failures++; console.log("!! hourly explorer: arrow key did not speak an hour"); }
          const visibleRain = await page.locator("#hourlyExplore .xp-peek span:last-child").textContent();
          if (visibleRain !== "dry" || !/dry$/.test(spoken || "")) {
            failures++; console.log(`!! hourly explorer: 3% mismatch (${visibleRain} / ${spoken})`);
          }
        }
        await page.locator("#tideExplore .xp-key").blur();
        const tideBox = await page.locator("#tideSvg").boundingBox();
        await page.mouse.move(tideBox.x + tideBox.width * .58, tideBox.y + tideBox.height / 2);
        const tidePeek = page.locator("#tideExplore .xp-peek:not([hidden])");
        if (!await tidePeek.count() || !/ft/.test(await tidePeek.innerText())) {
          failures++; console.log("!! tide explorer: missing depth readout");
        }
        await page.locator("#tideExplore").screenshot({ path: path.join(OUT, `${cs.name}-tide-peek.png`) });
      }
      if (cs.name === "09-after-midnight-porters-neck" && !/before morning|until morning/.test(copy.tonight || "")) {
        failures++; console.log(`!! after-midnight Tonight card describes the wrong night (${copy.tonight})`);
      }
      /* what a scenario is there to show: the week's columns and its banded days, the water's
         sentence, readings and level line, the farm's card, and whether the seas were asked for */
      const ex = cs.expect || {}, days = copy.week.split(" "), fail = (m) => { failures++; console.log(`!! ${cs.name}: ${m}`); };
      if (ex.cols && days.length !== ex.cols) fail(`${days.length} week columns, expected ${ex.cols}`);
      if (ex.weekend) { const we = days.filter((d) => d.startsWith("[")).map((d) => d.slice(1, -1));
        if (we.join() !== ex.weekend.join()) fail(`weekend banded ${we.join(" ") || "nowhere"}, expected ${ex.weekend.join(" ")}`); }
      if (ex.note && !ex.note.test(copy.weekNote || "")) fail(`week note "${copy.weekNote}"`);
      const card = copy.card || {};
      if ("say" in ex && (card.say ?? null) !== ex.say) fail(`sentence "${card.say}", expected "${ex.say}"`);
      if (ex.sayCls && card.cls !== ex.sayCls) fail(`sentence coloured ${card.cls}, expected ${ex.sayCls}`);
      if (ex.sayTitle && card.title !== ex.sayTitle.toUpperCase() && card.title !== ex.sayTitle) fail(`sentence card titled "${card.title}", expected "${ex.sayTitle}"`);
      if (ex.tide && !ex.tide.test(copy.water?.note || "")) fail(`water note "${copy.water?.note}"`);
      if ("level" in ex && (copy.water?.level ?? null) !== ex.level) fail(`level "${copy.water?.level}", expected "${ex.level}"`);
      if (ex.level && !copy.water?.tag) fail("the skiff carries no level tag");
      if (ex.moon && !copy.moon) fail("no moon at the farm");
      if ("fish" in ex && /none clear/.test(copy.moon?.said || "none clear") === ex.fish) fail(`fishing times "${copy.moon?.said}"`);
      /* every fishing time the moon speaks has its fish in the pond, and none is drawn where none is said */
      if (copy.moon && copy.moon.fish !== ((copy.moon.said.match(/fishing times: (.*)\./) || [, ""])[1].match(/ to | until /g) || []).length)
        fail(`${copy.moon.fish} fish for "${copy.moon.said}"`);
      if (ex.moonNote && !ex.moonNote.test(copy.moon?.note || "")) fail(`moon note "${copy.moon?.note}"`);
      if (ex.moonSaid && !ex.moonSaid.test(copy.moon?.said || "")) fail(`moon said "${copy.moon?.said}"`);
      if ("chop" in ex && copy.moon?.chop !== ex.chop) fail(`pond drawn at chop ${copy.moon?.chop}, expected ${ex.chop}`);
      if (ex.year && !ex.year.test(copy.year || "")) fail(`year "${copy.year}"`);
      if (ex.sun && copy.sun !== ex.sun) fail(`sun card "${copy.sun}", expected "${ex.sun}"`);
      if (ex.uvBar && !ex.uvBar.test(copy.uvBar || "")) fail(`sun bar "${copy.uvBar}"`);
      if ("marine" in ex && marineAsks !== ex.marine) fail(`${marineAsks} marine requests, expected ${ex.marine}`);
      if (ex.today && !ex.today.test(copy.today || "")) fail(`today in the week "${copy.today}"`);
      for (const [k, re] of Object.entries(ex.xp || {})) if (!re.test(copy.xp[k] || "")) fail(`${k} pill "${copy.xp[k]}"`);
      /* the storm card, the headline over it, the strip, and Tonight under it */
      const is = (v, want) => want instanceof RegExp ? want.test(v ?? "") : (v ?? null) === want, sc = copy.storm, cd = sc.card || {};
      if ("stormTier" in ex && sc.tier !== ex.stormTier) fail(`storm tier ${sc.tier}, expected ${ex.stormTier}`);
      if ("stormTier" in ex && !!sc.card !== (ex.stormTier === "storm")) fail(`storm card ${sc.card ? "up" : "down"} for tier ${sc.tier}`);
      if ("stormTier" in ex && !!sc.line !== (ex.stormTier === "named")) fail(`storm line ${sc.line ? "shown" : "hidden"} for tier ${sc.tier}`);
      for (const [k, key] of [["stormTitle", "title"], ["stormNote", "note"], ["stormFull", "full"], ["stormWarns", "warns"], ["stormSay", "say"], ["stormAsOf", "asOf"]])
        if (k in ex && !is(cd[key]?.replace(/\u00A0/g, " ") ?? null, ex[k])) fail(`storm ${key} "${cd[key]}", expected ${ex[k]}`);
      if (ex.stormLanes && !ex.stormLanes.test((cd.lanes || []).join(" | ").replace(/\u00A0/g, " "))) fail(`storm lanes "${(cd.lanes || []).join(" | ")}"`);
      if (ex.stormWords && !ex.stormWords.test((cd.words || "").replace(/\u00A0/g, " "))) fail(`storm card's words "${cd.words}", expected ${ex.stormWords}`);
      if (ex.stormNoWords && ex.stormNoWords.test((cd.words || "").replace(/\u00A0/g, " "))) fail(`storm card says ${ex.stormNoWords}: "${cd.words}"`);
      if (ex.stormLegends && (cd.legends || []).join() !== ex.stormLegends.join()) fail(`storm legends "${(cd.legends || []).join()}", expected ${ex.stormLegends.join()}`);
      if ("stormFades" in ex && cd.fades !== ex.stormFades) fail(`${cd.fades} storm windows fade, expected ${ex.stormFades} of ${cd.bars}`);
      if ("stormLine" in ex && !is(sc.line?.replace(/\u00A0/g, " "), ex.stormLine)) fail(`storm line "${sc.line}", expected ${ex.stormLine}`);
      if ("headline" in ex && !is(copy.verdict, ex.headline)) fail(`headline "${copy.verdict}", expected ${ex.headline}`);
      if ("strip" in ex && !is(copy.strip?.replace(/\u00A0/g, " "), ex.strip)) fail(`strip "${copy.strip}", expected ${ex.strip}`);
      if ("tonight" in ex && copy.tonight !== ex.tonight) fail(`tonight "${copy.tonight}", expected "${ex.tonight}"`);
      if ("tonightCls" in ex && copy.tonightCls !== ex.tonightCls) fail(`tonight coloured ${copy.tonightCls}, expected ${ex.tonightCls}`);
      /* no TCV impacts word is ever a label, and nothing cheerful sits under a storm */
      if (sc.card && /\b(unfolding|being assessed|devastating|catastrophic|extensive|significant|little to none)\b/i.test(cd.words)) fail(`a TCV impacts word on the card: ${cd.words.match(/\b(unfolding|being assessed|devastating|catastrophic|extensive|significant|little to none)\b/i)[0]}`);
      if (sc.card && (/rain gear|warm night|Nice/i.test(copy.verdict + " " + copy.tonight) || card.cls === "go" || copy.tonightCls === "go")) fail("something cheerful under the storm card");
    }
    /* Reuse the settled phone for the intermediate widths. This exercises the actual loaded
       fonts without three more network loads or duplicate full-page captures per scenario. */
    if (vp.tag === "phone") for (const width of [375,393,430]) {
      await page.setViewportSize({width,height:vp.h});
      /* the paint lands in stages (the picture, the hours, the week, then the rest), so wait for the
         last stage to take the new width before measuring, or the charts measured are the old
         width's paint stretched to fit */
      await page.evaluate(async () => {clearTimeout(rzT);render(LAST.d,LAST.live,LAST.savedAt);await PAINT;finishReveal();});
      for (const m of [...await crowded(page),...await pillClear(page),...await titlesFit(page),...await even(page),...await stripWrap(page)]) {
        failures++;console.log(`!! ${cs.name} at ${width}: ${m}`);
      }
    }
    if (errs.length) { failures++; console.log(`!! ${cs.name} ${vp.tag}: ${errs.join(" | ")}`); }
    await ctx.close();
  }
}

// A fresh farm load must identify itself before any forecast request comes back. This catches
// the old flash of Wrightsville Beach tides and a marsh description under Shady Spring.
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, timezoneId: "America/New_York" });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(String(e)));
  await page.addInitScript(() => localStorage.setItem("mbwx-loc", "sp"));
  await page.route("**api.open-meteo.com**", (r) => r.abort());
  await page.goto(`http://localhost:${PORT}/index.html`, { waitUntil: "domcontentloaded" });
  const shell = await page.evaluate(() => ({
    // no reading, no slider: every chart's is off and out of the Tab order
    keys: [...document.querySelectorAll(".xp-key")].every((k) => k.disabled),
    tide: getComputedStyle(document.getElementById("tideSection")).display,
    scene: document.getElementById("sceneSvg").getAttribute("aria-label"),
    moon: !document.getElementById("moonSection").hidden,
    year: document.getElementById("yearTitle").textContent,
    // and its hover text names the farm's airport, never the last place's
    yearSrc: document.getElementById("yearTitle").title,
    // the sun bar is drawn only from a reading, so its scale words go with it
    uvScale: getComputedStyle(document.getElementById("uvDetails")).display,
  }));
  if (!shell.keys || shell.tide !== "none" || !shell.scene.includes("Appalachian") || !shell.moon || shell.year !== "The year · Shady Spring" || !/Beckley airport/.test(shell.yearSrc) || shell.uvScale !== "none") {
    failures++; console.log(`!! location-correct loading shell: ${JSON.stringify(shell)}`);
  }
  if (errs.length) { failures++; console.log(`!! loading hourly explorer: ${errs.join(" | ")}`); }
  await ctx.close();
}
await Promise.race([browser.close(),new Promise(r=>setTimeout(r,5000))]);
server.close();
console.log(`\nwrote screenshots to ${OUT}`);
if (failures) { console.error(`${failures} problem(s): page errors or a scenario that did not show what it is there for`); process.exit(1); }
process.exit(0);
