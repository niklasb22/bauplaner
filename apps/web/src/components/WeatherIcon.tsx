import { sunCloudPaths, type WeatherSymbol, weatherColors, weatherSymbol } from "@bauplaner/core";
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
      {sunCloudPaths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

const ICONS: Record<WeatherSymbol, typeof IconSun | typeof SunCloud> = {
  sonne: IconSun,
  heiter: SunCloud,
  wolke: IconCloud,
  nebel: IconCloudFog,
  niesel: IconDroplets,
  regen: IconCloudRain,
  schnee: IconSnowflake,
  gewitter: IconCloudStorm,
  wind: IconWind,
};

/** Schmuck neben der Wetterlage, die als Text immer dabeisteht. */
export function WeatherIcon({ condition, size = 20 }: { condition: string; size?: number }) {
  const symbol = weatherSymbol(condition);
  if (!symbol) return null;
  const Icon = ICONS[symbol];
  return (
    <span
      data-wetter={symbol}
      aria-hidden="true"
      style={{ color: weatherColors[symbol], display: "inline-flex", flexShrink: 0 }}
    >
      <Icon size={size} />
    </span>
  );
}
