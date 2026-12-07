import type { Metadata } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";

// The logo uses outlined Archivo glyphs. The interface uses the same family.
const archivo = Archivo({ subsets: ["latin"], variable: "--font", axes: ["wdth"] });

export const metadata: Metadata = {
  title: "Tripwire",
  description: "Your perps, driven by what prediction markets know.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={archivo.variable}>
      <body>{children}</body>
    </html>
  );
}
