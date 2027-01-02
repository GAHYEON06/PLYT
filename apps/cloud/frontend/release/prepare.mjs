import {
  existsSync,
  mkdirSync,
  cpSync,
  readFileSync,
  writeFileSync,
  readdirSync,
} from "node:fs";
import { stripTypeScriptTypes } from "node:module";
const dest = ".publish/";
mkdirSync(dest + "api", { recursive: true });
const js = stripTypeScriptTypes(readFileSync("src/supabase.ts", "utf8"), {
  mode: "transform",
});
writeFileSync(dest + "adapter.mjs", js);
cpSync("src/routes.json", dest + "routes.json");
for (const file of ["ws.mjs", "gateway.mjs"])
  cpSync("release/" + file, dest + "api/" + file);
cpSync("release/services.mjs", dest + "services.mjs");
cpSync("release/vercel.json", dest + "vercel.json");
cpSync("dist", dest + "public", { recursive: true });
writeFileSync(
  dest + "package.json",
  JSON.stringify({
    name: "plyt-cloud-06",
    private: true,
    type: "module",
    dependencies: {
      "@supabase/supabase-js": "2.121.0",
      ws: "8.23.2",
      sharp: "0.34.5",
    },
  }),
);
writeFileSync(dest + ".vercelignore", ".env*\n/index.html\n");
const local = existsSync(".env.local")
  ? readFileSync(".env.local", "utf8")
  : "";
for (const path of readdirSync(dest, { recursive: true })) {
  if (!/\.(html|mjs|js|json)$/.test(path) || path.startsWith(".vercel"))
    continue;
  const source = readFileSync(dest + path, "utf8");
  for (const key of ["SUPABASE_SERVICE_ROLE_KEY", "VITE_TOSS_ACCOUNT", "PLYT_TURN_SECRET"]) {
    const val =
      process.env[key]?.trim() ||
      local
        .split(/\r?\n/)
        .find((x) => x.startsWith(key + "="))
        ?.slice(key.length + 1)
        ?.trim()
        .replace(/"/g, "");
    if (val && source.includes(val)) throw Error("Sensitive value in " + path);
  }
}
