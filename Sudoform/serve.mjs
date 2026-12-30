import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const types = { html: "text/html", css: "text/css", js: "text/javascript" };
const port = Number(process.env.PORT || 4173);
createServer(async (request, response) => {
  const file = request.url.split("?")[0].slice(1) || "index.html";
  const ext = file.split(".").at(-1);
  try {
    if (!/^[a-z0-9-]+\.(html|css|js)$/i.test(file)) throw Error();
    const bytes = await readFile(new URL("./dist/" + file, import.meta.url));
    response.writeHead(200, { "Content-Type": types[ext] + "; charset=utf-8", "Cache-Control": "no-store" });
    response.end(bytes);
  } catch {
    response.writeHead(404).end();
  }
}).listen(port, "127.0.0.1", () => console.log("http://127.0.0.1:" + port));
