import { type WeatherSymbol, weatherSymbol } from "@bauplaner/core";
import {
  IconCloud,
  IconCloudFog,
  IconCloudRain,
  IconCloudStorm,
  IconDroplets,
  IconSnowflake,
  IconSun,
  IconWind,
} from "@tabler/icons-react";

/** Sonne hinter Wolke, dafür hat die Sammlung nichts. */
function SunCloud({ size }: { size: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M8 3v1.5M3.5 8H5M4.8 4.8l1 1M11.2 4.8l-1 1M6 10.5a3 3 0 1 1 5-3" />
      <path d="M10 20a4 4 0 0 1-.4-8a5 5 0 0 1 9.4 1.6a3.3 3.3 0 0 1-.7 6.4z" />
    </svg>
  );
}

const ICONS: Record<WeatherSymbol, [typeof IconSun | typeof SunCloud, string]> = {
  sonne: [IconSun, "#e8a100"],
  heiter: [SunCloud, "#d9920b"],
  wolke: [IconCloud, "#7b8794"],
  nebel: [IconCloudFog, "#7b8794"],
  niesel: [IconDroplets, "#2b82d9"],
  regen: [IconCloudRain, "#1c6fc4"],
  schnee: [IconSnowflake, "#3ba7c9"],
  gewitter: [IconCloudStorm, "#7048c8"],
  wind: [IconWind, "#5c6b7a"],
};

/** Schmuck neben der Wetterlage, die als Text immer dabeisteht. */
export function WeatherIcon({ condition, size = 20 }: { condition: string; size?: number }) {
  const symbol = weatherSymbol(condition);
  if (!symbol) return null;
  const [Icon, color] = ICONS[symbol];
  return (
    <span data-wetter={symbol} aria-hidden="true" style={{ color, display: "inline-flex", flexShrink: 0 }}>
      <Icon size={size} />
    </span>
  );
}
