import { NextResponse } from "next/server";
import { getUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { withinRateLimit } from "@/server/security/rate-limit";
import {
  EXPORT_FILENAME,
  ExportQueryError,
  ExportTooLargeError,
  buildExportZip,
  loadUserExport,
} from "@/server/services/export-service";
import type { AppSupabaseClient } from "@/server/supabase-client";

export const dynamic = "force-dynamic";

/**
 * The signed-in user's export. The body is the zip for this request.
 * Failures stay generic: the response never includes row contents. A
 * download counts as one change against the rate limit, since each one
 * reads every table.
 */
export async function GET(request: Request) {
  const user = await getUser();
  if (!user) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (!(await withinRateLimit("write"))) {
    return new NextResponse(
      "Too many downloads. Wait a minute and try again.",
      {
        status: 429,
        headers: { "Retry-After": "60", "Cache-Control": "no-store" },
      },
    );
  }

  const supabase = (await createClient()) as unknown as AppSupabaseClient;
  try {
    const tables = await loadUserExport(supabase);
    const zip = buildExportZip(tables, new Date().toISOString());
    return new NextResponse(Buffer.from(zip), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${EXPORT_FILENAME}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (
      error instanceof ExportQueryError ||
      error instanceof ExportTooLargeError
    ) {
      return new NextResponse("Export failed.", { status: 500 });
    }
    throw error;
  }
}
