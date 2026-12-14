"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { DEMO_VIDEO } from "@/lib/config";
import { Footer } from "./Footer";
import { BrandLogo } from "./BrandLogo";

interface LandingPageProps {
  isAuthenticated?: boolean;
}

export function LandingPage({ isAuthenticated = false }: LandingPageProps) {
  const [playing, setPlaying] = useState(false);

  return (
    <div className="min-h-screen bg-surface-page text-text-primary">
      {/* Minimal Top Bar */}
      <header className="sticky top-0 z-20 border-b border-border-subtle bg-surface-card/90 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:h-16">
          <BrandLogo size="md" href="/" />

          <div className="flex items-center gap-2 sm:gap-3">
            {isAuthenticated ? (
              <Link
                href="/"
                className="rounded-lg bg-brand px-3.5 py-2 text-xs font-semibold text-brand-fg transition hover:bg-brand-hover sm:px-4"
              >
                Open Workspace →
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-lg px-3 py-2 text-xs font-semibold text-text-muted transition hover:bg-surface-muted hover:text-text-primary sm:px-3.5"
                >
                  Sign In
                </Link>
                <Link
                  href="/signup"
                  className="rounded-lg bg-brand px-3.5 py-2 text-xs font-semibold text-brand-fg transition hover:bg-brand-hover sm:px-4"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Mobile-First Hero + Big Black Video Showcase Box */}
      <main className="mx-auto max-w-7xl px-4 pb-14 pt-8 sm:px-6 sm:pb-16 sm:pt-14">
        <div className="mx-auto max-w-2xl text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-border-subtle bg-surface-card px-3 py-1 text-[11px] font-semibold text-text-muted shadow-2xs sm:mb-4 sm:px-3.5 sm:text-xs">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            Built for Indian CAs • TallyPrime Ready
          </div>

          <h1 className="text-2xl font-extrabold leading-tight tracking-tight text-text-primary sm:text-5xl">
            Bank Statement PDFs to TallyPrime XML in Seconds.
          </h1>

          <p className="mt-3 text-sm leading-relaxed text-text-muted sm:mt-4 sm:text-base">
            Upload digital bank statements or forward them on WhatsApp. Auto-verify every
            rupee, bulk-map ledgers, and import directly via{" "}
            <code className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-xs font-semibold text-text-primary">
              Alt + O
            </code>
            .
          </p>

          <div className="mt-6 flex flex-col items-center justify-center gap-2.5 sm:mt-7 sm:flex-row sm:gap-3">
            <Link
              href={isAuthenticated ? "/" : "/signup"}
              className="w-full rounded-xl bg-brand px-6 py-3 text-center text-sm font-semibold text-brand-fg shadow-xs transition hover:bg-brand-hover sm:w-auto"
            >
              {isAuthenticated ? "Go to Workspace" : "Start 14-Day Free Trial"}
            </Link>
            {!isAuthenticated && (
              <Link
                href="/login"
                className="w-full rounded-xl border border-border-subtle bg-surface-card px-6 py-3 text-center text-sm font-semibold text-text-primary transition hover:bg-surface-muted sm:w-auto"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>

        {/* Big Black Rectangular Showcase Box (Image.png Click-to-Play Facade -> YouTube) */}
        <section className="mt-8 rounded-2xl border border-showcase-border bg-showcase p-3 shadow-2xl sm:mt-12 sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-accent" />
              <span className="text-xs font-semibold tracking-wide text-zinc-200 sm:text-sm">
                See How Lekha Desk Works
              </span>
            </div>
            <span className="rounded-full border border-showcase-border bg-zinc-900 px-2.5 py-0.5 text-[11px] font-medium text-zinc-400">
              {playing ? "Playing Demo" : "Tap to Play"}
            </span>
          </div>

          <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-showcase-border bg-black">
            {playing ? (
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${DEMO_VIDEO.youtubeId}?autoplay=1&rel=0&modestbranding=1`}
                title={DEMO_VIDEO.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                className="h-full w-full"
              />
            ) : (
              <button
                type="button"
                onClick={() => setPlaying(true)}
                aria-label="Play Lekha Desk demo video"
                className="group relative block h-full w-full cursor-pointer text-left focus:outline-none"
              >
                <Image
                  src={DEMO_VIDEO.thumbnail}
                  alt={DEMO_VIDEO.title}
                  fill
                  priority
                  sizes="(max-width: 768px) 100vw, 1280px"
                  className="object-cover transition duration-300 group-hover:scale-[1.02]"
                />
                <div className="absolute inset-0 bg-black/25 transition group-hover:bg-black/35" />

                {/* Centered Play Button Overlay */}
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                  <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/95 text-black shadow-2xl ring-8 ring-black/25 transition duration-200 group-hover:scale-110 group-active:scale-95 sm:h-20 sm:w-20">
                    <svg
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      className="ml-1 h-7 w-7 sm:h-9 sm:w-9"
                      aria-hidden="true"
                    >
                      <path d="M8 5.14v14l11-7-11-7z" />
                    </svg>
                  </span>
                  <span className="rounded-full bg-black/75 px-3.5 py-1 text-xs font-semibold text-white backdrop-blur-xs">
                    Watch Demo
                  </span>
                </div>
              </button>
            )}
          </div>

          {/* 3-Step Strip inside Showcase */}
          <div className="mt-4 grid grid-cols-1 gap-2.5 border-t border-showcase-border pt-4 text-left sm:mt-5 sm:grid-cols-3 sm:gap-3 sm:pt-5">
            <div className="rounded-xl bg-zinc-900/70 p-3.5">
              <div className="font-mono text-[11px] font-bold text-accent">01</div>
              <div className="mt-1 text-xs font-semibold text-zinc-100">
                Upload or Forward on WhatsApp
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
                100% running balance checksum + Tally ledger autocomplete &amp; auto-fill rules.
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
