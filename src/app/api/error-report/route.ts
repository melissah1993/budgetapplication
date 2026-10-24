import { getUser } from "@/lib/supabase/get-user";
import { recordErrorReport } from "@/server/monitoring/record-error-report";
import { withinRateLimit } from "@/server/security/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Client render errors from a signed-in session. A signed-out visitor's
 * report is not recorded, so the endpoint cannot be used to fill the logs
 * anonymously, and a session may send 10 a minute (rules.md Security #21).
 * Server errors on public pages are still recorded by `instrumentation.ts`.
 * The body is scrubbed again before it is logged.
 */
export async function POST(request: Request) {
  const user = await getUser();
  if (!user) return new Response(null, { status: 401 });
  if (!(await withinRateLimit("error_report"))) {
    return new Response(null, { status: 429 });
  }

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
