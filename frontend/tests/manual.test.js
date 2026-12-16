import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const html = readFileSync(new URL("../guide.html", import.meta.url), "utf8");

test("The desktop workspace and manual share the PlanArc browser icon", () => {
  const workspace = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  for (const page of [workspace, html]) {
    assert.match(page, /<title>[^<]*PlanArc/);
    assert.match(page, /rel="icon" href="\/planarc\.svg"/);
  }
  assert.match(html, /<h1 id="manual-title">PlanArc user manual<\/h1>/);
  assert.match(readFileSync(new URL("../public/planarc.svg", import.meta.url), "utf8"), /<svg\b/);
});

test("Every table of contents and cross-reference link opens a unique manual target", () => {
  const ids = Array.from(html.matchAll(/\bid="([^"]+)"/g), match => match[1]);
  const targets = new Set(ids);
  assert.equal(ids.length, targets.size);
  for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(targets.has(id), id);
  for (const [, id] of html.matchAll(/<section id="([^"]+)"/g)) {
    assert.ok(html.includes('href="#' + id + '"'), id);
  }
});

test("The five-minute case is readable in order without scripts or live records", () => {
  const sample = html.split('<section id="sample"')[1].split("</section>")[0];
  const images = Array.from(sample.matchAll(/src="\/manual\/([a-z-]+)\.jpg"/g), match => match[1]);
  assert.deepEqual(images, ["meeting", "actual", "plan", "compare", "decision"]);
  assert.doesNotMatch(sample, /<button|<dialog|<video|<iframe|data-story|data-route|data-step/);
  assert.match(html, /src="\/manual\/car\.jpg"/);
});

test("Each figure has a local JPEG, descriptive alt text and a caption", () => {
  const figures = Array.from(html.matchAll(/<figure>([\s\S]*?)<\/figure>/g));
  assert.ok(figures.length > 5);
  for (const [, figure] of figures) {
    const path = figure.match(/src="(\/manual\/[a-z-]+\.jpg)"/)?.[1];
    assert.ok(path, figure);
    assert.match(figure, /alt="[^"]+"/);
    assert.match(figure, /<figcaption>.+<\/figcaption>/);
    const bytes = readFileSync(new URL("../public" + path, import.meta.url));
    assert.equal(bytes.readUInt16BE(0), 0xffd8, path);
    assert.equal(bytes.readUInt16BE(bytes.length - 2), 0xffd9, path);
  }
});
