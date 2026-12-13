// Dieselben Wettersymbole wie in der App. esbuild nimmt sie in den Server auf.
import { sunCloudPaths, type WeatherSymbol, weatherColors } from "@bauplaner/core";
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

const ICONS = {
  sonne: IconSun,
  wolke: IconCloud,
  nebel: IconCloudFog,
  niesel: IconDroplets,
  regen: IconCloudRain,
  schnee: IconSnowflake,
  gewitter: IconCloudStorm,
  wind: IconWind,
};

export function WeatherSign({ symbol }: { symbol: WeatherSymbol }) {
  const Icon = symbol === "heiter" ? null : ICONS[symbol];
  return (
    <span className="weathersymbol" style={{ color: weatherColors[symbol] }} aria-hidden="true">
      {Icon ? (
        <Icon size={15} />
      ) : (
        <svg
          width="15"
          height="15"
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
      )}
    </span>
  );
}
