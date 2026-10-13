import { cookies } from "next/headers";
import {
  COLOR_MODE_COOKIE,
  DEFAULT_COLOR_MODE,
  isColorModePreference,
  type ColorModePreference,
} from "./color-mode";

/** Server-only: the viewer's stored theme preference, or the default. */
export async function readColorMode(): Promise<ColorModePreference> {
  const cookieStore = await cookies();
  const stored = cookieStore.get(COLOR_MODE_COOKIE)?.value;
  return isColorModePreference(stored) ? stored : DEFAULT_COLOR_MODE;
}
