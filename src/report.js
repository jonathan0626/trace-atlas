import { analyze, linkedDecisions } from "./analysis.js";

const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escape = text => String(text).replace(/[&<>"']/g, ch => entities[ch]);

// Restrict both the analysis input and the exported fields to this point in time.
// A case description may contain spoilers and UI state can include private notes.
function snapshot(scenario, index) {
  if (!Number.isInteger(index) || index < 0 || index >= scenario.events.length) {
    throw new RangeError("Choose a visible event index.");
  }
  const { id, title, start } = scenario;
  const epoch = Date.parse(start);
  const events = scenario.events.slice(0, index + 1).map(event => {
    const { id, minute, lane, title, detail, actor, asset, kind } = event;
    const observedAt = new Date(epoch + minute * 60_000).toISOString();
    return { id, minute, observedAt, lane, title, detail, actor, asset, kind };
  });
  const metadata = { id, title, start };
  return {
    schemaVersion: 1,
    synthetic: true,
    case: metadata,
    through: events.at(-1).observedAt,
    analysis: analyze({ ...metadata, events }, index),
    events,
  };
}

const styles = `
* { box-sizing: border-box }
:root {
  --ink: #0a1a25; --accent: #127c70; --muted: #516472; --line: #d7e2e2;
  font: 15px/1.5 system-ui, sans-serif; color: var(--ink);
}
body { margin: 0; background: #eef3f5 }
main { max-width: 970px; margin: 36px auto; background: white; border-radius: 18px; overflow-wrap: anywhere }
header { background: var(--ink); color: white; padding: 32px 5%; border-radius: 18px 18px 0 0 }
h1, h2, h3, p, ol, dl, dd { margin: 0 }
h1 { font-size: clamp(26px, 5vw, 38px); line-height: 1.15; letter-spacing: -.035em; margin: 22px 0 10px }
h2 { font-size: 21px; letter-spacing: -.025em }
h3 { font-size: 16px; letter-spacing: -.015em }
code, time { font: 13px/1.5 ui-monospace, Consolas, monospace }
time { font-variant-numeric: tabular-nums }
header time { color: #c8d9dc }
.bar, .brand, .labels { display: flex; flex-wrap: wrap; gap: 8px 12px; align-items: center }
.bar { justify-content: space-between }
.brand { font-size: 18px; font-weight: 660; letter-spacing: -.03em }
.brand::before {
  content: ""; width: 8px; height: 8px; border-radius: 50%; margin-left: 6px;
  background: #62e5ca; box-shadow: 0 0 0 3px var(--ink), 0 0 0 5px #62e5ca;
}
section, footer { margin: 0 5%; padding: 24px 0; border-bottom: 1px solid var(--line) }
.status, .linked, dt { font-size: 12px; font-weight: 680; text-transform: uppercase; letter-spacing: .07em }
.status, .linked { color: var(--accent); background: #e5f7f2; padding: 3px 8px; border-radius: 5px }
.review { color: #854100; background: #fff0d3 }
p, dt, .labels, footer { color: var(--muted) }
p { margin-top: 6px }
dl { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; margin-top: 20px }
dl div { border-left: 2px solid var(--line); padding-left: 14px }
.decision { grid-column: 1 / -1; border-color: var(--accent) }
dd { margin-top: 5px }
a, li time { color: var(--accent); font-weight: 650; text-underline-offset: 3px }
ol { list-style: none; padding: 0; margin-top: 4px }
li { padding: 17px 0; display: grid; grid-template-columns: 112px 1fr; gap: 10px; border-bottom: 1px solid var(--line) }
li:last-child { border: 0; padding-bottom: 0 }
li:target { outline: 2px solid var(--accent); outline-offset: 4px; scroll-margin-top: 20px }
li time { display: block }
.labels { margin-top: 8px; font-size: 13px }
.labels span:first-child { text-transform: capitalize }
footer { font-size: 13px; border-bottom: none }
@media (max-width: 620px) {
  main { margin: 0 }
  header { border-radius: 0 }
  dl, li { grid-template-columns: 1fr }
  dl { gap: 10px }
  dl div { display: flex; align-items: baseline; justify-content: space-between; gap: 8px }
  dd { margin: 0 }
  li time { display: inline; margin-right: 12px }
}
@media print {
  @page { margin: 14mm }
  body { background: white; font-size: 10pt }
  main { margin: 0; max-width: none }
  header { padding: 0 0 14px; border-bottom: 2px solid var(--ink); background: white }
  header, header time, .status, .linked { color: var(--ink) }
  .brand::before { border: 3px double var(--accent); box-shadow: none; margin: 0 }
  section, footer { margin: 0; padding: 14px 0 }
  h1 { font-size: 21pt }
  h2 { break-after: avoid }
  li, dl, header, section:first-of-type { break-inside: avoid }
  li { padding: 10px 0; grid-template-columns: 112px 1fr }
  li:target { outline: none }
  a { color: inherit; text-decoration: none }
}
`;

function checkList({ analysis, events }) {
  const positions = new Map(events.map((event, i) => [event.id, i + 1]));
  const link = (id, text) => `<a href="#event-${positions.get(id)}">${escape(text)}</a>`;
  const checks = analysis.checks.map(check => {
    const value = check.met ? link(check.eventId, check.eventId) : "Unobserved";
    return `<div><dt>${escape(check.title)}</dt><dd>${value}</dd></div>`;
  });
  const decisions = linkedDecisions(events, analysis).map(event => {
    const label = event.kind === "approved" ? "Approval" : "Closure";
    return `<div class="decision"><dt>${label}</dt>
      <dd>${link(event.id, event.id + " · " + event.title)}</dd></div>`;
  });
  return checks.concat(decisions).join("");
}

function observation(event, index, report) {
  const date = event.observedAt.slice(0, 10);
  const nextDay = date !== report.case.start.slice(0, 10);
  const stamp = (nextDay ? date + " " : "") + event.observedAt.slice(11, 16);
  const linked = report.analysis.evidence.includes(event.id);
  return `<li id="event-${index + 1}">
    <div><time datetime="${event.observedAt}">${stamp}</time><code>${escape(event.id)}</code></div>
    <div>
      <h3>${escape(event.title)}</h3>
      <p>${escape(event.detail)}</p>
      <div class="labels">
        <span>${escape(event.lane)}</span>
        <code>${escape(event.actor)}</code><code>${escape(event.asset)}</code>
        ${linked ? '<span class="linked">Linked evidence</span>' : ""}
      </div>
    </div>
  </li>`;
}

function html(report) {
  const { analysis, through, events } = report;
  const status = escape(analysis.status);
  const title = escape(report.case.title);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} · Trace Atlas</title>
  <style>${styles}</style>
</head>
<body><main>
  <header>
    <div class="bar"><span class="brand">Trace Atlas</span><code>${escape(report.case.id)} · Synthetic case</code></div>
    <h1>${title}</h1>
    <time datetime="${through}">Through ${through.slice(0, 16).replace("T", " ")} UTC</time>
  </header>
  <section>
    <div class="bar">
      <h2>${escape(analysis.headline)}</h2>
      <span class="status ${status}">${status}</span>
    </div>
    <p>${escape(analysis.explanation)}</p>
    <dl>${checkList(report)}</dl>
  </section>
  <section>
    <div class="bar"><h2>Observations</h2><code>${events.length} recorded · UTC</code></div>
    <ol>${events.map((event, index) => observation(event, index, report)).join("")}</ol>
  </section>
  <footer>Trace Atlas · This replay uses fictional data. Linked events merit context and do not establish intent.</footer>
</main></body>
</html>`;
}

/** Render through the zero-based event index, inclusive. */
export function makeReport(scenario, index, format = "json") {
  if (format !== "json" && format !== "html") {
    throw new TypeError("Choose json or html.");
  }
  const report = snapshot(scenario, index);
  return format === "html" ? html(report) : JSON.stringify(report, null, 2);
}
