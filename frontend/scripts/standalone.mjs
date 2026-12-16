// Bundle the read-only edition into one HTML attachment. No server or external assets.
import { build } from "vite";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const out = process.argv[2];
if (!out) throw new Error("Supply the output HTML path.");
const bundle = await build({
  configFile: false, mode: "offline", logLevel: "error",
  build: {
    write: false, minify: true,
    lib: {entry: resolve("src/guide.js"), formats: ["iife"], name: "PlanArcGuide"},
  },
});
const script = bundle[0].output.find(chunk => chunk.isEntry).code;
const read = path => readFileSync(path, "utf8");
const embed = (path, type) => "data:" + type + ";base64," + readFileSync(path).toString("base64");
const icon = embed("public/planarc.svg", "image/svg+xml");
const css = read("src/guide.css").replace("/fonts/dm-sans.ttf", embed("public/fonts/dm-sans.ttf", "font/ttf"));
const html = read("guide.html")
  .replaceAll("/planarc.svg", icon)
  .replace(/src="\/manual\/([a-z-]+\.jpg)"/g, (_, file) =>
    'src="' + embed("public/manual/" + file, "image/jpeg") + '"')
  .replace('<link rel="stylesheet" href="/src/guide.css" />', () => "<style>" + css + "</style>")
  .replace('<script type="module" src="/src/guide.js"></script>', () => "<script>" + script + "</script>")
  .replace('<a class="return" href="/#workspace">Open workspace ↗</a>', '<span class="edition">Offline edition</span>')
  .replace("</head>", "<!-- DM Sans\n" + read("public/fonts/OFL.txt") + "\n-->\n</head>");
if (/\b(?:src|href)="\//.test(html) || /<script[^>]+src=/.test(html)) throw new Error("Missing embedded resource.");
writeFileSync(out, html);
