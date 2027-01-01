import { copyFileSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { mark } from "./dist/brand.js";

const index = readFileSync("index.html", "utf8").replace(
  "pencilshire.svg",
  "data:image/svg+xml," + encodeURIComponent(mark),
);
writeFileSync("dist/index.html", index);
copyFileSync("style.css", "dist/style.css");

// file:// pages cannot reliably import modules in workers. For the portable
// download, use the compiler's CommonJS output in isolated module functions.
const factories = readdirSync(".portable")
  .filter((f) => f.endsWith(".js"))
  .map((f) => `"./${f}": (exports,require)=>{\n${readFileSync(".portable/" + f, "utf8")}\n}`);

function run(files, entry) {
  const cache = new Map();
  function require(id) {
    if (!cache.has(id)) {
      const exports = {};
      cache.set(id, exports);
      files[id](exports, require);
    }
    return cache.get(id);
  }
  require(entry);
}

const script = `
const modules={${factories.join(",\n")}};
${run}
const worker="("+run+")({"+Object.entries(modules).map(([id,fn])=>JSON.stringify(id)+":"+fn).join(",")+'},"./worker.js")';
document.documentElement.dataset.worker=URL.createObjectURL(new Blob([worker],{type:"text/javascript"}));
run(modules,"./app.js");`;
const html = index
  .replace(
    '<link rel="stylesheet" href="style.css">',
    () => `<style>${readFileSync("style.css", "utf8")}</style>`,
  )
  .replace(
    '<script type="module" src="app.js"></script>',
    () => `<script>${script.replace(/<\/script/gi, "<\\/script")}</script>`,
  );
writeFileSync("dist/Pencilshire.html", html);
// Keep old bookmarks and file-based workspaces on their original URL.
writeFileSync("dist/Sudoform.html", html);
