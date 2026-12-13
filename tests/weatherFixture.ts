// Test-only Open-Meteo response. All seven dates match the API tests' travel window.
export function weatherFixture(url: URL) {
  const dates = Array.from({ length: 7 }, (_, i) => '2026-12-' + (13 + i));
  const hours = dates.flatMap(day => Array.from({ length: 24 }, (_, i) =>
    day + 'T' + String(i).padStart(2, '0') + ':00'));
  const temp = Number(url.searchParams.get('latitude')) > 19 ? 24.5 : 29;
  const current = {
    temperature_2m: temp, apparent_temperature: temp, relative_humidity_2m: 75,
    wind_speed_10m: 14, wind_direction_10m: 90, wind_gusts_10m: 23,
    precipitation: 0, weather_code: 2, visibility: 10000, surface_pressure: 1012,
    wave_height: 0.8, wave_period: 6, wave_direction: 90, swell_wave_height: 0.5,
  };
  const series = (time: string[], fields: Record<string, number>) => ({
    time, ...Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, time.map(() => value)])),
  });
  return {
    current: { ...current, time: hours[6] },
    hourly: series(hours, current),
    daily: series(dates, {
      temperature_2m_max: temp + 3, temperature_2m_min: temp - 2, weather_code: 2,
      wind_speed_10m_max: 18, wind_gusts_10m_max: 24, wind_direction_10m_dominant: 90,
      precipitation_sum: 0, precipitation_probability_max: 10, wave_height_max: 1,
    }),
  };
}
