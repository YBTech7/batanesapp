import { describe, expect, it } from 'vitest';
import {
  AI_CAPABILITIES,
  AVIATION_COMPLIANCE_NOTICE,
  BATANES_STATIONS,
  FLIGHT_CORRIDORS,
  computeAdvisoryBand,
  computeDewPointC,
  computeHeatIndexC,
  computeMaritimeCondition,
  computeRevisionDelta,
  computeRunwayWindComponents,
  computeThunderstormRisk,
  daysUntilManilaDate,
  degreesToCardinal,
  finiteOrNull,
  formatManilaDateTime,
  formatManilaTime,
  getManilaDateKey,
  getManilaHour,
  isWithinQuietHoursManila,
  kmhToKnots,
  knotsToKmh,
  parseManilaAwareDate,
  wmoCodeToCondition,
} from '../src/shared/weatherMath.ts';

describe('Batanes Meteorological, Null-Safety & Aviation Calculations', () => {
  it('never coerces missing or invalid weather readings to zero', () => {
    expect(finiteOrNull(null)).toBeNull();
    expect(finiteOrNull(undefined)).toBeNull();
    expect(finiteOrNull('')).toBeNull();
    expect(finiteOrNull(Number.NaN)).toBeNull();
    expect(finiteOrNull(0)).toBe(0);
    expect(kmhToKnots(null)).toBeNull();
    expect(knotsToKmh(null)).toBeNull();
    expect(degreesToCardinal(null)).toBe('N/A');
    expect(computeDewPointC(null, 80)).toBeNull();
    expect(computeHeatIndexC(30, null)).toBeNull();
    expect(computeRunwayWindComponents(null, 20, 60, 60, '06/24')).toBeNull();
    expect(wmoCodeToCondition(null)).toEqual({ label: 'Unavailable', category: 'unknown' });
  });

  it('converts km/h and knots accurately', () => {
    expect(kmhToKnots(37.04)).toBeCloseTo(20, 1);
    expect(knotsToKmh(20)).toBeCloseTo(37, 0);
  });

  it('computes exact Basco Airport RWY 06/24 direct headwind and 90-degree crosswind', () => {
    const direct = computeRunwayWindComponents(20, 25, 60, 60, '06/24');
    expect(direct).not.toBeNull();
    expect(direct!.bestRunwayEnd).toBe('RWY 06');
    expect(direct!.headwindKt).toBeCloseTo(20, 1);
    expect(direct!.crosswindKt).toBeCloseTo(0, 1);
    expect(direct!.crosswindSide).toBe('Aligned');

    const pureCross = computeRunwayWindComponents(18, 24, 150, 60, '06/24');
    expect(pureCross!.crosswindKt).toBeCloseTo(18, 1);
    expect(pureCross!.crosswindGustKt).toBeCloseTo(24, 1);
    expect(pureCross!.headwindKt).toBeCloseTo(0, 1);

    const reciprocal = computeRunwayWindComponents(15, 20, 240, 60, '06/24');
    expect(reciprocal!.bestRunwayEnd).toBe('RWY 24');
    expect(reciprocal!.headwindKt).toBeCloseTo(15, 1);
    expect(reciprocal!.crosswindKt).toBeCloseTo(0, 1);
  });

  it('calculates Magnus-Tetens dew point, NOAA Rothfusz heat index, and thunderstorm risk', () => {
    const dp = computeDewPointC(28, 80);
    expect(dp).toBeGreaterThan(23.5);
    expect(dp).toBeLessThan(24.8);

    expect(computeHeatIndexC(32, 75)).toBeGreaterThan(39);
    expect(computeHeatIndexC(22, 70)).toBe(22);

    expect(computeThunderstormRisk(95, 200)).toBe('ACTIVE');
    expect(computeThunderstormRisk(3, 1450)).toBe('POSSIBLE');
    expect(computeThunderstormRisk(1, 200)).toBe('NONE');
  });

  it('evaluates maritime Douglas sea scale and Beaufort force with null handling', () => {
    const calm = computeMaritimeCondition(0.4, 6, 90, 0.3, 8, 11);
    expect(calm.douglasScale).toBe(2);
    expect(calm.beaufortForce).toBe(3);
    expect(calm.crossingAdvisory).toBe('NOMINAL');

    const severe = computeMaritimeCondition(3.4, 10, 45, 2.8, 28, 36);
    expect(severe.douglasScale).toBe(5);
    expect(severe.crossingAdvisory).toBe('SEVERE');

    const missing = computeMaritimeCondition(null, null, null, null, null, null);
    expect(missing.douglasScale).toBeNull();
    expect(missing.beaufortForce).toBeNull();
    expect(missing.douglasLabel).toBe('Unavailable');
  });

  it('detects significant forecast revision deltas accurately', () => {
    const delta = computeRevisionDelta(
      {
        id: 'rev-1',
        stationId: 'basco_airport',
        recordedAtIso: '2026-12-13T00:00:00Z',
        recordedAtManila: 'Dec 13, 2026, 08:00 PHT',
        temperatureC: 26.0,
        windSpeedKt: 12.0,
        windGustsKt: 16.0,
        surfacePressureHpa: 1014.0,
        precipitationMm: 0.0,
        advisoryBand: 'NOMINAL',
      },
      {
        temperatureC: 25.2,
        windSpeedKt: 21.0,
        windGustsKt: 28.0,
        surfacePressureHpa: 1009.5,
        precipitationMm: 4.2,
        advisoryBand: 'ELEVATED',
      }
    );
    expect(delta).not.toBeNull();
    expect(delta!.significantChange).toBe(true);
    expect(delta!.windDeltaKt).toBe(9);
    expect(delta!.pressureDeltaHpa).toBe(-4.5);
    expect(delta!.summary).toContain('NOMINAL → ELEVATED');
  });

  it('evaluates Asia/Manila quiet hours for both overnight and daytime windows', () => {
    // Overnight 22:00 - 06:00
    expect(isWithinQuietHoursManila(23, 22, 6)).toBe(true);
    expect(isWithinQuietHoursManila(3, 22, 6)).toBe(true);
    expect(isWithinQuietHoursManila(10, 22, 6)).toBe(false);
    // Daytime 13:00 - 15:00
    expect(isWithinQuietHoursManila(14, 13, 15)).toBe(true);
    expect(isWithinQuietHoursManila(16, 13, 15)).toBe(false);
    // Identical start/end disables quiet hours
    expect(isWithinQuietHoursManila(12, 0, 0)).toBe(false);
  });

  it('computes transparent advisory bands and always attaches aviation compliance disclaimer', () => {
    const nominal = computeAdvisoryBand({
      windKt: 8,
      gustKt: 12,
      crosswindKt: 4,
      precipitationMm: 0,
      visibilityM: 10000,
      waveHeightM: 0.7,
      weatherCode: 1,
    });
    expect(nominal.overallBand).toBe('NOMINAL');
    expect(nominal.aviationComplianceNotice).toBe(AVIATION_COMPLIANCE_NOTICE);

    const severe = computeAdvisoryBand({
      windKt: 30,
      gustKt: 42,
      crosswindKt: 24,
      precipitationMm: 14,
      visibilityM: 1200,
      waveHeightM: 3.5,
      weatherCode: 96,
    });
    expect(severe.overallBand).toBe('SEVERE');
    expect(severe.severityIndex).toBeGreaterThanOrEqual(75);
  });

  it('handles Philippine Standard Time (Asia/Manila UTC+8) and trip countdowns deterministically', () => {
    const utcIso = '2026-12-13T00:30:00Z';
    expect(getManilaDateKey(utcIso)).toBe('2026-12-13');
    expect(getManilaHour(utcIso)).toBe(8);
    expect(formatManilaTime(utcIso)).toBe('08:30 PHT');
    expect(formatManilaDateTime(utcIso)).toContain('PHT');

    const parsed = parseManilaAwareDate('2026-12-13T14:00');
    expect(parsed.toISOString()).toBe('2026-12-13T06:00:00.000Z');

    const refNow = new Date('2026-12-13T02:00:00Z'); // 10:00 PHT Dec 13
    expect(daysUntilManilaDate('2026-12-13', refNow)).toBe(0);
    expect(daysUntilManilaDate('2026-12-16', refNow)).toBe(3);
    expect(daysUntilManilaDate('2026-12-20', refNow)).toBe(7);
  });

  it('defines all 6 Batanes stations, 3 flight corridors, and all 10 AI capabilities (AI-01..AI-10)', () => {
    expect(BATANES_STATIONS).toHaveLength(6);
    expect(FLIGHT_CORRIDORS).toHaveLength(3);
    expect(AI_CAPABILITIES).toHaveLength(10);
    expect(AI_CAPABILITIES.map((c) => c.code)).toEqual([
      'AI-01',
      'AI-02',
      'AI-03',
      'AI-04',
      'AI-05',
      'AI-06',
      'AI-07',
      'AI-08',
      'AI-09',
      'AI-10',
    ]);
  });
});
