import type { Metadata } from "next";
import { themeCSSVars } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  title: "Lekha Desk — Bank Statement PDF to TallyPrime XML",
  description:
    "Convert Indian bank statement PDFs into TallyPrime-ready accounting vouchers in seconds.",
  icons: {
    icon: "/logo.png",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" style={themeCSSVars()} suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className="bg-surface-page text-text-primary antialiased"
      >
        {children}
      </body>
    </html>
  );
}
