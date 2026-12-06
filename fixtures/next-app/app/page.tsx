import { safeRedirectPath } from "@josefinaestevez/auth";
import { createServerClient } from "@josefinaestevez/auth/supabase/server";
import { Status } from "./status";

// Reads cookies, so it renders per request.
export const dynamic = "force-dynamic";

export default async function Page() {
  const supabase = await createServerClient();
  const { data } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));
  return (
    <main>
      <p>
        Server user: {data.user ? "yes" : "none"} · next: {safeRedirectPath("/journal")}
      </p>
      <Status />
    </main>
  );
}
