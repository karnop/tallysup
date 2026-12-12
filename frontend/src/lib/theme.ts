import type { CSSProperties } from "react";

/**
 * Single source of truth for Lekha Desk brand colors.
 * Change any hex code here to re-theme the entire app in one click.
 */
export const THEME = {
  brand: "#0F172A",
  brandHover: "#1E293B",
  brandForeground: "#FFFFFF",

  accent: "#059669",
  accentHover: "#047857",
  accentSoft: "#ECFDF5",
  accentText: "#065F46",

  surfacePage: "#F8FAFC",
  surfaceCard: "#FFFFFF",
  surfaceMuted: "#F1F5F9",
  borderSubtle: "#E2E8F0",

  textPrimary: "#0F172A",
  textMuted: "#64748B",

  danger: "#DC2626",
  dangerSoft: "#FEF2F2",
  dangerBorder: "#FECACA",
  dangerText: "#991B1B",

  warning: "#D97706",
  warningSoft: "#FEF3C7",
  warningText: "#92400E",

  showcaseBg: "#09090B",
  showcaseBorder: "#27272A",
} as const;

export function themeCSSVars(): CSSProperties {
  return {
    "--ts-brand": THEME.brand,
    "--ts-brand-hover": THEME.brandHover,
    "--ts-brand-fg": THEME.brandForeground,
    "--ts-accent": THEME.accent,
    "--ts-accent-hover": THEME.accentHover,
    "--ts-accent-soft": THEME.accentSoft,
    "--ts-accent-text": THEME.accentText,
    "--ts-surface-page": THEME.surfacePage,
    "--ts-surface-card": THEME.surfaceCard,
    "--ts-surface-muted": THEME.surfaceMuted,
    "--ts-border-subtle": THEME.borderSubtle,
    "--ts-text-primary": THEME.textPrimary,
    "--ts-text-muted": THEME.textMuted,
    "--ts-danger": THEME.danger,
    "--ts-danger-soft": THEME.dangerSoft,
    "--ts-danger-border": THEME.dangerBorder,
    "--ts-danger-text": THEME.dangerText,
    "--ts-warning": THEME.warning,
    "--ts-warning-soft": THEME.warningSoft,
    "--ts-warning-text": THEME.warningText,
    "--ts-showcase-bg": THEME.showcaseBg,
    "--ts-showcase-border": THEME.showcaseBorder,
  } as CSSProperties;
}
