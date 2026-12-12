export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";

/**
 * Swap the YouTube video IDs below when your real English & Hindi demo videos are ready.
 * Example: for https://www.youtube.com/watch?v=ABC123XYZ -> youtubeId: "ABC123XYZ"
 */
export const DEMO_VIDEOS = {
  en: {
    label: "English",
    title: "Lekha Desk Demo (English)",
    youtubeId: "M7lc1UVf-VE",
  },
  hi: {
    label: "हिन्दी",
    title: "Lekha Desk Demo (Hindi)",
    youtubeId: "ysz5S6PUM-U",
  },
} as const;

export type DemoLang = keyof typeof DEMO_VIDEOS;
