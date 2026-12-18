/**
 * Weather presets. Each number is a target level.
 *   cover 0-1 cloud coverage   dark 0-1 cloud darkness   fog 0-1 distance fog   groundFog 0-1 low mist
 *   rain, snow, lightning, tornado 0-1   wind in metres per second
 */
export const WEATHER = {
  clear: { label: 'Clear Sunny', cover: 0.12, dark: 0, fog: 0.04, groundFog: 0, rain: 0, snow: 0, wind: 3, lightning: 0, tornado: 0 },
  partly: { label: 'Partly Cloudy', cover: 0.45, dark: 0.05, fog: 0.06, groundFog: 0, rain: 0, snow: 0, wind: 7, lightning: 0, tornado: 0 },
  overcast: { label: 'Overcast', cover: 0.92, dark: 0.55, fog: 0.25, groundFog: 0, rain: 0, snow: 0, wind: 6, lightning: 0, tornado: 0 },
  lightRain: { label: 'Light Rain', cover: 0.88, dark: 0.6, fog: 0.3, groundFog: 0, rain: 0.35, snow: 0, wind: 8, lightning: 0, tornado: 0 },
  heavyRain: { label: 'Heavy Rain', cover: 1, dark: 0.8, fog: 0.5, groundFog: 0, rain: 1, snow: 0, wind: 16, lightning: 0, tornado: 0 },
  thunderstorm: { label: 'Thunderstorm', cover: 1, dark: 0.95, fog: 0.5, groundFog: 0, rain: 0.9, snow: 0, wind: 20, lightning: 1, tornado: 0 },
  fog: { label: 'Fog', cover: 0.5, dark: 0.3, fog: 1, groundFog: 0.3, rain: 0, snow: 0, wind: 2, lightning: 0, tornado: 0 },
  mist: { label: 'Misty Morning', cover: 0.35, dark: 0.05, fog: 0.55, groundFog: 1, rain: 0, snow: 0, wind: 1, lightning: 0, tornado: 0 },
  snow: { label: 'Snowfall', cover: 0.85, dark: 0.45, fog: 0.35, groundFog: 0, rain: 0, snow: 0.6, wind: 5, lightning: 0, tornado: 0 },
  blizzard: { label: 'Blizzard', cover: 1, dark: 0.7, fog: 0.8, groundFog: 0, rain: 0, snow: 1, wind: 24, lightning: 0, tornado: 0 },
  tornado: { label: 'Tornado Weather', cover: 1, dark: 1, fog: 0.5, groundFog: 0, rain: 0.4, snow: 0, wind: 28, lightning: 0.5, tornado: 1 },
};
export const ORDER = Object.keys(WEATHER);
export const KEYS = ['cover', 'dark', 'fog', 'groundFog', 'rain', 'snow', 'wind', 'lightning', 'tornado'];

/** The preset scaled by intensity: 0 is clear sky, 1 is the full preset. */
export function scaled(name, intensity = 1) {
  const a = WEATHER.clear, b = WEATHER[name] ?? a, t = Math.min(1, Math.max(0, intensity));
  return Object.fromEntries(KEYS.map((k) => [k, a[k] + (b[k] - a[k]) * t]));
}
