import type { ReactNode } from "react";
import "./globals.css";
export const metadata = { title: "AI Factory | Development workspace", description: "A cloud development workspace for projects, models and agents." };
export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}