// Vercel Git builds start at the repository root. Keep the existing CLI bundle usable.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";

const frontend = fileURLToPath(new URL("../", import.meta.url));
const read = (url) => JSON.parse(readFileSync(url, "utf8"));
const config = read("vercel.json");
for (const [key, value] of Object.entries(
  read(new URL("vercel.json", import.meta.url)),
)) {
  if (!isDeepStrictEqual(config[key], value))
    throw Error("Vercel config mismatch: " + key);
}
const env = {
  ...process.env,
  VITE_DIRECT: "1",
  VITE_TOSS_ACCOUNT: " ",
  VITE_SUPABASE_URL: process.env.SUPABASE_URL,
  VITE_SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY,
};
for (const key of [
  "SUPABASE_URL",
  "SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
]) {
  if (!env[key]?.trim())
    throw Error("Missing Vercel environment variable: " + key);
}
const options = { cwd: frontend, stdio: "inherit", env };
execFileSync(
  "npm",
  ["ci", "--include=dev", "--no-audit", "--no-fund"],
  options,
);
execFileSync("npm", ["run", "build"], options);
execFileSync(process.execPath, ["release/prepare.mjs"], options);
