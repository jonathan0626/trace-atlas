import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { cases } from "../src/cases.js";
import { makeReport } from "../src/report.js";
import { assessment } from "../src/views.js";

function fixture() {
  const entries = [
    [0, "identity", "new_session", "Session opened"],
    [2, "device", "device_gap", "Missing device report"],
    [5, "storage", "archive_read", "Collection opened"],
    [6, "policy", "approved", "Later decision"],
  ];
  return {
    id: "CASE-101", title: "Overnight studio activity",
    start: "2026-02-28T23:56:00Z", description: "Hidden case summary",
    events: entries.map(([minute, lane, kind, title], i) => ({
      id: `row-${i}`, minute, lane, kind, title,
      actor: "artist-03", asset: "desk-2", detail: `Observation ${i}`,
      scratch: "Unpublished annotation",
    })),
  };
}

test("exports contain exactly the information available at the chosen step", () => {
  const current = fixture();
  const shorter = fixture();
  shorter.events.pop();
  for (const format of ["json", "html"]) {
    const result = makeReport(current, 2, format);
    assert.equal(result, makeReport(shorter, 2, format));
    assert.doesNotMatch(result, /Later decision|row-3|Unpublished annotation|Hidden case summary/);
  }
  assert.deepEqual(current, fixture());
});

test("JSON records the UTC date change, review evidence and later explanation", () => {
  const replay = fixture();
  const report = JSON.parse(makeReport(replay, 2, "json"));
  assert.equal(report.through, "2026-03-01T00:01:00.000Z");
  assert.equal(report.events.length, 3);
  assert.equal(report.events.at(-1).observedAt, report.through);
  assert.equal(report.analysis.status, "review");
  assert.deepEqual(report.analysis.evidence, ["row-0", "row-1", "row-2"]);
  assert.equal(JSON.parse(makeReport(replay, 3)).analysis.status, "explained");
});

test("every evidence link in the printable report targets a visible observation", () => {
  const html = makeReport(fixture(), 2, "html");
  const anchors = [...html.matchAll(/href="#(event-\d+)"/g)].map(match => match[1]);
  assert.deepEqual(anchors, ["event-1", "event-2", "event-3"]);
  for (const id of anchors) assert.ok(html.includes(`id="${id}"`));
  assert.match(html, /2026-03-01 00:01/);
  assert.doesNotMatch(html, /<script|<link|<img|https?:/i);
});

function checkEvidence(scenario, index) {
  const { analysis, events } = JSON.parse(makeReport(scenario, index));
  const html = makeReport(scenario, index, "html");
  const panel = assessment(scenario, analysis);
  const expected = [...analysis.evidence].sort();
  const targets = [...html.matchAll(/href="#event-(\d+)"/g)].map(([, position]) => {
    assert.ok(html.includes(`id="event-${position}"`));
    return events[Number(position) - 1].id;
  });
  const buttons = [...panel.matchAll(/data-detail="([^"]+)"/g)].map(([, id]) => id);
  assert.deepEqual(targets.sort(), expected, "HTML evidence at " + scenario.id + " step " + (index + 1));
  assert.deepEqual(buttons.sort(), expected, "Dashboard evidence at " + scenario.id + " step " + (index + 1));
  return { html, panel };
}

test("the dashboard and HTML report link exactly the JSON evidence at every replay step", () => {
  for (const scenario of cases) {
    for (const index of scenario.events.keys()) checkEvidence(scenario, index);
  }
});

test("a closure leads back to its own record while preserving the matching approval", () => {
  const scenario = fixture();
  const approval = scenario.events.at(-1);
  scenario.events.push(
    { ...approval, id: "another", minute: 7, actor: "studio-04" },
    { ...approval, id: "closure", minute: 8, kind: "closed", title: "Review complete" },
  );
  const { html, panel } = checkEvidence(scenario, 5);
  assert.match(html, /href="#event-6"[^>]*>closure/);
  assert.match(panel, /data-detail="closure".*View closure record.*View approval record/s);
  const rewound = checkEvidence(scenario, 3);
  assert.doesNotMatch(rewound.html + rewound.panel, /Review complete|closure/);
});

test("an earlier approval links to its position, including when some checks are pending", () => {
  const scenario = fixture();
  const approval = scenario.events.pop();
  scenario.events[0].minute = 1;
  scenario.events.unshift({ ...approval, minute: 0 });
  const { html } = checkEvidence(scenario, 1);
  assert.match(html, /href="#event-1"[^>]*>row-3/);
  checkEvidence(scenario, 3);
});

test("pending checks and decision links never look ahead for missing records", () => {
  const scenario = fixture();
  Object.defineProperty(scenario.events, 1, { get() { throw new Error("Future accessed"); } });
  checkEvidence(scenario, 0);
});

test("case and event text display literally in HTML", () => {
  const replay = fixture();
  replay.title = 'Early </title> & "later"';
  replay.events[0].detail = "<em>Example</em>";
  const html = makeReport(replay, 0, "html");
  assert.ok(html.includes("Early &lt;/title&gt; &amp; &quot;later&quot;"));
  assert.ok(html.includes("&lt;em&gt;Example&lt;/em&gt;"));
  assert.doesNotMatch(html, /<em>/);
});

test("invalid indices and unknown formats reject rather than exporting a full case", () => {
  for (const index of [-1, 0.25, 4, "1", NaN]) {
    assert.throws(() => makeReport(fixture(), index, "json"), RangeError);
  }
  assert.throws(() => makeReport(fixture(), 0, "csv"), TypeError);
});

const cli = fileURLToPath(new URL("../cli.js", import.meta.url));
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", timeout: 5000 });

test("CLI uses one-based steps and offers both export formats", () => {
  const list = run("--list");
  assert.equal(list.status, 0);
  assert.match(list.stdout, /CASE-017/);
  const first = run("CASE-017", "--step", "1");
  assert.equal(first.status, 0);
  assert.equal(JSON.parse(first.stdout).events.length, 1);
  const html = run("CASE-017", "--format", "html");
  assert.equal(html.status, 0);
  assert.match(html.stdout, /^<!doctype html>/i);
});

test("invalid CLI arguments never print a partial report", () => {
  for (const args of [["CASE-017", "--step", "0"], ["CASE-017", "--step", "1.5"], ["missing"]]) {
    const result = run(...args);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, "");
    assert.ok(result.stderr);
  }
});
