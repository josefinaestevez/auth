import { defineConfig } from "tsup";

// One build, so the entries share chunks (react.js imports the config and client helpers instead of
// bundling its own copy). "use client" lives at the top of src/react.ts; check:package verifies that
// it survives bundling.
export default defineConfig({
  entry: {
    index: "src/index.ts",
    react: "src/react.ts",
    "supabase/client": "src/supabase/client.ts",
    "supabase/server": "src/supabase/server.ts",
    "supabase/proxy": "src/supabase/proxy.ts",
    "supabase/callback": "src/supabase/callback.ts",
  },
  format: ["esm"],
  dts: true,
  sourcemap: true,
  target: "es2022",
});
