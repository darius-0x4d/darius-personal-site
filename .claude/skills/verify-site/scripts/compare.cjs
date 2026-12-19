#!/usr/bin/env node
// Compare two drive.cjs runs. Exits 1 if a journey regressed or visible text changed.
// Usage: node compare.cjs <baseline-run-dir> <candidate-run-dir>

const fs = require("node:fs");
const path = require("node:path");

const [baseDir, candDir] = process.argv.slice(2);
if (!baseDir || !candDir) {
  console.error("usage: compare.cjs <baseline-run-dir> <candidate-run-dir>");
  process.exit(2);
}
const read = (dir, file) => JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
const [baseRes, candRes] = [read(baseDir, "results.json"), read(candDir, "results.json")];
const [baseSnap, candSnap] = [read(baseDir, "snapshot.json"), read(candDir, "snapshot.json")];

let regressions = 0;
for (const name of new Set([...Object.keys(baseRes), ...Object.keys(candRes)])) {
  const b = baseRes[name];
  const c = candRes[name];
  const status = (r) => (r ? (r.pass ? "pass" : "FAIL") : "absent");
  let line = `${name}: ${status(b)} -> ${status(c)}`;
  if (b?.pass && !c?.pass) regressions++;
  if (baseSnap[name] !== undefined || candSnap[name] !== undefined) {
    if (baseSnap[name] === candSnap[name]) {
      line += ", text identical";
    } else {
      regressions++;
      const bw = (baseSnap[name] || "").split(" ");
      const cw = (candSnap[name] || "").split(" ");
      let i = 0;
      while (i < bw.length && bw[i] === cw[i]) i++;
      line += `, TEXT CHANGED at word ${i}: "${bw.slice(i, i + 12).join(" ")}" -> "${cw.slice(i, i + 12).join(" ")}"`;
    }
  }
  console.log(line);
  const newErrors = (c?.consoleErrors || []).filter((e) => !(b?.consoleErrors || []).includes(e));
  if (newErrors.length) console.log(`  new console errors: ${newErrors.join(" | ")}`);
}
console.log(regressions ? `${regressions} regression(s)` : "no regressions");
process.exit(regressions ? 1 : 0);
