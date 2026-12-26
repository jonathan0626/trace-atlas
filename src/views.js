import { linkedDecisions } from "./analysis.js";
import { icon } from "./icons.js";

const laneInfo = {
  identity: ["Identity", "Fingerprint"],
  device: ["Device", "Monitor"],
  storage: ["Storage", "Database"],
  policy: ["Policy", "ShieldCheck"],
};
const states = { review: "Needs review", observing: "Observing", explained: "Explained", quiet: "Quiet" };
export const count = n => String(n).padStart(2, "0");
export const clock = (scenario, minute) =>
  new Date(Date.parse(scenario.start) + minute * 60000).toISOString().slice(11, 16);

export function escape(value) {
  const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(value).replace(/[&<>"']/g, c => entities[c]);
}

export function facts(scenario) {
  const { events } = scenario;
  const parts = [
    ["Clock3", `${clock(scenario, 0)} – ${clock(scenario, events.at(-1).minute)} UTC`],
    ["Layers", `${events.length} events`],
    ["Cable", `${new Set(events.map(e => e.lane)).size} sources`],
  ];
  return parts.map(([name, text]) => `<span>${icon(name, 15)}${text}</span>`).join("");
}

function laneTag(lane, size = 16) {
  const [title, glyph] = laneInfo[lane];
  return `<span class="lane ${lane}">${icon(glyph, size)}${title}</span>`;
}

function connection(a, b) {
  const mid = (a.x + b.x) / 2;
  return `M${a.x} ${a.y} C${mid} ${a.y} ${mid} ${b.y} ${b.x} ${b.y}`;
}

// The track uses minutes for spacing. The playback control uses discrete events.
export function timeline(scenario, index, result) {
  const { events } = scenario;
  const duration = events.at(-1).minute;
  const lanes = Object.keys(laneInfo);
  const markers = events.map((event, i) => ({
    x: event.minute / duration * 100,
    y: (lanes.indexOf(event.lane) + 0.5) * 25,
    linked: result.evidence.includes(event.id),
    current: i === index,
    pending: i > index,
    time: clock(scenario, event.minute),
    event,
  }));
  const selected = markers[index];
  const linked = markers.filter(m => m.linked);
  const path = linked.slice(1).map((p, i) => connection(linked[i], p)).join(" ");
  const step = duration % 6 === 0 ? duration / 6 : duration / 4;
  const ticks = Array.from({length: Math.round(duration / step) + 1}, (_, i) => {
    const minute = Math.round(i * step);
    const x = minute / duration * 100;
    return `<div class="tick" style="left:${x}%"><time>${clock(scenario, minute)}</time></div>`;
  }).join("");
  const dots = markers.map((m, i) => {
    const label = m.time + " · " + (m.pending ? "Jump to event " + (i + 1) : m.event.title);
    const type = m.linked ? "signal" : m.pending ? "queued" : "ordinary";
    return `<button data-seek="${i}" class="point ${type}"
      aria-label="${escape(label)}" title="${escape(label)}" aria-current="${m.current}"
      style="left:${m.x}%;top:${m.y}%"><i></i></button>`;
  }).join("");
  return `<div class="lane-names">${lanes.map(lane => laneTag(lane, 17)).join("")}</div>
    <div class="tracks">
      ${ticks}
      <svg class="links" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        ${lanes.map((_, i) => `<path d="M0 ${12.5 + i * 25} h100" />`).join("")}
        ${path ? `<path class="glow" d="${path}"/><path class="route" d="${path}"/>` : ""}
      </svg>
      <div class="cursor" style="left:${selected.x}%"><span>${selected.time}</span></div>
      ${dots}
    </div>`;
}

export function assessment(scenario, result) {
  const visible = new Map(scenario.events.slice(0, result.eventCount).map(event => [event.id, event]));
  const rows = result.checks.map(check => {
    const event = visible.get(check.eventId);
    if (!event) return `<div class="criterion"><i></i>${escape(check.title)}<small>Pending</small></div>`;
    return `<button class="criterion met" data-detail="${escape(event.id)}"><i>${icon("Check", 13)}</i>
      ${escape(check.title)}<time>${clock(scenario, event.minute)}</time>${icon("ChevronRight", 14)}</button>`;
  }).join("");
  const context = visible.get(result.evidence[0]);
  const decisions = linkedDecisions(scenario.events, result).map(event => {
    const label = event.kind === "approved" ? "approval" : "closure";
    return `<button class="method" data-detail="${escape(event.id)}">${icon("CircleCheck", 16)}View ${label} record ${icon("ChevronRight", 15)}</button>`;
  }).join("");
  return `<div class="card-top"><h2>Assessment</h2>
      <span class="badge ${result.status}"><i></i>${states[result.status]}</span></div>
    <div class="insight">
      <h3>${escape(result.headline)}</h3>
      <p>${escape(result.explanation)}</p>
    </div>
    <div class="checks">${rows}</div>
    ${context ? `<div class="context">
      <span>${icon("UserRound", 14)}${escape(context.actor)}</span>
      <span>${icon("Monitor", 14)}${escape(context.asset)}</span>
    </div>` : ""}
    ${decisions || `<button class="method" data-action="guide">${icon("Network", 16)}How signals are linked ${icon("ChevronRight", 15)}</button>`}`;
}

export function filterEvents(scenario, index, query, source) {
  // A closing quote is optional while typing. Each phrase must stay in one
  // field, but the terms may span multiple fields of the same event.
  const terms = query.toLowerCase().split('"').flatMap((part, i) =>
    i % 2 ? [part.trim()] : part.split(/\s+/)).filter(Boolean);
  return scenario.events.slice(0, index + 1).reverse().filter(e => {
    if (source !== "all" && source !== e.lane) return false;
    if (!terms.length) return true;
    const fields = [e.id, e.actor, e.asset, e.title, e.lane, e.detail, clock(scenario, e.minute)]
      .map(value => value.toLowerCase());
    return terms.every(term => fields.some(value => value.includes(term)));
  });
}

export function eventLog(scenario, matches, result, compact) {
  if (!matches.length) return `<div class="empty">No events match your filters.
    <button data-action="reset">Clear filters</button></div>`;
  const rows = compact ? matches.slice(0, 4) : matches;
  return `<table aria-label="Events at this point in the replay">
    <thead><tr><th>Time <span>UTC</span></th><th>Event</th><th>Source</th>
    <th>Account</th><th>Device</th><th aria-label="Details"></th></tr></thead>
    <tbody>${rows.map(e => `<tr data-detail="${escape(e.id)}">
      <td>${clock(scenario, e.minute)}</td>
      <td><button class="event-name" title="${escape(e.title)}">
        <i class="key ${result.evidence.includes(e.id) ? "signal" : "ordinary"}"></i>
        <span>${escape(e.title)}</span></button></td>
      <td>${laneTag(e.lane, 15)}</td><td>${escape(e.actor)}</td><td>${escape(e.asset)}</td>
      <td>${icon("ChevronRight", 16)}</td>
    </tr>`).join("")}</tbody></table>
    ${compact && matches.length > rows.length
      ? `<a class="more" href="#events">View all ${matches.length} events ${icon("ArrowRight", 15)}</a>` : ""}`;
}

export function details(scenario, event, result) {
  const linked = result.evidence.includes(event.id);
  return `<div class="detail-title">${laneTag(event.lane)}<time>${clock(scenario, event.minute)} UTC</time></div>
    <h3>${escape(event.title)}</h3><p>${escape(event.detail)}</p>
    <dl>${[["Event ID", event.id], ["Account", event.actor], ["Device", event.asset],
      ["Current assessment", linked ? "Linked evidence" : "Context only"]].map(([k, v]) =>
        `<div><dt>${k}</dt><dd>${escape(v)}</dd></div>`).join("")}</dl>
    <button class="primary wide" data-jump="${escape(event.id)}">${icon("Activity")}Jump to this event</button>`;
}

export function library(cases, active) {
  return cases.map((scenario, i) => `<button class="case-option" data-case="${i}">
      <span><small>${escape(scenario.id)} · ${scenario.events.length} events ${i === active ? "· Current" : ""}</small>
      <strong>${escape(scenario.title)}</strong>${escape(scenario.description)}</span>
      ${icon("ChevronRight")}
    </button>`).join("");
}

export function exportOptions(scenario, index) {
  return `<p>The report includes the first ${index + 1} of ${scenario.events.length} events
    through ${clock(scenario, scenario.events[index].minute)} UTC. Table filters do not affect exports.</p>
    <button class="choice" data-export="html">${icon("FileText", 22)}
      <span><strong>HTML report</strong>Printable summary with evidence links</span>${icon("Download")}</button>
    <button class="choice" data-export="json">${icon("FileJson", 22)}
      <span><strong>JSON data</strong>Observations and assessment details</span>${icon("Download")}</button>
    <h3><label for="share-link">Share ${escape(scenario.id)} · Step ${index + 1}</label></h3>
    <div class="share-row">
      <input id="share-link" readonly>
      <button class="primary" data-action="copy">Copy link</button>
    </div>
    <p id="share-status" role="status">Opens the public demo without your filters.</p>`;
}

export const guide = `<p>These three fictional cases use a deterministic rule. No live devices or accounts are connected.</p>
  <h3>Follow the sequence</h3>
  <p>A new session, a missing device check-in and an archive read must occur in order for the same account and device within 15 minutes.</p>
  <h3>Review the context</h3>
  <p>A completed sequence stays open for review until a matching approval or closure explains it. A review flag alone cannot prove misuse.</p>
  <h3>Find an event</h3>
  <p>Combine a time, account, device or phrase. Try <strong>user-042 21:11 "check-in overdue"</strong> in CASE-017. All terms must match one event visible at the current step.</p>
  <h3>Move through time</h3>
  <p>Select a point on the timeline to jump to it. Choose a linked signal or event row for details. The assessment only uses events up to the cursor.</p>
  <div class="keys"><kbd>Space</kbd> Play or pause <kbd>←</kbd><kbd>→</kbd> Step</div>`;
