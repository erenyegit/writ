import type { Metadata } from "next";

import { Header } from "@/components/Header";

import { Providers } from "./providers";
import "./globals.css";

export const metadata: Metadata = {
  title: "Arcanum — Options yield on Arc",
  description:
    "Sell cash-settled BTC options, receive premiums up front in USDC. Built on Arc: USDC gas, sub-second finality.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>
          <Header />
          <main className="mx-auto w-full max-w-6xl px-4 pb-24">{children}</main>
          <footer className="border-t border-ink-700/60 py-6 text-center text-xs text-slate-500">
            Arcanum · Arc Testnet · unaudited MVP — testnet funds only
          </footer>
        </Providers>
      </body>
    </html>
  );
}
