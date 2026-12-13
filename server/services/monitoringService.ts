import type {
  AdvisoryBand,
  MonitoringRunRecord,
  NotificationCategory,
  NotificationLogRecord,
  StationWeatherBundle,
} from '../../src/shared/types.ts';
import {
  BATANES_STATIONS,
  compareAdvisorySeverity,
  daysUntilManilaDate,
  formatManilaDateTime,
  getManilaDateKey,
  getManilaHour,
  isWithinQuietHoursManila,
} from '../../src/shared/weatherMath.ts';
import { dbService } from './databaseService.ts';
import { getStationWeather } from './weatherService.ts';

let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let schedulerActive = false;

export function getNotificationProviderStatus() {
  const externalEnabled = process.env.EXTERNAL_NOTIFICATIONS_ENABLED === 'true';
  const emailConfigured = Boolean(
    process.env.RESEND_API_KEY?.trim() && process.env.NOTIFICATION_FROM_EMAIL?.trim()
  );
  const smsConfigured = Boolean(process.env.SEMAPHORE_API_KEY?.trim());
  const missingEnvVars: string[] = [];
  if (!process.env.RESEND_API_KEY?.trim()) missingEnvVars.push('RESEND_API_KEY');
  if (!process.env.NOTIFICATION_FROM_EMAIL?.trim()) missingEnvVars.push('NOTIFICATION_FROM_EMAIL');
  if (!process.env.SEMAPHORE_API_KEY?.trim()) missingEnvVars.push('SEMAPHORE_API_KEY');

  return {
    externalEnabled,
    emailProviderConfigured: emailConfigured,
    smsProviderConfigured: smsConfigured,
    missingEnvVars,
    statusLabel: !externalEnabled
      ? 'Safeguard Active — In-App Logging & Dry-Run Only (External Email/SMS Disabled)'
      : emailConfigured || smsConfigured
        ? 'External Provider Configured'
        : 'Unavailable — Missing Email/SMS Provider Credentials',
  };
}

export function maskDestination(
  channel: 'in_app' | 'email' | 'sms' | 'browser_push',
  destination: string
): string {
  const trimmed = destination.trim();
  if (channel === 'in_app') return 'In-App Notification Center';
  if (channel === 'browser_push') return 'Browser Notification API';
  if (!trimmed) return 'Unconfigured';
  if (channel === 'email' && trimmed.includes('@')) {
    const [local, domain] = trimmed.split('@');
    return `${local.slice(0, 2)}***@${domain}`;
  }
  if (trimmed.length >= 6) {
    return `${trimmed.slice(0, 4)}****${trimmed.slice(-2)}`;
  }
  return '***';
}

export async function dispatchSafeNotification(params: {
  userId: string;
  subscriptionId: string | null;
  tripId?: string | null;
  stationId: StationWeatherBundle['station']['id'];
  category: NotificationCategory;
  dedupeKey: string;
  channel: 'in_app' | 'email' | 'sms' | 'browser_push';
  destination: string;
  severity: AdvisoryBand;
  title: string;
  message: string;
  now?: Date;
}): Promise<NotificationLogRecord | null> {
  const now = params.now ?? new Date();
  const prefs = await dbService.getPreferencesForUser(params.userId);
  const hourManila = getManilaHour(now);
  const notifConfig = getNotificationProviderStatus();

  let deliveryStatus: NotificationLogRecord['deliveryStatus'] = 'logged_in_app';

  // Enforce user quiet hours for non-severe external channels
  if (
    prefs.quietHoursEnabled &&
    params.severity !== 'SEVERE' &&
    params.channel !== 'in_app' &&
    isWithinQuietHoursManila(hourManila, prefs.quietStartHourManila, prefs.quietEndHourManila)
  ) {
    deliveryStatus = 'suppressed_quiet_hours';
  } else if (params.channel === 'email') {
    deliveryStatus = !notifConfig.externalEnabled
      ? 'queued_dry_run'
      : notifConfig.emailProviderConfigured
        ? 'queued_dry_run'
        : 'credentials_unavailable';
  } else if (params.channel === 'sms') {
    deliveryStatus = !notifConfig.externalEnabled
      ? 'queued_dry_run'
      : notifConfig.smsProviderConfigured
        ? 'queued_dry_run'
        : 'credentials_unavailable';
  } else if (params.channel === 'browser_push') {
    deliveryStatus = prefs.browserPushEnabled ? 'logged_in_app' : 'queued_dry_run';
  }

  return dbService.addNotificationLog({
    userId: params.userId,
    subscriptionId: params.subscriptionId,
    tripId: params.tripId ?? null,
    stationId: params.stationId,
    category: params.category,
    dedupeKey: params.dedupeKey,
    channel: params.channel,
    destinationMasked: maskDestination(params.channel, params.destination),
    severity: params.severity,
    title: params.title,
    message: params.message,
    deliveryStatus,
    retryCount: 0,
    failedReason: null,
  });
}

export async function executeMonitoringSweep(
  triggeredBy: MonitoringRunRecord['triggeredBy']
): Promise<MonitoringRunRecord> {
  const now = new Date();
  const manilaDateKey = getManilaDateKey(now);
  const manilaHour = getManilaHour(now);

  const bundles: StationWeatherBundle[] = await Promise.all(
    BATANES_STATIONS.map((s) => getStationWeather(s.id, true))
  );
  const bundleById = new Map(bundles.map((b) => [b.station.id, b]));
  const rules = await dbService.listMonitoringRules();
  const subscriptions = await dbService.listAllEnabledSubscriptions();
  const trips = await dbService.listAllUpcomingTrips();

  let highestBand: AdvisoryBand = 'NOMINAL';
  let alertsTriggered = 0;
  let tripRemindersTriggered = 0;

  const findings: MonitoringRunRecord['findings'] = [];

  for (const b of bundles) {
    if (compareAdvisorySeverity(b.risk.overallBand, highestBand) > 0) {
      highestBand = b.risk.overallBand;
    }

    const stationRules = rules.filter((r) => r.enabled && r.stationId === b.station.id);
    const triggeredRules: string[] = [];

    for (const rule of stationRules) {
      const reasons: string[] = [];
      if (b.current.windSpeedKt !== null && b.current.windSpeedKt >= rule.windThresholdKt) {
        reasons.push(`Wind ${b.current.windSpeedKt} kt ≥ ${rule.windThresholdKt} kt`);
      }
      if (b.current.windGustsKt !== null && b.current.windGustsKt >= rule.gustThresholdKt) {
        reasons.push(`Gusts ${b.current.windGustsKt} kt ≥ ${rule.gustThresholdKt} kt`);
      }
      if (b.current.precipitationMm !== null && b.current.precipitationMm >= rule.rainThresholdMm) {
        reasons.push(`Rain ${b.current.precipitationMm} mm/h ≥ ${rule.rainThresholdMm} mm/h`);
      }
      if (b.maritime.waveHeightM !== null && b.maritime.waveHeightM >= rule.waveThresholdM) {
        reasons.push(`Wave ${b.maritime.waveHeightM} m ≥ ${rule.waveThresholdM} m`);
      }
      if (reasons.length > 0) {
        triggeredRules.push(`${rule.name}: ${reasons.join(', ')}`);
      }
    }

    // Evaluate user alert subscriptions (deduplicated per subscription + Manila date + hour)
    const stationSubs = subscriptions.filter((sub) => sub.stationId === b.station.id);
    for (const sub of stationSubs) {
      const reasons: string[] = [];
      if (b.current.windSpeedKt !== null && b.current.windSpeedKt >= sub.minWindKt) {
        reasons.push(`Sustained wind ${b.current.windSpeedKt} kt`);
      }
      if (b.current.windGustsKt !== null && b.current.windGustsKt >= sub.minGustKt) {
        reasons.push(`Gusts ${b.current.windGustsKt} kt`);
      }
      if (b.current.precipitationMm !== null && b.current.precipitationMm >= sub.minRainMm) {
        reasons.push(`Rainfall ${b.current.precipitationMm} mm/h`);
      }
      if (b.maritime.waveHeightM !== null && b.maritime.waveHeightM >= sub.minWaveM) {
        reasons.push(`Wave height ${b.maritime.waveHeightM} m`);
      }

      if (reasons.length > 0) {
        const created = await dispatchSafeNotification({
          userId: sub.userId,
          subscriptionId: sub.id,
          stationId: b.station.id,
          category: 'threshold_alert',
          dedupeKey: `sub:${sub.id}:${manilaDateKey}:H${manilaHour}`,
          channel: sub.channel,
          destination: sub.destination,
          severity: b.risk.overallBand,
          title: `${b.station.municipality} Threshold Triggered (${sub.label})`,
          message: `${reasons.join(' · ')}. Observed at ${b.current.observedAtManila}. Advisory only; confirm official carrier/PCG notices.`,
          now,
        });
        if (created) alertsTriggered += 1;
      }
    }

    findings.push({
      stationId: b.station.id,
      stationName: b.station.name,
      windKt: b.current.windSpeedKt,
      gustKt: b.current.windGustsKt,
      rainMm: b.current.precipitationMm,
      waveM: b.maritime.waveHeightM,
      advisoryBand: b.risk.overallBand,
      triggeredRules,
    });
  }

  // Evaluate Saved Trip Reminders (7-day, 3-day, same-day, weather-change — restart-safe deduplication)
  for (const trip of trips) {
    const bundle = bundleById.get(trip.stationId);
    if (!bundle) continue;
    const daysOut = daysUntilManilaDate(trip.travelDate, now);

    const reminderChecks: {
      cond: boolean;
      category: NotificationCategory;
      tag: string;
      label: string;
    }[] = [
      { cond: trip.remind7d && daysOut === 7, category: 'trip_7d', tag: '7d', label: '7-Day Trip Weather Reminder' },
      { cond: trip.remind3d && daysOut === 3, category: 'trip_3d', tag: '3d', label: '3-Day Trip Weather Reminder' },
      {
        cond: trip.remindSameDay && daysOut === 0,
        category: 'trip_same_day',
        tag: '0d',
        label: 'Same-Day Departure Weather Reminder',
      },
    ];

    for (const check of reminderChecks) {
      if (!check.cond) continue;
      const forecastDay = bundle.daily7d.find((d) => d.dateKey === trip.travelDate);
      const summaryLine = forecastDay
        ? `${forecastDay.conditionLabel}, max wind ${forecastDay.windSpeedMaxKt ?? 'N/A'} kt (gust ${forecastDay.windGustsMaxKt ?? 'N/A'} kt), rain ${forecastDay.precipitationSumMm ?? 'N/A'} mm.`
        : `Current band ${bundle.risk.overallBand} at ${bundle.station.name}.`;

      const created = await dispatchSafeNotification({
        userId: trip.userId,
        subscriptionId: null,
        tripId: trip.id,
        stationId: trip.stationId,
        category: check.category,
        dedupeKey: `trip:${trip.id}:${check.tag}:${trip.travelDate}`,
        channel: 'in_app',
        destination: '',
        severity: forecastDay?.advisoryBand ?? bundle.risk.overallBand,
        title: `${check.label}: ${trip.title} (${trip.route})`,
        message: `Travel date ${trip.travelDate} PHT — ${summaryLine} Confirm official flight/ferry schedules directly with your carrier.`,
        now,
      });
      if (created) tripRemindersTriggered += 1;
    }

    if (trip.notifyWeatherChange && daysOut >= 0 && daysOut <= 7 && bundle.revisionDelta?.significantChange) {
      const created = await dispatchSafeNotification({
        userId: trip.userId,
        subscriptionId: null,
        tripId: trip.id,
        stationId: trip.stationId,
        category: 'weather_change',
        dedupeKey: `trip-chg:${trip.id}:${manilaDateKey}:H${manilaHour}`,
        channel: 'in_app',
        destination: '',
        severity: bundle.risk.overallBand,
        title: `Weather Change Detected for ${trip.title}`,
        message: `${bundle.revisionDelta.summary}. Updated ${bundle.fetchedAtManila}.`,
        now,
      });
      if (created) tripRemindersTriggered += 1;
    }
  }

  const ruleHitCount = findings.reduce((sum, f) => sum + f.triggeredRules.length, 0);
  const run = await dbService.saveMonitoringRun({
    triggeredBy,
    executedAtIso: now.toISOString(),
    executedAtManila: formatManilaDateTime(now),
    stationsChecked: bundles.length,
    alertsTriggered: alertsTriggered + ruleHitCount,
    tripRemindersTriggered,
    highestAdvisoryBand: highestBand,
    summary:
      ruleHitCount > 0 || alertsTriggered > 0 || tripRemindersTriggered > 0
        ? `Checked ${bundles.length} stations; highest band ${highestBand}, ${ruleHitCount} system rule hits, ${alertsTriggered} threshold alerts, ${tripRemindersTriggered} trip reminders logged.`
        : `Checked ${bundles.length} Batanes stations; all thresholds nominal (highest band ${highestBand}).`,
    findings,
  });

  return run;
}

export function getMonitoringIntervalMs(): number {
  const parsed = Number.parseInt(process.env.MONITORING_INTERVAL_MS ?? '900000', 10);
  return Number.isFinite(parsed) && parsed >= 60_000 ? parsed : 900_000;
}

export function startAutomatedMonitoringScheduler(): void {
  if (schedulerTimer) return;
  const intervalMs = getMonitoringIntervalMs();
  schedulerActive = true;
  schedulerTimer = setInterval(() => {
    void executeMonitoringSweep('scheduler').catch((err) => {
      console.error('Scheduled monitoring sweep failed:', err);
    });
  }, intervalMs);
}

export function stopAutomatedMonitoringScheduler(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
  schedulerActive = false;
}

export function isMonitoringSchedulerActive(): boolean {
  return schedulerActive;
}
