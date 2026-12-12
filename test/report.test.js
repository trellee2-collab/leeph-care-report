const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const care = require("../src/report.js");

const root = path.resolve(__dirname, "..");
const example = JSON.parse(fs.readFileSync(path.join(root, "src/reports/example.json"), "utf8"));
const plus = JSON.parse(fs.readFileSync(path.join(root, "src/reports/_fixture-real-care-plus.json"), "utf8"));
const empty = JSON.parse(fs.readFileSync(path.join(root, "src/reports/_fixture-empty.json"), "utf8"));

function singleMonth(over) {
  return {
    schemaVersion: 2,
    isExample: false,
    client: { name: "Single Month Co", site: "single.example" },
    period: { label: "September 2026", month: "2026-09" },
    plan: { tier: over || "care" },
    history: [
      { month: "2026-08", visits: 100, inquiries: 2 },
      { month: "2026-09", visits: null, inquiries: 4 }
    ],
    health: { status: "unchecked" },
    done: [{ date: "2026-09-02", kind: "edit", minutes: 90, title: "Rewrite", detail: "Services page." }],
    topPages: [],
    suggestion: { headline: "Do not show this", body: "Hidden", minutes: 10 },
    sources: ["Framer Analytics"]
  };
}

test("multi-month normalization sorts latest first and single-month files stay one month", () => {
  const multi = care.normalizeReport(example);
  assert.equal(multi.error, null);
  assert.equal(multi.months.length, 2);
  assert.deepEqual(multi.months.map((m) => m.period.month), ["2026-11", "2026-10"]);
  const one = care.normalizeReport(plus);
  assert.equal(one.months.length, 1);
  assert.equal(one.months[0].period.month, "2026-10");
});

test("latest month is the default and month= selects a known month", () => {
  const latest = care.present(example, null);
  assert.equal(latest.activeMonth, "2026-11");
  assert.equal(latest.kpis.visits.value, "614");
  assert.equal(latest.kpis.inquiries.value, "11");
  assert.equal(latest.showSwitcher, true);
  const oct = care.present(example, "2026-10");
  assert.equal(oct.activeMonth, "2026-10");
  assert.equal(oct.kpis.visits.value, "539");
  assert.equal(oct.kpis.inquiries.value, "8");
  assert.equal(oct.history[0].month, "2026-05");
  assert.equal(oct.history[0].visits, 385);
  assert.equal(oct.history[0].inquiries, 5);
  const unknown = care.present(example, "2026-01");
  assert.equal(unknown.activeMonth, "2026-11");
  const single = care.present(plus, null);
  assert.equal(single.showSwitcher, false);
});

test("client wins over report and bad slugs are rejected", () => {
  assert.deepEqual(care.parseSearch(""), { kind: "landing" });
  assert.deepEqual(care.parseSearch("?client=example").kind, "report");
  assert.equal(care.parseSearch("?client=example").slug, "example");
  assert.equal(care.parseSearch("?report=example").param, "report");
  const both = care.parseSearch("?report=other&client=example");
  assert.equal(both.slug, "example");
  assert.equal(both.param, "client");
  for (const bad of ["../x", "..", "Example", "a/b", "has.dot", "a".repeat(81), ""]) {
    const key = bad === "" ? "client" : "client";
    const parsed = care.parseSearch("?client=" + encodeURIComponent(bad));
    assert.equal(parsed.kind, "error", bad);
    assert.equal(care.SLUG.test(bad), false);
  }
  assert.equal(care.parseSearch("?report=../secret").kind, "error");
  assert.equal(care.parseSearch("?client=ok_name-1").slug, "ok_name-1");
});

test("Care and Care Plus tier rules, including the carePlus alias", () => {
  const careTier = care.resolveTier("care");
  assert.equal(careTier.badge, "Care · $129/mo");
  assert.equal(careTier.includedMin, 60);
  assert.equal(careTier.response, "2-business-day");
  assert.match(care.present(example).terms.join(" · "), /1 hr edits included/);
  assert.match(care.present(example).terms.join(" · "), /30 days' notice/);
  assert.match(care.present(example).terms.join(" · "), /Extra edits \$75\/hr/);
  const plusTier = care.resolveTier("care-plus");
  const alias = care.resolveTier("carePlus");
  assert.equal(plusTier.badge, "Care Plus · $249/mo");
  assert.equal(alias.includedMin, 180);
  assert.equal(plusTier.response, "1-business-day");
  const view = care.present(plus);
  assert.equal(view.badge, "Care Plus · $249/mo");
  assert.equal(view.showBanner, false);
  assert.equal(view.kpis.edits.cap, 180);
});

test("missing values render Not available and never a fake zero", () => {
  const view = care.present(empty);
  assert.equal(view.kpis.visits.value, "Not available");
  assert.equal(view.kpis.inquiries.value, "Not available");
  assert.notEqual(view.kpis.visits.value, "0");
  assert.notEqual(view.kpis.inquiries.value, "0");
  assert.equal(view.kpis.health.label, "Not checked");
  assert.equal(view.kpis.edits.figure, "0");
  assert.equal(view.kpis.edits.used, 0);
  const gapped = care.present(plus);
  assert.equal(gapped.history.find((r) => r.month === "2026-07").visits, null);
  assert.equal(care.fmtCount(null), "Not available");
  assert.equal(care.fmtCount(undefined), "Not available");
  assert.equal(care.fmtCount(0), "0");
});

test("over-hours calculation uses included minutes from the tier", () => {
  const view = care.present(plus);
  assert.equal(view.kpis.edits.used, 190);
  assert.equal(view.kpis.edits.over, 10);
  assert.match(view.kpis.edits.sub, /10 min over/);
  assert.match(view.kpis.edits.sub, /\$75\/hr/);
  const under = care.present(example, "2026-11");
  assert.equal(under.kpis.edits.used, 35);
  assert.equal(under.kpis.edits.cap, 60);
  assert.equal(under.kpis.edits.over, 0);
  assert.match(under.kpis.edits.sub, /25 min remaining/);
});

test("suggestion content is omitted even when the JSON includes it", () => {
  assert.ok(example.months[0].suggestion.headline);
  const nov = care.present(example, "2026-11");
  const oct = care.present(example, "2026-10");
  const dumped = JSON.stringify({ nov, oct, plus: care.present(plus) });
  assert.equal(nov.showSuggestion, false);
  assert.equal(oct.showSuggestion, false);
  assert.equal(dumped.includes("Do not show this"), false);
  assert.equal(dumped.includes("must not render"), false);
  assert.equal(dumped.includes("Add two recent patio photos"), false);
  assert.equal(dumped.includes("Suggestion for"), false);
});

test("example file is labeled as an example and has both sample months", () => {
  assert.equal(example.isExample, true);
  assert.equal(example.months.length, 2);
  const nov = care.present(example);
  assert.equal(nov.showBanner, true);
  assert.match(nov.title, /^Example care report/);
  assert.equal(nov.kpis.visits.pill.text, "↑ +14% vs Oct");
  assert.equal(nov.kpis.inquiries.pill.text, "↑ +3 vs Oct");
  assert.match(nov.takeaway, /grew 50%/);
  assert.match(nov.takeaway, /11 inquiries in November/);
});

test("published copy has no Charlotte", () => {
  const files = [
    "src/index.html",
    "src/report.js",
    "src/report.css",
    "src/reports/example.json",
    "src/reports/_fixture-real-care-plus.json",
    "src/reports/_fixture-empty.json"
  ];
  for (const file of files) {
    const text = fs.readFileSync(path.join(root, file), "utf8");
    assert.equal(/Charlotte/i.test(text), false, file);
  }
});

test("chart line breaks at null visits", () => {
  const rows = care.present(plus).history;
  const model = care.chartModel(rows, "2026-10", 640);
  assert.ok(model.segments.length >= 2);
  const joined = model.segments.map((s) => s.map((p) => p.v).join(",")).join("|");
  assert.equal(joined.includes("null"), false);
  assert.equal(model.segments.some((s) => s.some((p) => p.v === 220)), true);
  assert.equal(model.segments.some((s) => s.some((p) => p.v === 260)), true);
});

test("report view logo markup reserves width and height", () => {
  const src = fs.readFileSync(path.join(root, "src/report.js"), "utf8");
  const start = src.indexOf("function renderReport");
  assert.ok(start > 0);
  const end = src.indexOf("function chartRow", start);
  const block = src.slice(start, end);
  assert.match(block, /img\.width\s*=\s*138/);
  assert.match(block, /img\.height\s*=\s*34/);
});

test("chart month hit targets are at least 48px wide at a 390px chart", () => {
  const months = care.present(example, "2026-10").history.length;
  assert.equal(months, 6);
  const colW = care.chartHitColWidth(months, 390);
  assert.ok(colW >= 48, "colW was " + colW);
});
