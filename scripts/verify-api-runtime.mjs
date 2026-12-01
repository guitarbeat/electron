// Emulates Vercel's per-file TypeScript transpile (no bundling, specifiers left as written),
// then imports every api/ entrypoint under plain Node to catch ERR_MODULE_NOT_FOUND before deploy.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = mkdtempSync(join(tmpdir(), "api-runtime-"));
const isTest = (f) => /\.test\.tsx?$/.test(f);
const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === "node_modules" ? [] : walk(p);
    return [p];
  });

for (const dir of ["api", "apps/web/src", "lib"]) {
  for (const file of walk(join(root, dir))) {
    const rel = relative(root, file);
    const dest = join(out, rel);
    mkdirSync(dirname(dest), { recursive: true });
    if (/\.tsx?$/.test(file) && !file.endsWith(".d.ts") && !isTest(file)) {
      const { outputText } = ts.transpileModule(readFileSync(file, "utf8"), {
        fileName: file,
        compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, verbatimModuleSyntax: false },
      });
      writeFileSync(dest.replace(/\.tsx?$/, ".js"), outputText);
    } else if (/\.(js|mjs|json)$/.test(file)) {
      copyFileSync(file, dest);
    }
  }
}
writeFileSync(join(out, "package.json"), JSON.stringify({ type: "module" }));
symlinkSync(join(root, "node_modules"), join(out, "node_modules"), "dir");

const entries = walk(join(root, "api"))
  .filter((f) => f.endsWith(".ts") && !isTest(f) && !relative(join(root, "api"), f).startsWith("_lib"))
  .map((f) => relative(root, f).replace(/\.ts$/, ".js"));

let failed = 0;
for (const entry of entries) {
  try {
    await import(pathToFileURL(join(out, entry)).href);
    console.log(`ok   ${entry}`);
  } catch (error) {
    failed++;
    console.error(`FAIL ${entry}: ${error?.code ?? ""} ${error?.message ?? error}`);
  }
}
rmSync(out, { recursive: true, force: true });
if (failed) {
  console.error(`[verify-api-runtime] ${failed} of ${entries.length} serverless entrypoint(s) fail to load under plain Node.`);
  process.exit(1);
}
console.log(`[verify-api-runtime] all ${entries.length} serverless entrypoints load.`);
