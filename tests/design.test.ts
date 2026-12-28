/** Guards the rules in DESIGN.md that a program can check. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const sources = ["src/components", "src/app"].flatMap((dir) =>
  (fs.readdirSync(dir, { recursive: true }) as string[])
    .filter((name) => /\.tsx?$/.test(name) && !name.startsWith("api"))
    .map((name) => ({ name: path.join(dir, name), text: fs.readFileSync(path.join(dir, name), "utf8") }))
);
const offenders = (pattern: RegExp, except = "") => sources.filter((f) => pattern.test(f.text) && !(except && f.name.endsWith(except))).map((f) => f.name);

describe("design rules", () => {
  it("keeps raw colours in globals.css", () => {
    // The data-URI icon colours in globals.css and the theme script are outside these files.
    assert.deepEqual(offenders(/#[0-9a-fA-F]{6}\b|\boklch\(\d|\brgba?\(\d/), []);
  });
  it("defines severity in one place", () => {
    assert.deepEqual(offenders(/Record<Severity,/, "severity.ts"), []);
    assert.deepEqual(offenders(/\[\s*"critical",\s*"high",\s*"medium",\s*"low"\s*\]/, "severity.ts"), []);
  });
  it("never tints an element in the hue of its own text", () => {
    assert.deepEqual(offenders(/\bbg-(primary|danger|warning|success|accent)\/\d+[^"`\n]*\btext-\1\b/), []);
  });
});
