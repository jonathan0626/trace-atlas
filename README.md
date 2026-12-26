[![Trace Atlas · Replay the timeline. Follow the evidence.](docs/images/cover.webp)](https://jonathan0626.github.io/trace-atlas/)

<p align="center">
  <a href="https://jonathan0626.github.io/trace-atlas/"><img src="./docs/images/demo.svg" width="232" alt="Open the Trace Atlas case viewer"></a>
  <br>
  <sub>Replay three fictional cases. Step forward or rewind to see how each decision changes.</sub>
</p>

<p align="center">
  <a href="https://github.com/jonathan0626/trace-atlas/releases/download/v1.0.0/Trace-Atlas.html">Download offline</a> &nbsp;·&nbsp;
  <a href="#three-cases">Case guide</a> &nbsp;·&nbsp;
  <a href="docs/design.md">Decision logic</a> &nbsp;·&nbsp;
  <a href="#command-line">CLI</a>
</p>

At [07:13](https://jonathan0626.github.io/trace-atlas/#replay/CASE-018/7), an archive read needs review. At [07:16](https://jonathan0626.github.io/trace-atlas/#replay/CASE-018/8), a verified work order explains it. **Trace Atlas** lets you rewind the case and inspect exactly which observations changed the decision.

<picture>
  <source media="(max-width: 767px)" srcset="./docs/images/dashboard-mobile.webp">
  <img src="./docs/images/dashboard.webp" width="100%" alt="Trace Atlas shows an archive read flagged at 07:13 and the matching work order verified at 07:16.">
</picture>

<p align="center">
  <a href="docs/images/desktop.webp">Desktop</a> ·
  <a href="docs/images/mobile.webp">Mobile</a> ·
  <a href="docs/images/detail.webp">Event details</a> ·
  <a href="docs/images/approval.webp">Approval record</a>
</p>

## Quick start

Open the [live demo](https://jonathan0626.github.io/trace-atlas/) or [download the offline HTML](https://github.com/jonathan0626/trace-atlas/releases/download/v1.0.0/Trace-Atlas.html) and open it in a modern browser. Choose **Case library → Print proof verification** and advance one step to see the approval change the assessment.

**Find an event** in the live demo or a fresh build. Try `user-042 21:11 "check-in overdue"` in [CASE-017](https://jonathan0626.github.io/trace-atlas/#events/CASE-017/9). Search combines fields within one event and respects both the source filter and replay step.

**Share a step** with **Export report → Copy link** in the live demo or a fresh local build. The link opens the same view, case and step on GitHub Pages. Back restores your previous filters in the same tab. Sharing and reloading leave those filters out. The v1.0.0 download predates step links.

To build `dist/Trace-Atlas.html` from source, use Node.js 22 or later.

```sh
node tools/build.js
```

To reproduce the live site, run `node tools/build-demo.js` and serve `dist/pages/` over HTTP. The site includes the share image and a self-contained viewer.

The portable file contains three original cases, 30 fictional observations and the replay engine. No package installation or account is required. The [release](https://github.com/jonathan0626/trace-atlas/releases/tag/v1.0.0) also includes sample reports and SHA-256 checksums.

## Three cases

Choose **Case library** to switch scenarios. Select a timeline point to move the cursor or choose a linked signal to inspect the evidence.

| Case | Try this | What changes |
| --- | --- | --- |
| 017 · After-hours archive access | Compare steps 8 and 9 | Three signals for one account and device span 12 minutes. The archive read opens a review. |
| 018 · Print proof verification | Advance from step 7 to 8, then rewind | An approval explains the activity. Rewinding restores the earlier decision. |
| 019 · Shared workstation handoff | Compare the accounts at steps 4 and 8 | The archive read belongs to another account. The two observations stay separate from the read. |

Use **Space** to play or pause and the **arrow keys** to step through events when the page has focus. The slider advances one event at a time. The chart preserves the elapsed time between events.

## Command line

```sh
node cli.js --list
node cli.js CASE-018 --step 7 --format json
node cli.js CASE-018 --step 8 --format html > review.html
node --test
```

Both interfaces use the same [correlation engine](src/analysis.js) and [report generator](src/report.js). Exports include every event through the selected step, even if you filter the table. Future observations stay out of the assessment and report.

## Scope

Trace Atlas demonstrates deterministic reasoning over synthetic events. The 15-minute rule is a design choice for these examples. A review is a request for context. All analysis runs locally, with no monitoring, telemetry collection or actions on devices.

[Architecture and tests](docs/design.md) · [Generated cases](src/cases.js) · [Asset credits](licenses/README.md)
