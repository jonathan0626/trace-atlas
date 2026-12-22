// Pack the UI into one browser-readable document without a bundler or network.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { createHash } from "node:crypto";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = path => readFileSync(resolve(root, path), "utf8");
const uri = (mime, data) => `data:${mime};base64,${Buffer.from(data).toString("base64")}`;
const asset = (mime, name) => uri(mime, readFileSync(resolve(root, "assets", name)));
const imports = {};

for (const name of ["cases", "analysis", "report", "views", "icons", "navigation", "app"]) {
  const text = read(`src/${name}.js`).replace(/from "\.\/(\w+)\.js"/g, 'from "atlas-$1"');
  imports["atlas-" + name] = uri("text/javascript", text);
}

const notices = ["Geist-OFL.txt", "Lucide-ISC.txt"].map(name => read("licenses/" + name)).join("\n");
const css = read("src/style.css").replace("../assets/geist.ttf", asset("font/ttf", "geist.ttf"));
const boot = 'import "atlas-app";';
const map = JSON.stringify({ imports });
const hash = s => "'sha256-" + createHash("sha256").update(s).digest("base64") + "'";
const policy = `default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; script-src data: ${hash(boot)} ${hash(map)}; base-uri 'none'; form-action 'none'`;
export const viewer = read("index.html")
  .replace("assets/radar.webp", asset("image/webp", "radar.webp"))
  .replaceAll("assets/mark.svg", asset("image/svg+xml", "mark.svg"))
  .replace("assets/field.svg", asset("image/svg+xml", "field.svg"))
  .replace('<meta charset="utf-8">', `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}">`)
  .replace('<link rel="stylesheet" href="src/style.css">', () => `<style>${css}</style>`)
  .replace('<script type="module" src="src/app.js"></script>', () => `<script type="text/plain" id="credits">${notices}</script>
  <script type="importmap">${map}</script>
  <script type="module">${boot}</script>`);

// Link previews belong to the hosted page only. Both versions embed the same app.
const offline = viewer.replace(/^  <meta (?:property="og:|name="twitter:).*\n/gm, "");
mkdirSync(resolve(root, "dist"), { recursive: true });
writeFileSync(resolve(root, "dist/Trace-Atlas.html"), offline);
console.log("Built dist/Trace-Atlas.html");
