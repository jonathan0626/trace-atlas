/**
 * A point-in-time reading of a synthetic incident. All decisions are derived
 * from the visible prefix. Rewinding cannot retain a later decision.
 */
const WINDOW_MINUTES = 15;
const STEPS = [
  { id: "new_session", title: "New session" },
  { id: "device_gap", title: "Device check-in gap" },
  { id: "archive_read", title: "Archive read" },
];
const ORDER = new Map(STEPS.map(({ id }, rank) => [id, rank]));
const KINDS = new Set([...ORDER.keys(), "baseline", "other", "approved", "closed"]);
const LANES = new Set(["identity", "device", "storage", "policy"]);

function visibleEvents(scenario, index) {
  const events = scenario?.events;
  if (!Array.isArray(events)) throw new TypeError("Expected an event array.");
  if (!Number.isInteger(index) || index < 0 || index >= events.length) {
    throw new RangeError("Select an event in the scenario.");
  }

  const prefix = events.slice(0, index + 1);
  const ids = new Set();
  let previous = -1;
  for (const event of prefix) {
    for (const field of ["id", "actor", "asset"]) {
      if (typeof event?.[field] !== "string" || !event[field].trim()) {
        throw new TypeError(`Missing event ${field}.`);
      }
    }
    if (ids.has(event.id)) throw new TypeError("Event IDs must be unique.");
    ids.add(event.id);
    if (!Number.isInteger(event.minute) || event.minute <= previous || event.minute > 60) {
      throw new RangeError("Event minutes must increase strictly from 0 to 60.");
    }
    previous = event.minute;
    if (!LANES.has(event.lane) || !KINDS.has(event.kind)) {
      throw new TypeError("Unknown event lane or kind.");
    }
  }
  return prefix;
}

function groupEvents(events) {
  const groups = new Map();
  for (const event of events) {
    if (event.kind === "baseline" || event.kind === "other") continue;
    // Tuple encoding keeps pairs distinct even when names contain delimiters.
    const key = JSON.stringify([event.actor, event.asset]);
    let group = groups.get(key);
    if (!group || group.closure) {
      group = { signals: [], approvals: [], closure: null };
      groups.set(key, group);
    }
    if (event.kind === "approved") group.approvals.push(event);
    else if (event.kind === "closed") group.closure = event;
    else group.signals.push(event);
  }
  return groups.values();
}

// Search for each predecessor separately. A second session between a device
// gap and a read must not hide the earlier session that fits the sequence.
function chainEndingAt(signals, end, earliest) {
  const chain = [signals[end]];
  let before = end;
  for (let step = ORDER.get(signals[end].kind) - 1; step >= 0; step--) {
    for (let i = before - 1; i >= 0 && signals[i].minute >= earliest; i--) {
      if (signals[i].kind !== STEPS[step].id) continue;
      chain.unshift(signals[i]);
      before = i;
      break;
    }
  }
  return chain;
}

function strongestChain(signals, now) {
  let best = [];
  for (let end = signals.length - 1; end >= 0; end--) {
    // A complete sequence stays on the record. Partial observations age out.
    const last = signals[end];
    if (last.kind === "archive_read") {
      const chain = chainEndingAt(signals, end, last.minute - WINDOW_MINUTES);
      if (chain.length === STEPS.length) return chain;
    }
    if (last.minute < now - WINDOW_MINUTES) continue;
    const recent = chainEndingAt(signals, end, now - WINDOW_MINUTES);
    if (recent.length > best.length) best = recent;
  }
  return best;
}

function selectContext(events, now) {
  const candidates = [];
  for (const group of groupEvents(events)) {
    const chain = strongestChain(group.signals, now);
    if (!chain.length) continue;
    // A recent prior approval can explain activity. A later approval can
    // resolve an open review even after the correlation interval has passed.
    const approval = group.approvals.findLast(event =>
      event.minute >= chain[0].minute - WINDOW_MINUTES);
    const resolution = group.closure ?? approval;
    const complete = chain.length === STEPS.length;
    const status = resolution ? "explained" : complete ? "review" : "observing";
    const evidence = [...chain, approval, group.closure]
      .filter(Boolean)
      .sort((a, b) => a.minute - b.minute);
    candidates.push({ status, chain, resolution, evidence });
  }
  // Open reviews take precedence. Otherwise prefer stronger evidence,
  // breaking ties by the most recent relevant observation.
  candidates.sort((a, b) =>
    Number(b.status === "review") - Number(a.status === "review") ||
    b.chain.length - a.chain.length ||
    b.evidence.at(-1).minute - a.evidence.at(-1).minute);
  return candidates[0] ?? { status: "quiet", chain: [], evidence: [] };
}

function partialExplanation(chain, events) {
  const [first, second] = chain;
  if (first.kind === "new_session" && second?.kind === "device_gap") {
    const read = events.findLast(event =>
      event.kind === "archive_read" && event.minute > second.minute &&
      event.minute - first.minute <= WINDOW_MINUTES);
    if (read && read.actor !== first.actor) {
      return "The archive read belongs to a different account. It cannot complete this sequence.";
    }
    if (read && read.asset !== first.asset) {
      return "The archive read occurred on a different asset. It cannot complete this sequence.";
    }
    return "A new session and a device check-in gap share one account and asset. No matching read has appeared.";
  }
  return "A review requires all three signals in order for one account and asset within 15 minutes.";
}

function summarize({ status, chain, resolution }, events) {
  if (status === "review") {
    const span = chain.at(-1).minute - chain[0].minute;
    return {
      headline: "3 signals linked",
      explanation: `All three events share one account and asset across ${span} minutes. No matching approval is on record.`,
    };
  }
  if (status === "explained") {
    return resolution.kind === "closed" ? {
      headline: "Review closed",
      explanation: "A closure record ends this review. The supporting observations remain visible.",
    } : {
      headline: "Approval matched",
      explanation: "An approval for the same actor and asset accounts for the observed activity.",
    };
  }
  if (status === "observing") {
    return {
      headline: chain.length === 1 ? "1 signal observed" : "2 signals linked",
      explanation: partialExplanation(chain, events),
    };
  }
  return {
    headline: "No active signals",
    explanation: "No open sequence or recent signal requires attention at this point in the replay.",
  };
}

// The dashboard and printable report must both link to the record behind the
// headline first. A closure can follow an approval for the same sequence.
export function linkedDecisions(events, analysis) {
  return events.slice(0, analysis.eventCount)
    .filter(event => (event.kind === "approved" || event.kind === "closed") &&
      analysis.evidence.includes(event.id))
    .reverse();
}

/** Return a fresh decision for the selected event (zero-based, inclusive). */
export function analyze(scenario, index = scenario?.events?.length - 1) {
  const events = visibleEvents(scenario, index);
  const elapsed = events.at(-1).minute;
  const context = selectContext(events, elapsed);
  const checks = STEPS.map(step => {
    const match = context.chain.find(event => event.kind === step.id);
    return { ...step, met: Boolean(match), eventId: match?.id ?? null };
  });
  return {
    status: context.status,
    ...summarize(context, events),
    evidence: context.evidence.map(event => event.id),
    checks,
    lanes: new Set(events.map(event => event.lane)).size,
    elapsed,
    eventCount: events.length,
  };
}
