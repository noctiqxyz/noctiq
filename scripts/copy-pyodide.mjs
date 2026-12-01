// Copies the Python runtime (Pyodide) from node_modules/pyodide into public/pyodide/ so the site serves it itself: no third-party
// script host at run time. Runs on `npm install` (postinstall) and before `next build`. public/pyodide/ is not committed.
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";

const FILES = ["pyodide.mjs", "pyodide.asm.mjs", "pyodide.asm.wasm", "python_stdlib.zip", "pyodide-lock.json"];
const from = new URL("../node_modules/pyodide/", import.meta.url);
const to = new URL("../public/pyodide/", import.meta.url);
if (!existsSync(from)) {
  console.log("copy-pyodide: node_modules/pyodide is missing (run npm install); skipped");
  process.exit(0);
}
mkdirSync(to, { recursive: true });
let copied = 0;
for (const f of FILES) {
  const src = new URL(f, from);
  const dst = new URL(f, to);
  if (existsSync(dst) && statSync(dst).size === statSync(src).size) continue;
  copyFileSync(src, dst);
  copied++;
}
const version = JSON.parse(readFileSync(new URL("package.json", from), "utf8")).version;
console.log(`copy-pyodide: Pyodide ${version} in public/pyodide (${copied} file(s) updated)`);
