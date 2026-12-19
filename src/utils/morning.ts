import type { CityWeather, HourlyForecast, MorningConfig, TimeFormat } from '../types';
import { formatHourlyLabel, getCityClock } from './time';
import { describeWMO } from './weather';

// Use the home date even when the tablet is traveling or the weather cache predates DST.
export function homeTime(now: number, zone: string, offset: number | undefined, format: TimeFormat) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', hour12: false,
    }).formatToParts(now);
    const value = (name: string) => Number(parts.find(p => p.type === name)!.value);
    const local = Date.UTC(value('year'), value('month') - 1, value('day'), value('hour') % 24, value('minute'));
    offset = (local - Math.floor(now / 60000) * 60000) / 1000;
  } catch {
    // Older Safari versions can fall back to the offset from Open-Meteo.
  }
  return getCityClock(now, offset, format);
}

export function inMorningWindow(config: MorningConfig | null | undefined, daySerial: number, hour: number) {
  return !!config?.enabled && hour >= config.startHour && hour < config.endHour &&
    config.days.indexOf(new Date(daySerial * 86400000).getUTCDay()) !== -1;
}

export function weatherBrief(w: CityWeather, hours: HourlyForecast[], format: TimeFormat) {
  for (const kind of ['storm', 'snow', 'rain', 'drizzle']) {
    const match = hours.find(h => describeWMO(h.weatherCode).kind === kind);
    if (match) {
      const label = kind === 'storm' ? 'Thunderstorms' : kind[0].toUpperCase() + kind.slice(1);
      return label + ' expected around ' + formatHourlyLabel(match.time, format) + '.';
    }
  }
  const wet = hours.find(h => h.precipProb >= 60);
  if (wet) return 'Precipitation likely around ' + formatHourlyLabel(wet.time, format) + '.';
  if (w.windKmh >= 40) return 'Strong winds right now.';
  const windy = hours.find(h => (h.windKmh || 0) >= 40);
  if (windy) return 'Strong winds around ' + formatHourlyLabel(windy.time, format) + '.';
  const change = hours.find(h => Math.abs(h.tempC - w.tempC) >= 8);
  if (change) return (change.tempC < w.tempC ? 'Cooling down' : 'Warming up') + ' by ' + formatHourlyLabel(change.time, format) + '.';
  if (!hours.length) return describeWMO(w.weatherCode).label + ' right now.';
  const midday = hours[Math.floor(hours.length / 2)];
  return describeWMO(midday.weatherCode).label + ' around ' + formatHourlyLabel(midday.time, format) + '.';
}
