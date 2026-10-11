import type { Metadata } from "next";
import { cookies } from "next/headers";
import "./globals.css";
import { Providers } from "@/components/providers";
import {
  COLOR_MODE_COOKIE,
  DEFAULT_COLOR_MODE,
  isColorModePreference,
} from "@/lib/theme/color-mode";

export const metadata: Metadata = {
  title: "Mission Control",
  description: "Rocket your money management to reach your mission.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const storedColorMode = cookieStore.get(COLOR_MODE_COOKIE)?.value;
  const colorMode = isColorModePreference(storedColorMode)
    ? storedColorMode
    : DEFAULT_COLOR_MODE;

  return (
    <html
      lang="en"
      data-color-mode={colorMode}
      data-light-theme="light"
      data-dark-theme="dark"
      suppressHydrationWarning
    >
      <body className="min-h-screen antialiased" suppressHydrationWarning>
        <Providers colorMode={colorMode}>{children}</Providers>
      </body>
    </html>
  );
}
