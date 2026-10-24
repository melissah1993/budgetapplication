import { recordErrorReport } from "@/server/monitoring/record-error-report";

export const dynamic = "force-dynamic";

/** Client render errors. The body is scrubbed again before it is logged. */
export async function POST(request: Request) {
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
