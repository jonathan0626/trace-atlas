import { parseArgs } from "node:util";
import { cases } from "./src/cases.js";
import { makeReport } from "./src/report.js";

const help = `Trace Atlas · Fictional incident replay

  node cli.js --list
  node cli.js CASE-017 [--step 8] [--format json|html]

Steps start at 1 and include the selected event.
The default output is the full case in JSON.`;

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      list: { type: "boolean" },
      step: { type: "string" },
      format: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) return help;
  if (values.list) {
    if (positionals.length || values.step !== undefined || values.format !== undefined) {
      throw new Error("Use --list on its own.");
    }
    return cases.map(item => `${item.id}  ${item.title}`).join("\n");
  }

  const scenario = cases.find(item => item.id === positionals[0]);
  if (!scenario || positionals.length !== 1) {
    throw new Error("Specify one case ID. Use --list to see the available cases.");
  }
  const step = values.step ?? String(scenario.events.length);
  if (!/^[1-9]\d*$/.test(step) || Number(step) > scenario.events.length) {
    throw new Error("Choose a positive step within the selected case.");
  }
  return makeReport(scenario, Number(step) - 1, values.format);
}

try {
  process.stdout.write(main() + "\n");
} catch (error) {
  console.error("Trace Atlas ·", error.message);
  process.exitCode = 2;
}
