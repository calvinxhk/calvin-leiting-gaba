import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve, extname } from "node:path";
const mime = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".html": "text/html; charset=utf-8",
  ".jpg": "image/jpeg",
  ".png": "image/png",
  ".txt": "text/plain; charset=utf-8",
};
export async function serve(port = 0) {
  const server = createServer(async (req, res) => {
    const filename = req.url?.split("?")[0].slice(1) || "index.html";
    if (
      !/^127\.0\.0\.1:\d+$/.test(req.headers.host ?? "") ||
      !/^[-a-zA-Z0-9_]+\.(js|css|html|jpg|png|txt)$/.test(filename) ||
      req.method !== "GET"
    ) {
      res.writeHead(403);
      res.end();
      return;
    }
    try {
      const buf = await readFile(new URL("./dist/" + filename, import.meta.url));
      res.writeHead(200, {
        "Content-Type": mime[extname(filename)],
        "X-Frame-Options": "DENY",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(buf);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((yes, no) => server.once("error", no).listen(port, "127.0.0.1", yes));
  return { url: "http://127.0.0.1:" + server.address().port, close: () => server.close() };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { url } = await serve(Number(process.env.PORT || 4178));
  console.log("星港 ORBIT · " + url);
}
