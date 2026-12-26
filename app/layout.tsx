import type { ReactNode } from "react";
import "./globals.css";
export const metadata = {
  title: "AI Factory | Development workspace",
  description: "A cloud development workspace for projects, models and agents.",
  applicationName: "AI Factory",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "AI Factory", statusBarStyle: "black-translucent" as const },
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
};
export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}

