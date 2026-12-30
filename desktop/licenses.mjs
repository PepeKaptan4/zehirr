// SPDX-License-Identifier: Apache-2.0
// Writes licenses.txt: every Rust package that is compiled into the program, with its licence text.
// Tauri runs this before each build (beforeBuildCommand in tauri.conf.json); the installer brings the file along.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const target = process.env.TAURI_ENV_TARGET_TRIPLE || /host: (.+)/.exec(execFileSync("rustc", ["-vV"], { encoding: "utf8" }))[1];
const meta = JSON.parse(execFileSync("cargo", ["metadata", "--format-version", "1", "--filter-platform", target], { cwd: here, encoding: "utf8", maxBuffer: 1 << 28 }));

const packages = new Map(meta.packages.map((p) => [p.id, p]));
const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
const used = new Set(), queue = [meta.resolve.root];
while (queue.length) {
  const id = queue.pop();
  if (used.has(id)) continue;
  used.add(id);
  // Only what ends up in the program: not the build tools and not the test helpers.
  for (const d of nodes.get(id).deps) if (d.dep_kinds.some((k) => k.kind === null)) queue.push(d.pkg);
}
used.delete(meta.resolve.root);

const texts = new Map(), rows = [], without = [];
for (const p of [...used].map((id) => packages.get(id)).sort((a, b) => a.name.localeCompare(b.name))) {
  const name = `${p.name} ${p.version}`, dir = dirname(p.manifest_path);
  rows.push(`${name}  (${p.license || "see its licence file"})  ${p.repository || ""}`.trimEnd());
  const files = readdirSync(dir, { withFileTypes: true }).filter((f) => f.isFile() && /^(licen[cs]e|copying|notice|copyright|unlicense)/i.test(f.name)).map((f) => join(dir, f.name));
  if (p.license_file && existsSync(join(dir, p.license_file)) && !files.includes(join(dir, p.license_file))) files.push(join(dir, p.license_file));
  if (!files.length) without.push(`${name}: ${(p.authors || []).join(", ") || p.repository || "no author named"}`);
  for (const f of files) {
    const text = readFileSync(f, "utf8").replace(/\r\n/g, "\n").trim();
    texts.set(text, [...(texts.get(text) || []), name]);
  }
}
const line = "=".repeat(100);
writeFileSync(join(here, "licenses.txt"), [
  "The zehirr desktop program contains these Rust packages, unchanged.", "", ...rows, "",
  ...(without.length ? ["These name their licence but bring no licence text of their own:", "", ...without, ""] : []),
  ...[...texts].flatMap(([text, names]) => [line, names.join(", "), line, "", text, ""]),
].join("\n"));
console.log(`licenses.txt: ${rows.length} packages, ${texts.size} texts, ${without.length} without one`);
