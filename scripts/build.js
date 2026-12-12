const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const dist = path.join(root, "dist");

function walk(dir, out) {
  for (const name of fs.readdirSync(dir)) {
    const abs = path.join(dir, name);
    const rel = path.relative(root, abs);
    if (fs.statSync(abs).isDirectory()) walk(abs, out);
    else out.push(rel);
  }
  return out;
}

function rm(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
}

rm(dist);
fs.mkdirSync(path.join(dist, "assets"), { recursive: true });
fs.mkdirSync(path.join(dist, "reports"), { recursive: true });

for (const file of ["index.html", "report.css", "report.js"]) {
  fs.copyFileSync(path.join(root, "src", file), path.join(dist, file));
}
for (const file of fs.readdirSync(path.join(root, "src/assets"))) {
  fs.copyFileSync(path.join(root, "src/assets", file), path.join(dist, "assets", file));
}
fs.copyFileSync(path.join(root, "src/reports/example.json"), path.join(dist, "reports/example.json"));
fs.writeFileSync(path.join(dist, "robots.txt"), "User-agent: *\nDisallow: /\n");

const example = JSON.parse(fs.readFileSync(path.join(dist, "reports/example.json"), "utf8"));
if (example.isExample !== true) {
  console.error("Build failed: reports/example.json must have isExample === true");
  process.exit(1);
}

const files = walk(dist, []);
const fixtures = files.filter((f) => path.basename(f).startsWith("_fixture-"));
if (fixtures.length) {
  console.error("Build failed: fixture files in dist:", fixtures.join(", "));
  process.exit(1);
}
const banned = ["render.cjs", "SPEC.md"];
for (const name of banned) {
  if (files.some((f) => f.endsWith(name))) {
    console.error("Build failed: " + name + " must not be published");
    process.exit(1);
  }
}

const blob = files
  .filter((f) => /\.(html|css|js|json|txt|svg)$/.test(f))
  .map((f) => fs.readFileSync(path.join(root, f), "utf8"))
  .join("\n");
if (/Charlotte/i.test(blob)) {
  console.error('Build failed: "Charlotte" appears in published copy');
  process.exit(1);
}

const allowed = new Set([
  "index.html",
  "report.css",
  "report.js",
  "robots.txt",
  "assets/leeph-lockup-horizontal-teal.svg",
  "assets/leeph-mark-teal.svg",
  "reports/example.json"
]);
const extra = files.map((f) => f.replace(/\\/g, "/").replace(/^dist\//, "")).filter((f) => !allowed.has(f));
if (extra.length) {
  console.error("Build failed: unexpected files in dist:", extra.join(", "));
  process.exit(1);
}

console.log("built dist/ (" + files.length + " files)");
