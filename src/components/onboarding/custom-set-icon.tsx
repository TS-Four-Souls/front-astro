import { cn } from "@/utils/cn";

/** The initials of a custom set's name ("Lucky Coins" → "LC"), for its icon among the official sets' icons. */
export function customSetInitials(name: string): string {
  const words = name.match(/[\p{L}\p{N}]+/gu) ?? [];
  const initials = words.length > 1 ? words.slice(0, 2).map((w) => w[0]!) : [...(words[0] ?? "?").slice(0, 2)];
  return initials.join("").toUpperCase();
}

/**
 * A custom set's icon, beside the official sets' (SetIcon): its initials in a rounded square. Coloured by
 * `currentColor`, sized by `className` (as SetIcon is).
 */
export const CustomSetIcon = ({ name, className }: { name: string; className?: string }) => (
  <svg viewBox="0 0 128 128" className={cn("shrink-0", className)} aria-hidden="true">
    <rect x="8" y="8" width="112" height="112" rx="28" fill="none" stroke="currentColor" strokeWidth="10" />
    <text
      x="64"
      y="66"
      textAnchor="middle"
      dominantBaseline="central"
      fontSize={customSetInitials(name).length > 1 ? 56 : 68}
      fontWeight="bold"
      fill="currentColor"
      style={{ fontFamily: "inherit" }}>
      {customSetInitials(name)}
    </text>
  </svg>
);
