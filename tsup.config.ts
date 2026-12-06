import { defineConfig, type Options } from "tsup";

const shared: Options = {
  format: ["esm"],
  dts: true,
  sourcemap: true,
  target: "es2022",
};

export default defineConfig([
  {
    ...shared,
    entry: {
      index: "src/index.ts",
      "supabase/client": "src/supabase/client.ts",
      "supabase/server": "src/supabase/server.ts",
      "supabase/proxy": "src/supabase/proxy.ts",
      "supabase/callback": "src/supabase/callback.ts",
    },
  },
  {
    ...shared,
    entry: { react: "src/react.ts" },
    // Bundling drops module directives, so add "use client" back for the React entry.
    banner: { js: '"use client";' },
  },
]);
