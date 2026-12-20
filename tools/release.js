// Create a portable viewer, two matching snapshots and their checksums.
import "./build.js";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { cases } from "../src/cases.js";
import { makeReport } from "../src/report.js";

const dist = new URL("../dist/", import.meta.url);
const example = cases.find(c => c.id === "CASE-018");
const files = ["Trace-Atlas.html"];

for (const format of ["html", "json"]) {
  const filename = "Case-018." + format;
  writeFileSync(new URL(filename, dist), makeReport(example, 7, format));
  files.push(filename);
}

const checksums = files.map(name => {
  const file = readFileSync(new URL(name, dist));
  return createHash("sha256").update(file).digest("hex") + "  " + name;
});
writeFileSync(new URL("SHA256SUMS.txt", dist), checksums.join("\n") + "\n");
console.log("Built matching reports for CASE-018 and SHA256SUMS.txt");
