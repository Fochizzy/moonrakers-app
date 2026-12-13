import type { Metadata } from "next";
import type { CSSProperties } from "react";

import { MOONRAKERS_PALETTE } from "@/theme/moonrakersPalette";
import { PLAYER_COLOR_ACCENTS } from "@/utils/playerColor";

import "./globals.css";

const paletteStyle = {
  "--bg": MOONRAKERS_PALETTE.background,
  "--bg-deep": MOONRAKERS_PALETTE.deep,
  "--surface": MOONRAKERS_PALETTE.surface,
  "--surface-alt": MOONRAKERS_PALETTE.raised,
  "--steel": MOONRAKERS_PALETTE.steel,
  "--alloy": MOONRAKERS_PALETTE.alloy,
  "--accent": MOONRAKERS_PALETTE.accent,
  "--accent-pressed": MOONRAKERS_PALETTE.accentPressed,
  "--on-accent": MOONRAKERS_PALETTE.onAccent,
  "--text": MOONRAKERS_PALETTE.secondaryText,
  "--text-strong": MOONRAKERS_PALETTE.text,
  "--muted": MOONRAKERS_PALETTE.mutedText,
  "--blue": PLAYER_COLOR_ACCENTS.blue,
} as CSSProperties;

export const metadata: Metadata = {
  // Without a base, page-level `openGraph.url` and canonical links are emitted
  // relative, which no link unfurler can resolve.
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.moonrakersapp.org",
  ),
  title: "Moonraker’s Analytics",
  description:
    "The signed-in companion dashboard for Moonraker’s Analytics, the app that tracks a game of Moonrakers turn by turn",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" style={paletteStyle}>
      <body>{children}</body>
    </html>
  );
}
