import assert from "node:assert/strict";
import test from "node:test";
import { analyze } from "../src/analysis.js";

const lanes = {
  baseline: "policy", new_session: "identity", device_gap: "device",
  archive_read: "storage", approved: "policy", closed: "policy", other: "device",
};

function event(minute, kind, overrides = {}) {
  return {
    id: `e${minute}`, minute, kind, lane: lanes[kind],
    actor: "reviewer", asset: "desk", ...overrides,
  };
}

const trio = [event(2, "new_session"), event(6, "device_gap"), event(17, "archive_read")];
const read = (...events) => analyze({ events });

test("the cursor includes its own observation and excludes later facts", () => {
  const scenario = { events: [event(0, "baseline"), ...trio, event(21, "approved")] };
  const statuses = ["quiet", "observing", "observing", "review", "explained"];
  for (let index = 0; index < scenario.events.length; index++) {
    const result = analyze(scenario, index);
    assert.equal(result.status, statuses[index]);
    assert.deepEqual(result, read(...scenario.events.slice(0, index + 1)));
    assert.equal(result.eventCount, index + 1);
    assert.equal(result.elapsed, scenario.events[index].minute);
  }
  assert.equal(analyze(scenario, 3).lanes, 4);
  assert.deepEqual(analyze(scenario, 3).evidence, ["e2", "e6", "e17"]);
  assert.deepEqual(analyze(scenario).evidence, ["e2", "e6", "e17", "e21"]);
});

test("invalid or unreadable future records cannot influence an earlier decision", () => {
  const events = [...trio];
  Object.defineProperty(events, 3, { get() { throw new Error("Future accessed"); } });
  assert.deepEqual(analyze({ events }, 2), read(...trio));
});

test("the window includes minute 15 and excludes minute 16", () => {
  assert.equal(read(...trio).status, "review");
  const delayed = read(...trio.slice(0, 2), event(18, "archive_read"));
  assert.equal(delayed.status, "observing");
  assert.deepEqual(delayed.checks.map(check => check.eventId), [null, "e6", "e18"]);
  assert.deepEqual(delayed.checks.map(check => check.met), [false, true, true]);
});

test("open reviews persist while incomplete signals age out", () => {
  const end = event(60, "other");
  assert.equal(read(...trio, end).status, "review");
  const partial = read(...trio.slice(0, 2), end);
  assert.equal(partial.status, "quiet");
  assert.deepEqual(partial.evidence, []);
  assert.equal(read(...trio, event(60, "approved")).status, "explained");
});

test("only correctly ordered signals can complete a review, even with repeats", () => {
  // Compare the engine with a simple ordered-subsequence oracle for every
  // sequence of five observations drawn from the three signal types.
  const kinds = trio.map(item => item.kind);
  for (let n = 0; n < 3 ** 5; n++) {
    const events = Array.from({ length: 5 }, (_, i) =>
      event(i, kinds[Math.floor(n / 3 ** i) % 3]));
    let step = 0;
    for (const item of events) if (item.kind === kinds[step]) step++;
    const result = read(...events);
    assert.equal(result.status === "review", step === 3);
    assert.equal(result.checks.filter(check => check.met).length, result.evidence.length);
  }
});

test("the most recent complete sequence wins over repeated or unrelated events", () => {
  const result = read(...trio, event(20, "new_session"), event(21, "new_session"),
    event(22, "device_gap"), event(23, "new_session"), event(24, "archive_read"));
  assert.deepEqual(result.evidence, ["e21", "e22", "e24"]);
});

test("shared actors, shared assets and ambiguous string joins do not mix evidence", () => {
  for (const replacement of [{ actor: "editor" }, { asset: "press" }]) {
    const result = read(...trio.slice(0, 2), event(17, "archive_read", replacement));
    assert.equal(result.status, "observing");
    assert.deepEqual(result.evidence, ["e2", "e6"]);
    assert.equal(read(...trio, event(18, "approved", replacement)).status, "review");
    assert.equal(read(...trio, event(18, "closed", replacement)).status, "review");
  }
  const first = { actor: "a:b", asset: "c" };
  const second = { actor: "a", asset: "b:c" };
  assert.equal(read(event(0, "new_session", first), event(1, "device_gap", first),
    event(3, "archive_read", second)).status, "observing");
});

test("matching approvals before or after the sequence preserve all three signals", () => {
  for (const events of [[event(0, "approved"), ...trio], [...trio, event(25, "approved")]]) {
    const result = read(...events);
    assert.equal(result.status, "explained");
    assert.deepEqual(result.checks.map(check => check.eventId), ["e2", "e6", "e17"]);
    assert.deepEqual(result.evidence, events.map(item => item.id));
  }
  assert.equal(read(event(0, "approved")).status, "quiet");
  assert.equal(read(event(0, "approved"), event(16, "new_session"),
    event(17, "device_gap"), event(19, "archive_read")).status, "review");
});

test("closure seals the old evidence and any approval for that context", () => {
  const closed = [...trio, event(18, "closed")];
  assert.equal(read(...closed).status, "explained");
  assert.deepEqual(read(...closed).evidence, ["e2", "e6", "e17", "e18"]);
  const next = read(event(1, "approved"), ...closed, event(19, "archive_read"));
  assert.equal(next.status, "observing");
  assert.deepEqual(next.evidence, ["e19"]);
});

test("a newer explained sequence in another context cannot hide an open review", () => {
  const other = { actor: "editor" };
  const result = read(...trio, event(19, "approved", other), event(20, "new_session", other),
    event(21, "device_gap", other), event(22, "archive_read", other));
  assert.equal(result.status, "review");
  assert.deepEqual(result.evidence, ["e2", "e6", "e17"]);
});

test("source observations and other replay results stay independent", () => {
  const scenario = Object.freeze({ events: Object.freeze(trio.map(item => Object.freeze({ ...item }))) });
  const before = analyze(scenario);
  const changed = analyze(scenario);
  changed.checks[0].title = "edited";
  changed.evidence.pop();
  assert.deepEqual(analyze(scenario), before);
});

test("malformed visible data and out-of-range cursors fail explicitly", () => {
  for (const index of [-1, 3, 1.5, NaN, null]) {
    assert.throws(() => analyze({ events: trio }, index), RangeError);
  }
  assert.throws(() => analyze({}), TypeError);
  assert.throws(() => read(), RangeError);
  for (const minute of [-1, 0.5, 61]) {
    assert.throws(() => read(event(minute, "baseline")), RangeError);
  }
  assert.throws(() => read(trio[1], trio[0]), RangeError);
  assert.throws(() => read(trio[0], event(2, "other", { id: "extra" })), RangeError);
  for (const overrides of [{ id: "e2" }, { lane: "invalid" }, { kind: "unknown" },
    { actor: "  " }, { asset: null }, { id: "" }]) {
    assert.throws(() => read(trio[0], event(3, "other", overrides)), TypeError);
  }
});
