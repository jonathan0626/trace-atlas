# How the replay works

## One clock, two views

The timeline lays out events by elapsed minute across identity, device, storage and policy. A playback step moves one record forward. The timeline shows future positions as hollow markers so visitors can jump ahead. Event details, rule decisions and exported reports use only the observations through the cursor.

```mermaid
flowchart LR
    C[Bundled cases] --> P[Visible events]
    T[Replay cursor] --> P
    P --> G[Group by account and device]
    G --> A[Evaluate ordered evidence]
    A --> U[Dashboard]
    A --> R[Report snapshot]
    P --> R
    R --> H[Printable HTML]
    R --> J[JSON]
```

## Correlation rule

The [engine](../src/analysis.js) operates on a fresh prefix of the case at each step. It validates event identifiers, order, minute bounds, kinds and sources before grouping signals by account and device.

1. Look for a new session, missed device check-in and archive read in that order.
2. Allow up to 15 minutes from the first signal to the last, including the boundary. Incomplete evidence ages out after 15 minutes.
3. Retain a completed review until a matching approval or closure supplies context. An approval for the same pair can precede the first signal by up to 15 minutes.
4. If multiple groups have evidence, surface an open review first. Break remaining ties by chain length, then recency.

This display surfaces a single leading group. The full observed event log remains available to check other accounts. The rule is deliberately small and does not estimate the likelihood of malicious activity.

### An approval changes the outcome

| Time in UTC | Event | Visible evidence | Assessment |
| --- | --- | --- | --- |
| 07:04 | E03 | New session | Observing |
| 07:09 | E05 | Session and check-in gap | Observing |
| 07:13 | E07 | All three signals | Needs review |
| 07:16 | E08 | Three signals and approval | Explained |

![Case 018 after a matching work order appears](images/approval.webp)

In CASE-018, export step 7, advance one step and export again. Open the second HTML report and follow **Approval → E08** to the verified work order. The first snapshot still contains only the three linked signals and their surrounding observations.

## Boundaries

| Module | Responsibility |
| --- | --- |
| [cases.js](../src/cases.js) | Three fictional cases with UTC start times and integer minute offsets |
| [analysis.js](../src/analysis.js) | Prefix validation, grouping, evidence selection and decision text |
| [views.js](../src/views.js) | SVG connections, time labels, filtering, dialogs and accessible labels |
| [app.js](../src/app.js) | Navigation, playback, cursor updates and local downloads |
| [report.js](../src/report.js) | Export an explicit field list in JSON or self-contained HTML |
| [cli.js](../cli.js) | Validate a case ID, one-based step and format, then write to standard output |
| [build.js](../tools/build.js) | Embed the modules, local artwork, font and license notices in an offline document |

The interface works entirely in memory. Reloading resets the replay. Downloads are the only records a visitor explicitly saves. The single-file build limits resources with a content security policy and contains no remote data client.

## Verification

Run `node --test` for the built-in test suite. It covers time boundaries, out-of-order data, repeated signals, independent accounts, approvals, rewinding, export consistency, escaping and timeline rendering across every case step.

For a manual check, open the portable file with networking disabled. Play through each case, use the event log to filter by a source, then export both formats. The reports should match the unfiltered prefix. At narrow widths the assessment moves below the chart and details remain accessible through the event title.
