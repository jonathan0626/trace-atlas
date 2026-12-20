import assert from "node:assert/strict";
import { test } from "node:test";
import { cases } from "../src/cases.js";

const signalLanes = new Map([
  ["new_session", "identity"],
  ["device_gap", "device"],
  ["archive_read", "storage"],
]);
const kinds = new Set([...signalLanes.keys(), "approved", "closed", "baseline", "other"]);
const lanes = new Set(["identity", "device", "storage", "policy"]);
const context = event => [event.actor, event.asset];

test("scenario IDs and UTC timestamps are distinct", () => {
  assert.deepEqual(cases.map(item => item.id), ["CASE-017", "CASE-018", "CASE-019"]);
  assert.equal(new Set(cases.map(item => item.start)).size, cases.length);
  for (const scenario of cases) {
    assert.equal(new Date(scenario.start).toISOString(), scenario.start.replace("Z", ".000Z"));
    assert.ok(scenario.title.trim() && scenario.description.trim());
  }
});

for (const scenario of cases) {
  test(`${scenario.id} has ordered, compact events across all four lanes`, () => {
    const { events } = scenario;
    assert.ok(events.length >= 9 && events.length <= 12);
    assert.deepEqual(new Set(events.map(event => event.lane)), lanes);
    assert.equal(new Set(events.map(event => event.id)).size, events.length);
    let previous = -1;
    for (const event of events) {
      assert.match(event.id, /^E\d{2}$/);
      assert.match(event.actor, /^user-\d{3}$/);
      assert.match(event.asset, /^[a-z]+-\d{2}$/);
      assert.ok(Number.isInteger(event.minute) && event.minute > previous && event.minute <= 30);
      assert.ok(event.title.trim() && event.title.length < 32);
      assert.ok(event.detail.trim() && event.detail.length < 125);
      assert.ok(kinds.has(event.kind));
      if (signalLanes.has(event.kind)) assert.equal(event.lane, signalLanes.get(event.kind));
      previous = event.minute;
    }
  });
}

test("the first case has one unresolved sequence at the intended replay positions", () => {
  const { events } = cases[0];
  assert.deepEqual(events.map(e => e.minute), [0, 2, 4, 6, 9, 11, 13, 15, 18, 20, 22, 24]);
  const signals = events.filter(e => e.kind !== "baseline" && e.kind !== "other");
  assert.deepEqual(signals.map(e => [e.minute, e.kind]), [
    [6, "new_session"], [11, "device_gap"], [18, "archive_read"],
  ]);
  for (const event of signals) assert.deepEqual(context(event), context(signals[0]));
});

test("a later approval references the same reviewer and workstation as the three signals", () => {
  const sequence = cases[1].events.filter(e => signalLanes.has(e.kind) || e.kind === "approved");
  assert.deepEqual(sequence.map(e => e.kind), [...signalLanes.keys(), "approved"]);
  assert.ok(sequence[2].minute - sequence[0].minute <= 15);
  for (const event of sequence) assert.deepEqual(context(event), context(sequence[0]));
});

test("the control case changes actors while holding the asset and time window constant", () => {
  const signals = cases[2].events.filter(e => signalLanes.has(e.kind));
  assert.deepEqual(signals.map(e => e.kind), [...signalLanes.keys()]);
  assert.ok(signals[2].minute - signals[0].minute <= 15);
  assert.equal(new Set(signals.map(e => e.asset)).size, 1);
  assert.equal(signals[0].actor, signals[1].actor);
  assert.notEqual(signals[1].actor, signals[2].actor);
});
