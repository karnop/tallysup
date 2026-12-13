import Link from "next/link";

interface BrandLogoProps {
  size?: "sm" | "md";
  inverted?: boolean;
  href?: string;
}

export function BrandLogo({
  size = "sm",
  inverted = false,
  href,
}: BrandLogoProps) {
  const imgClass =
    size === "md"
      ? "h-8 w-8 rounded-lg object-contain"
      : "h-7 w-7 rounded-lg object-contain";
  const textClass =
    size === "md"
      ? `text-lg font-bold tracking-tight ${inverted ? "text-white" : "text-text-primary"}`
      : `text-base font-bold tracking-tight ${inverted ? "text-white" : "text-text-primary"}`;

  const content = (
    <span className="inline-flex items-center gap-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.png" alt="Lekha Desk" className={imgClass} />
      <span className={textClass}>Lekha Desk</span>
    </span>
  );

  if (!href) return content;
  return <Link href={href}>{content}</Link>;
}
