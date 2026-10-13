"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import {
  COLOR_MODE_COOKIE,
  isColorModePreference,
} from "@/lib/theme/color-mode";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

export async function setColorModePreference(formData: FormData) {
  const value = formData.get("mode");
  if (!isColorModePreference(value)) return;

  const cookieStore = await cookies();
  cookieStore.set(COLOR_MODE_COOKIE, value, {
    path: "/",
    maxAge: ONE_YEAR_SECONDS,
    sameSite: "lax",
  });

  // layout.tsx reads the cookie via cookies(), which already opts it into
  // dynamic rendering — this just forces an immediate refresh of the
  // current route (including layouts) so the new theme applies without a
  // full reload.
  revalidatePath("/", "layout");
}
