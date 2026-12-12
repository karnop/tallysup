import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TallySup — HDFC PDF to TallyPrime XML",
  description: "Convert HDFC Bank statement PDFs into TallyPrime-ready accounting vouchers.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning className="bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}
