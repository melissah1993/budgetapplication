import { getUser } from "@/lib/supabase/get-user";
import { recordErrorReport } from "@/server/monitoring/record-error-report";

export const dynamic = "force-dynamic";

/**
 * Client render errors from a signed-in session. A signed-out visitor's
 * report is not recorded, so the endpoint cannot be used to fill the logs
 * anonymously; server errors on public pages are still recorded by
 * `instrumentation.ts`. The body is scrubbed again before it is logged.
 */
export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return new Response(null, { status: 401 });

  let raw: unknown = {};
  try {
    const text = await request.text();
    if (text.length <= 2_000) raw = JSON.parse(text) as unknown;
  } catch {
    raw = {};
  }
  recordErrorReport(raw);
  return new Response(null, { status: 204 });
}
