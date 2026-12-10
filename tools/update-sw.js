// Keeps sw.js in step with the app: APP_FILES must list every file under js/ (plus css/app.css),
// or the app won't work offline. VERSION must change when other cached files change.
//   node tools/update-sw.js           rewrite APP_FILES
//   node tools/update-sw.js --bump    rewrite APP_FILES and bump VERSION (pq-fb-v11 -> pq-fb-v12)
//   node tools/update-sw.js --check   only check APP_FILES (exit 1 if out of date)
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const SW = path.join(ROOT, "sw.js");
const walk = (d) =>
  fs
    .readdirSync(d, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)],
    );
const files = walk(path.join(ROOT, "js"))
  .filter((f) => f.endsWith(".js"))
  .map((f) => "./" + path.relative(ROOT, f).split(path.sep).join("/"))
  .sort()
  .concat(["./css/app.css"]);

const src = fs.readFileSync(SW, "utf8");
const list =
  "const APP_FILES = [\n" + files.map((f) => `  "${f}",\n`).join("") + "];";
let out = src.replace(/const APP_FILES = \[[\s\S]*?\];/, list);
if (process.argv.includes("--check")) {
  if (out !== src) {
    console.log("sw.js: APP_FILES is out of date. Run: make sw");
    process.exit(1);
  }
  console.log("sw.js: APP_FILES lists all " + files.length + " app files");
  process.exit(0);
}
if (process.argv.includes("--bump")) {
  out = out.replace(
    /const VERSION = "pq-fb-v(\d+)";/,
    (_, n) => `const VERSION = "pq-fb-v${+n + 1}";`,
  );
}
fs.writeFileSync(SW, out);
console.log(
  "sw.js: " +
    files.length +
    " app files" +
    (out.match(/const VERSION = "([^"]+)"/) || [])[0].replace(
      "const VERSION = ",
      ", version ",
    ),
);
