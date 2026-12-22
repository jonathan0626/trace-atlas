import assert from "node:assert/strict";
import { test } from "node:test";
import { cases } from "../src/cases.js";
import { caseStart, createNavigation, fragment, parsePosition, routeNames, shareLink } from "../src/navigation.js";
import { makeReport } from "../src/report.js";

test("links round-trip every view, case and step without filter or local URL data", () => {
  for (const route of routeNames) {
    for (const [active, scenario] of cases.entries()) {
      for (const index of scenario.events.keys()) {
        const position = { route, active, index };
        const link = shareLink({ ...position, query: "personal note", source: "identity", path: "file:///demo" });
        assert.equal(link, `https://jonathan0626.github.io/trace-atlas/#${route}/${scenario.id}/${index + 1}`);
        assert.deepEqual(parsePosition(new URL(link).hash), position);
      }
    }
  }
});

test("legacy links and malformed positions use a known decision point", () => {
  for (const route of routeNames) {
    assert.deepEqual(parsePosition("#" + route), { route, active: 0, index: 8 });
  }
  for (const hash of ["", "#unknown", "#replay/CASE-100/1"]) {
    assert.deepEqual(parsePosition(hash), caseStart(0));
  }
  for (const step of ["", "0", "-1", "3.5", "1e0", "10", "8/extra", "1?query=note"]) {
    assert.deepEqual(parsePosition("#events/CASE-018/" + step), { route: "events", active: 1, index: 6 });
  }
});

test("the two README links export the before and after assessments", () => {
  for (const [step, status] of [[7, "review"], [8, "explained"]]) {
    const { active, index } = parsePosition("#replay/CASE-018/" + step);
    const report = JSON.parse(makeReport(cases[active], index));
    assert.equal(report.events.length, step);
    assert.equal(report.analysis.status, status);
  }
});

function browser(hash) {
  const entries = [{ hash, state: null }];
  let cursor = 0;
  return {
    get hash() { return entries[cursor].hash; },
    get state() { return entries[cursor].state; },
    replaceState(state, title, hash) { entries[cursor] = { hash, state }; },
    pushState(state, title, hash) { entries.splice(++cursor, Infinity, { hash, state }); },
    back() { cursor--; },
    forward() { cursor++; },
    entries,
  };
}

test("playback replaces a single entry and event jumps preserve each view's private filters", () => {
  const tab = browser("#replay/CASE-018/2");
  const nav = createNavigation(tab, tab);
  const start = nav.restore();
  for (let index = 2; index < 8; index++) nav.sync({ ...start, index });
  assert.equal(tab.entries.length, 1);
  assert.equal(tab.hash, "#replay/CASE-018/8");

  nav.remember("personal note", "identity");
  const log = { route: "events", active: 1, index: 7 };
  nav.visit(log);
  assert.equal(nav.restore().query, "personal note");
  nav.remember("reviewer", "identity");
  const jump = { route: "replay", active: 1, index: 2 };
  nav.visit(jump, false);
  assert.deepEqual(nav.restore(), { ...jump, query: "", source: "all" });
  assert.equal(tab.entries.length, 3);
  assert.doesNotMatch(JSON.stringify(tab.entries), /personal|reviewer|identity/);

  tab.back();
  assert.deepEqual(nav.restore(), { ...log, query: "reviewer", source: "identity" });
  tab.back();
  assert.equal(nav.restore().query, "personal note");
  tab.forward();
  assert.equal(nav.restore().query, "reviewer");
  const reload = createNavigation(tab, tab);
  assert.deepEqual(reload.restore(), { ...log, query: "", source: "all" });
  assert.equal(tab.hash, fragment(log));
});
