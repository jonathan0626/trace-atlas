import test from "node:test";
import assert from "node:assert/strict";
import { analyze } from "../src/analysis.js";
import { cases } from "../src/cases.js";
import { assessment, details, filterEvents, timeline, eventLog } from "../src/views.js";

test("filtering cuts off future observations before matching queries", () => {
  const sample = cases[1];
  assert.deepEqual(filterEvents(sample, 6, "verified", "policy"), []);
  assert.equal(filterEvents(sample, 7, "VERIFIED", "policy")[0].id, "E08");
  assert.deepEqual(filterEvents(sample, 7, "verified", "storage"), []);
  assert.deepEqual(filterEvents(sample, 7, "07:16", "all").map(e => e.id), ["E08"]);
});

test("search combines fields within one visible event and respects quoted phrases", () => {
  const ids = (query, cursor = 8, source = "all") =>
    filterEvents(cases[0], cursor, query, source).map(e => e.id);
  const phrase = 'USER-042  21:11 "check-in overdue"';
  assert.deepEqual(ids(phrase), ["E06"]);
  assert.deepEqual(ids(phrase, 4), []);
  assert.deepEqual(ids(phrase, 8, "policy"), []);
  assert.deepEqual(ids('studio-07 "check-in over'), ["E06"]);
  assert.deepEqual(ids('21:11 "workstation overdue"'), []);
  assert.deepEqual(ids('21:11 workstation overdue'), ["E06"]);
  assert.deepEqual(ids("E01 E02"), []);
  assert.deepEqual(ids('  ""  '), ids(""));
  assert.deepEqual(ids(".*"), []);
});

test("the current cursor has exactly one marker in all 30 frames", () => {
  for (const c of cases) {
    for (const [index] of c.events.entries()) {
      const result = analyze(c, index);
      const graph = timeline(c, index, result);
      assert.equal(graph.match(/aria-current="true"/g)?.length, 1);
      assert.equal(graph.match(/data-seek=/g).length, c.events.length);
      assert.equal(graph.match(/aria-label="[^"]+Jump to event/g)?.length || 0, c.events.length - index - 1);
      assert.doesNotMatch(graph, /NaN|undefined|Infinity/);
      const panel = assessment(c, result);
      for (const id of result.evidence) assert.ok(panel.includes('data-detail="' + id + '"'));
    }
  }
});

test("compact view shows the latest four observations while the log shows every visible one", () => {
  const c = cases[0];
  const result = analyze(c, 8);
  const rows = filterEvents(c, 8, "", "all");
  assert.equal(rows[0].id, "E09");
  const compact = eventLog(c, rows, result, true);
  assert.equal(compact.match(/<tr data-detail/g).length, 4);
  assert.equal(eventLog(c, rows, result, false).match(/<tr data-detail/g).length, 9);
  assert.equal(c.events[0].id, "E01");
});

test("a display label cannot add markup to the table or dialog", () => {
  const event = {...cases[0].events[0], title: 'A "name" <label>', detail: "<example>"};
  const result = analyze(cases[0], 0);
  for (const text of [eventLog(cases[0], [event], result, false), details(cases[0], event, result)]) {
    assert.doesNotMatch(text, /<label>|<example>/);
    assert.ok(text.includes("&lt;label&gt;"));
  }
});
