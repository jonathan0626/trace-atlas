import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import "../tools/build-demo.js";

const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const html = read("dist/pages/index.html");

test("Pages stages only the viewer and the existing social preview", () => {
  const entries = folder => readdirSync(new URL("../dist/pages/" + folder, import.meta.url)).sort();
  assert.deepEqual(entries(""), ["docs", "index.html"]);
  assert.deepEqual(entries("docs"), ["images"]);
  assert.deepEqual(entries("docs/images"), ["social-preview.png"]);
  const url = "https://jonathan0626.github.io/trace-atlas/docs/images/social-preview.png";
  assert.ok(html.includes(`property="og:image" content="${url}"`));
  const cover = prefix => readFileSync(new URL(prefix + "docs/images/social-preview.png", import.meta.url));
  assert.ok(cover("../dist/pages/").equals(cover("../")));
});

test("the hosted application is still fully offline after the initial page load", () => {
  const offline = html.replace(/^  <meta (?:property="og:|name="twitter:).*\n/gm, "");
  assert.ok(offline === read("dist/Trace-Atlas.html"), "Viewer content differs from the portable file");
  assert.match(html, /data:font\/ttf;base64,/);
  assert.match(html, /data:image\/webp;base64,/);
  for (const [, ref] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    assert.ok(ref.startsWith("data:") || ref.startsWith("#"), "Unexpected external asset");
  }
});

test("the single page embeds the checked-in synthetic cases and all application modules", () => {
  const map = html.match(/<script type="importmap">(.+?)<\/script>/);
  assert.ok(map, "Missing import map");
  const { imports } = JSON.parse(map[1]);
  const names = ["analysis", "app", "cases", "icons", "navigation", "report", "views"];
  assert.deepEqual(Object.keys(imports).sort(), names.map(name => "atlas-" + name));
  for (const name of names) {
    const href = imports["atlas-" + name];
    assert.match(href, /^data:text\/javascript;base64,/);
    const source = Buffer.from(href.split(",")[1], "base64").toString("utf8");
    const original = source.replace(/from "atlas-(\w+)"/g, 'from "./$1.js"');
    assert.ok(original === read("src/" + name + ".js"), "Stale or missing content in " + name);
  }
});

test("the published content policy authorizes the actual import map and boot script", () => {
  const policy = html.match(/Content-Security-Policy" content="([^"]+)"/)?.[1];
  assert.ok(policy?.includes("default-src 'none'"));
  const scripts = [...html.matchAll(/<script type="(?:module|importmap)">([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 2);
  for (const [, source] of scripts) {
    const hash = createHash("sha256").update(source).digest("base64");
    assert.ok(policy.includes("'sha256-" + hash + "'"), "Embedded script is blocked by the page policy");
  }
});
