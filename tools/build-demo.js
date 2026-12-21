// Publish the embedded viewer and its existing link preview, never the release directory.
import { viewer } from "./build.js";
import { lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const site = fileURLToPath(new URL("../dist/pages", import.meta.url));
const cover = "docs/images/social-preview.png";
const files = new Map([
  [join(site, "index.html"), viewer],
  [join(site, cover), readFileSync(new URL("../" + cover, import.meta.url))],
]);

// A repeat build must not publish stray artifacts or write through links.
const directories = new Set([site, join(site, "docs"), dirname(join(site, cover))]);
for (const directory of directories) {
  mkdirSync(directory, { recursive: true });
  if (!lstatSync(directory).isDirectory()) throw new Error("Expected a local Pages directory");
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    const entry = lstatSync(path);
    if (directories.has(path) && entry.isDirectory()) continue;
    if (files.has(path) && entry.isFile() && entry.nlink === 1) continue;
    throw new Error("Unexpected entry in dist/pages. Move it aside before rebuilding.");
  }
}
for (const [path, content] of files) writeFileSync(path, content);
console.log("Built dist/pages with the embedded viewer and social preview");
