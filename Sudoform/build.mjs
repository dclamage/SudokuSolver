import { copyFileSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

for (const file of ["index.html", "style.css"]) copyFileSync(file, "dist/" + file);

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
const html = readFileSync("index.html", "utf8")
  .replace(
    '<link rel="stylesheet" href="style.css">',
    () => `<style>${readFileSync("style.css", "utf8")}</style>`,
  )
  .replace(
    '<script type="module" src="app.js"></script>',
    () => `<script>${script.replace(/<\/script/gi, "<\\/script")}</script>`,
  );
writeFileSync("dist/Sudoform.html", html);
