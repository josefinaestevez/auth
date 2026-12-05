// Fails if any file named in package.json "exports" is missing from the build output.
import { existsSync, readFileSync } from "node:fs";

const { exports } = JSON.parse(readFileSync("package.json", "utf8"));
const files = Object.values(exports).flatMap((target) =>
  typeof target === "string" ? [target] : Object.values(target)
);
const missing = files.filter((file) => !existsSync(file));

if (missing.length) {
  console.error(`Missing from the build (run npm run build first):\n- ${missing.join("\n- ")}`);
  process.exit(1);
}
console.log(`All ${files.length} export targets exist.`);
