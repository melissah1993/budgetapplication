import type { Metadata, Viewport } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";
import { readColorMode } from "@/lib/theme/read-color-mode";

const sans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-sans",
  display: "swap",
});

const mono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Mission Control",
  description: "Plan your finances with confidence.",
};

// Browser chrome matches the canvas (--bgColor-default in globals.css).
const THEME_COLOR = { dark: "#0a0e1a", light: "#faf8f4" };

export async function generateViewport(): Promise<Viewport> {
  const colorMode = await readColorMode();
  if (colorMode === "auto") {
    return {
      themeColor: [
        { media: "(prefers-color-scheme: dark)", color: THEME_COLOR.dark },
        { media: "(prefers-color-scheme: light)", color: THEME_COLOR.light },
      ],
    };
  }
  return { themeColor: THEME_COLOR[colorMode] };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const colorMode = await readColorMode();

  return (
    <html
      lang="en"
      className={`${sans.variable} ${mono.variable}`}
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
