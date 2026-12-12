"use client";

import { useState } from "react";
import Link from "next/link";
import { DEMO_VIDEOS, DemoLang } from "@/lib/config";
import { Footer } from "./Footer";

interface LandingPageProps {
  isAuthenticated?: boolean;
}

export function LandingPage({ isAuthenticated = false }: LandingPageProps) {
  const [lang, setLang] = useState<DemoLang>("en");
  const currentVideo = DEMO_VIDEOS[lang];

  return (
    <div className="min-h-screen bg-surface-page text-text-primary">
      {/* Minimal Top Bar */}
      <header className="border-b border-border-subtle bg-surface-card/90 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-sm font-bold text-brand-fg">
              L
            </span>
            <span className="text-lg font-bold tracking-tight text-text-primary">
              Lekha Desk
            </span>
          </Link>

          <div className="flex items-center gap-3">
            {isAuthenticated ? (
              <Link
                href="/"
                className="rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-brand-fg transition hover:bg-brand-hover"
              >
                Open Workspace →
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-lg px-3.5 py-2 text-xs font-semibold text-text-muted transition hover:bg-surface-muted hover:text-text-primary"
                >
                  Sign In
                </Link>
                <Link
                  href="/signup"
                  className="rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-brand-fg transition hover:bg-brand-hover"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero + Big Black Video Showcase Box */}
      <main className="mx-auto max-w-5xl px-4 pb-16 pt-12 sm:pt-16">
        <div className="mx-auto max-w-2xl text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-border-subtle bg-surface-card px-3.5 py-1 text-xs font-semibold text-text-muted shadow-2xs">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            Built for Indian Chartered Accountants • TallyPrime Ready
          </div>

          <h1 className="text-3xl font-extrabold tracking-tight text-text-primary sm:text-5xl">
            Bank Statement PDFs to TallyPrime XML in Seconds.
          </h1>

          <p className="mt-4 text-sm leading-relaxed text-text-muted sm:text-base">
            Upload digital bank statements, auto-verify every rupee with running balance
            checksums, bulk-map ledgers with auto-fill rules, and import directly via{" "}
            <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-xs font-semibold text-text-primary">
              Alt + O
            </code>
            .
          </p>

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <Link
              href={isAuthenticated ? "/" : "/signup"}
              className="rounded-xl bg-brand px-6 py-3 text-sm font-semibold text-brand-fg shadow-xs transition hover:bg-brand-hover"
            >
              {isAuthenticated ? "Go to Workspace" : "Start Free Account"}
            </Link>
            {!isAuthenticated && (
              <Link
                href="/login"
                className="rounded-xl border border-border-subtle bg-surface-card px-6 py-3 text-sm font-semibold text-text-primary transition hover:bg-surface-muted"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>

        {/* Big Black Video Showcase Box (English / Hindi Toggle) */}
        <section className="mt-12 rounded-2xl border border-showcase-border bg-showcase p-4 shadow-2xl sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 px-1">
            <div className="flex items-center gap-2.5">
              <span className="h-2.5 w-2.5 rounded-full bg-accent" />
              <span className="text-xs font-semibold tracking-wide text-zinc-200 sm:text-sm">
                See How Lekha Desk Works
              </span>
            </div>

            {/* English | Hindi Toggle */}
            <div className="inline-flex rounded-xl border border-showcase-border bg-zinc-900 p-1 text-xs font-semibold">
              {(["en", "hi"] as DemoLang[]).map((code) => {
                const active = lang === code;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setLang(code)}
                    className={`rounded-lg px-4 py-1.5 transition ${
                      active
                        ? "bg-white text-black shadow-xs"
                        : "text-zinc-400 hover:text-zinc-100"
                    }`}
                  >
                    {DEMO_VIDEOS[code].label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 16:9 Responsive YouTube Embed */}
          <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-showcase-border bg-black">
            <iframe
              key={currentVideo.youtubeId + lang}
              src={`https://www.youtube-nocookie.com/embed/${currentVideo.youtubeId}?rel=0&modestbranding=1`}
              title={currentVideo.title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
              className="h-full w-full"
            />
          </div>

          {/* 3-Step Strip inside Showcase */}
          <div className="mt-5 grid grid-cols-1 gap-3 border-t border-showcase-border pt-5 text-left sm:grid-cols-3">
            <div className="rounded-xl bg-zinc-900/70 p-3.5">
              <div className="font-mono text-[11px] font-bold text-accent">01</div>
              <div className="mt-1 text-xs font-semibold text-zinc-100">
                Upload Digital PDF
              </div>
              <p className="mt-1 text-[11px] text-zinc-400">
                HDFC, IDFC FIRST, BOB, SCBL &amp; password-protected PDFs supported.
              </p>
            </div>
            <div className="rounded-xl bg-zinc-900/70 p-3.5">
              <div className="font-mono text-[11px] font-bold text-accent">02</div>
              <div className="mt-1 text-xs font-semibold text-zinc-100">
                Auto-Verify &amp; Map Ledgers
              </div>
              <p className="mt-1 text-[11px] text-zinc-400">
                100% running balance checksum + saved keyword rules for next month.
              </p>
            </div>
            <div className="rounded-xl bg-zinc-900/70 p-3.5">
              <div className="font-mono text-[11px] font-bold text-accent">03</div>
              <div className="mt-1 text-xs font-semibold text-zinc-100">
                Import XML in TallyPrime
              </div>
              <p className="mt-1 text-[11px] text-zinc-400">
                Download Tally-ready XML and import cleanly via Alt + O.
              </p>
            </div>
          </div>
        </section>

      </main>

      <Footer />
    </div>
  );
}
