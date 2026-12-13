import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  AIAnalysisRecord,
  AlertSubscription,
  AuditLogRecord,
  AuthUser,
  ForecastRevisionRecord,
  MonitoringRule,
  MonitoringRunRecord,
  NotificationLogRecord,
  SavedTrip,
  StationId,
  UserPreferences,
  UserRole,
} from '../../src/shared/types.ts';
import { formatManilaDateTime } from '../../src/shared/weatherMath.ts';

interface StoredUserRecord extends AuthUser {
  passwordHash: string;
}

interface StoredRecoveryToken {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAtIso: string;
  usedAtIso: string | null;
}

interface LocalDatabaseState {
  users: StoredUserRecord[];
  preferences: UserPreferences[];
  savedTrips: SavedTrip[];
  subscriptions: AlertSubscription[];
  notificationLogs: NotificationLogRecord[];
  monitoringRules: MonitoringRule[];
  monitoringRuns: MonitoringRunRecord[];
  weatherRevisions: ForecastRevisionRecord[];
  aiAnalyses: AIAnalysisRecord[];
  auditLogs: AuditLogRecord[];
  recoveryTokens: StoredRecoveryToken[];
}

const DEFAULT_MONITORING_RULES: MonitoringRule[] = [
  {
    id: 'rule-basco-rpuo',
    stationId: 'basco_airport',
    name: 'Basco Airport (RPUO) Runway Wind & Rain Watch',
    windThresholdKt: 20,
    gustThresholdKt: 25,
    rainThresholdMm: 5,
    waveThresholdM: 2.2,
    enabled: true,
    updatedAtIso: new Date().toISOString(),
  },
  {
    id: 'rule-itbayat-rpuy',
    stationId: 'itbayat_airport',
    name: 'Itbayat Airport (RPUY) Channel Gust Watch',
    windThresholdKt: 22,
    gustThresholdKt: 28,
    rainThresholdMm: 6,
    waveThresholdM: 2.5,
    enabled: true,
    updatedAtIso: new Date().toISOString(),
  },
  {
    id: 'rule-sabtang-crossing',
    stationId: 'sabtang_port',
    name: 'Batan–Sabtang Faluwa Maritime Crossing Watch',
    windThresholdKt: 16,
    gustThresholdKt: 22,
    rainThresholdMm: 5,
    waveThresholdM: 1.8,
    enabled: true,
    updatedAtIso: new Date().toISOString(),
  },
];

const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

export function validateProductionEnvironment(): { ok: boolean; errors: string[] } {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) return { ok: true, errors: [] };

  const errors: string[] = [];
  if (!process.env.SUPABASE_URL?.trim()) errors.push('SUPABASE_URL is required in production.');
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    errors.push('SUPABASE_SERVICE_ROLE_KEY is required in production (local DB fallback is disabled).');
  }
  if (!process.env.SESSION_SECRET?.trim() || process.env.SESSION_SECRET.trim().length < 32) {
    errors.push('SESSION_SECRET (minimum 32 characters) is required in production.');
  }
  if (!process.env.ADMIN_BOOTSTRAP_PASSCODE?.trim() || process.env.ADMIN_BOOTSTRAP_PASSCODE.trim().length < 12) {
    errors.push('ADMIN_BOOTSTRAP_PASSCODE (minimum 12 characters) is required in production.');
  }
  return { ok: errors.length === 0, errors };
}

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  if (process.env.NODE_ENV === 'production' && (!configured || configured.length < 32)) {
    throw new Error('Insecure production configuration: SESSION_SECRET must be at least 32 characters.');
  }
  return configured || EPHEMERAL_SESSION_SECRET;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(keyHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function signSessionToken(user: { id: string; email: string; role: UserRole }): string {
  const payload = {
    sub: user.id,
    email: user.email,
    role: user.role,
    exp: Date.now() + 12 * 60 * 60 * 1000,
    jti: crypto.randomUUID(),
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(
  token: string
): { sub: string; email: string; role: UserRole } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      sub: string;
      email: string;
      role: UserRole;
      exp: number;
    };
    if (!parsed.sub || !parsed.exp || Date.now() > parsed.exp) return null;
    return { sub: parsed.sub, email: parsed.email, role: parsed.role };
  } catch {
    return null;
  }
}

export function getSupabaseConfigStatus(): {
  configured: boolean;
  localFallbackAllowed: boolean;
  missingEnvVars: string[];
  url: string | null;
} {
  const missing: string[] = [];
  const url = process.env.SUPABASE_URL?.trim() || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
  const anonKey = process.env.SUPABASE_ANON_KEY?.trim() || '';
  if (!url) missing.push('SUPABASE_URL');
  if (!anonKey) missing.push('SUPABASE_ANON_KEY');
  if (!serviceKey) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  const localFallbackAllowed = process.env.NODE_ENV !== 'production';
  return {
    configured: Boolean(url && serviceKey),
    localFallbackAllowed,
    missingEnvVars: missing,
    url: url || null,
  };
}

class SkyGuardDatabaseService {
  private supabase: SupabaseClient | null = null;
  private localFilePath: string;
  private state: LocalDatabaseState;
  private revokedTokens = new Set<string>();

  constructor() {
    const status = getSupabaseConfigStatus();
    if (status.configured && status.url && process.env.SUPABASE_SERVICE_ROLE_KEY) {
      this.supabase = createClient(status.url, process.env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    }
    this.localFilePath = path.resolve(process.cwd(), 'data', 'skyguard-store.json');
    this.state = this.loadLocalState();
  }

  private assertPersistenceAvailable(): void {
    if (!this.supabase && process.env.NODE_ENV === 'production') {
      throw new Error(
        'Production persistence unavailable: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be configured (local fallback is disabled in production).'
      );
    }
  }

  public isSupabaseActive(): boolean {
    return this.supabase !== null;
  }

  public revokeToken(token: string): void {
    this.revokedTokens.add(token);
  }

  public isTokenRevoked(token: string): boolean {
    return this.revokedTokens.has(token);
  }

  private loadLocalState(): LocalDatabaseState {
    try {
      if (fs.existsSync(this.localFilePath)) {
        const raw = fs.readFileSync(this.localFilePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<LocalDatabaseState>;
        return {
          users: parsed.users ?? [],
          preferences: parsed.preferences ?? [],
          savedTrips: parsed.savedTrips ?? [],
          subscriptions: parsed.subscriptions ?? [],
          notificationLogs: parsed.notificationLogs ?? [],
          monitoringRules:
            parsed.monitoringRules && parsed.monitoringRules.length > 0
              ? parsed.monitoringRules
              : [...DEFAULT_MONITORING_RULES],
          monitoringRuns: parsed.monitoringRuns ?? [],
          weatherRevisions: parsed.weatherRevisions ?? [],
          aiAnalyses: parsed.aiAnalyses ?? [],
          auditLogs: parsed.auditLogs ?? [],
          recoveryTokens: parsed.recoveryTokens ?? [],
        };
      }
    } catch {
      // Clean fallback to initialized state
    }
    return {
      users: [],
      preferences: [],
      savedTrips: [],
      subscriptions: [],
      notificationLogs: [],
      monitoringRules: [...DEFAULT_MONITORING_RULES],
      monitoringRuns: [],
      weatherRevisions: [],
      aiAnalyses: [],
      auditLogs: [],
      recoveryTokens: [],
    };
  }

  private persistLocalState(): void {
    if (process.env.NODE_ENV === 'production') return;
    const dir = path.dirname(this.localFilePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmp = `${this.localFilePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmp, this.localFilePath);
  }

  // -------------------- AUTH, PROFILES & PASSWORD RECOVERY --------------------

  public async hasAnyAdmin(): Promise<boolean> {
    this.assertPersistenceAvailable();
    if (this.supabase) {
      const { count } = await this.supabase
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'admin');
      return (count ?? 0) > 0;
    }
    return this.state.users.some((u) => u.role === 'admin');
  }

  public async getUserById(userId: string): Promise<AuthUser | null> {
    this.assertPersistenceAvailable();
    if (this.supabase) {
      const { data, error } = await this.supabase
        .from('profiles')
        .select('id, email, full_name, role, created_at')
        .eq('id', userId)
        .maybeSingle();
      if (error || !data) return null;
      return {
        id: data.id,
        email: data.email,
        fullName: data.full_name,
        role: data.role as UserRole,
        createdAtIso: data.created_at,
        authProvider: 'supabase',
      };
    }
    const found = this.state.users.find((u) => u.id === userId);
    return found ? this.stripPassword(found) : null;
  }

  public async getUserByEmail(email: string): Promise<AuthUser | null> {
    this.assertPersistenceAvailable();
    const emailNorm = email.trim().toLowerCase();
    if (this.supabase) {
      const { data } = await this.supabase
        .from('profiles')
        .select('id, email, full_name, role, created_at')
        .eq('email', emailNorm)
        .maybeSingle();
      if (!data) return null;
      return {
        id: data.id,
        email: data.email,
        fullName: data.full_name,
        role: data.role as UserRole,
        createdAtIso: data.created_at,
        authProvider: 'supabase',
      };
    }
    const found = this.state.users.find((u) => u.email === emailNorm);
    return found ? this.stripPassword(found) : null;
  }

  public async registerUser(input: {
    email: string;
    fullName: string;
    password: string;
    role?: UserRole;
  }): Promise<AuthUser> {
    this.assertPersistenceAvailable();
    const emailNorm = input.email.trim().toLowerCase();
    const role: UserRole = input.role ?? 'user';
    const passwordHash = hashPassword(input.password);
    const nowIso = new Date().toISOString();

    if (this.supabase) {
      const { data: existing } = await this.supabase
        .from('profiles')
        .select('id')
        .eq('email', emailNorm)
        .maybeSingle();
      if (existing) {
        throw new Error('An account with this email already exists.');
      }
      const { data, error } = await this.supabase
        .from('profiles')
        .insert({
          email: emailNorm,
          full_name: input.fullName.trim(),
          role,
          password_hash: passwordHash,
        })
        .select('id, email, full_name, role, created_at')
        .single();
      if (error || !data) {
        throw new Error('Unable to create profile in Supabase.');
      }
      return {
        id: data.id,
        email: data.email,
        fullName: data.full_name,
        role: data.role as UserRole,
        createdAtIso: data.created_at,
        authProvider: 'supabase',
      };
    }

    if (this.state.users.some((u) => u.email === emailNorm)) {
      throw new Error('An account with this email already exists.');
    }
    const record: StoredUserRecord = {
      id: crypto.randomUUID(),
      email: emailNorm,
      fullName: input.fullName.trim(),
      role,
      passwordHash,
      createdAtIso: nowIso,
      authProvider: 'local',
    };
    this.state.users.push(record);
    this.persistLocalState();
    return this.stripPassword(record);
  }

  public async updateProfileName(userId: string, fullName: string): Promise<AuthUser | null> {
    this.assertPersistenceAvailable();
    const cleanName = fullName.trim();
    if (this.supabase) {
      const { data } = await this.supabase
        .from('profiles')
        .update({ full_name: cleanName, updated_at: new Date().toISOString() })
        .eq('id', userId)
        .select('id, email, full_name, role, created_at')
        .maybeSingle();
      if (!data) return null;
      return {
        id: data.id,
        email: data.email,
        fullName: data.full_name,
        role: data.role as UserRole,
        createdAtIso: data.created_at,
        authProvider: 'supabase',
      };
    }
    const u = this.state.users.find((x) => x.id === userId);
    if (!u) return null;
    u.fullName = cleanName;
    this.persistLocalState();
    return this.stripPassword(u);
  }

  public async authenticateUser(email: string, password: string): Promise<AuthUser | null> {
    this.assertPersistenceAvailable();
    const emailNorm = email.trim().toLowerCase();

    if (this.supabase) {
      const { data, error } = await this.supabase
        .from('profiles')
        .select('id, email, full_name, role, password_hash, created_at')
        .eq('email', emailNorm)
        .maybeSingle();
      if (error || !data || !data.password_hash) return null;
      if (!verifyPassword(password, data.password_hash)) return null;
      return {
        id: data.id,
        email: data.email,
        fullName: data.full_name,
        role: data.role as UserRole,
        createdAtIso: data.created_at,
        authProvider: 'supabase',
      };
    }

    const found = this.state.users.find((u) => u.email === emailNorm);
    if (!found) return null;
    if (!verifyPassword(password, found.passwordHash)) return null;
    return this.stripPassword(found);
  }

  public async createPasswordRecoveryToken(email: string): Promise<{
    found: boolean;
    rawToken: string | null;
    expiresAtIso: string | null;
  }> {
    this.assertPersistenceAvailable();
    const user = await this.getUserByEmail(email);
    if (!user) return { found: false, rawToken: null, expiresAtIso: null };

    const rawToken = crypto.randomBytes(16).toString('hex');
    const tokenHash = sha256Hex(rawToken);
    const expiresAtIso = new Date(Date.now() + 30 * 60 * 1000).toISOString();

    if (this.supabase) {
      await this.supabase.from('password_recovery_tokens').insert({
        user_id: user.id,
        token_hash: tokenHash,
        expires_at: expiresAtIso,
      });
    } else {
      this.state.recoveryTokens.push({
        id: crypto.randomUUID(),
        userId: user.id,
        tokenHash,
        expiresAtIso,
        usedAtIso: null,
      });
      this.persistLocalState();
    }

    return { found: true, rawToken, expiresAtIso };
  }

  public async resetPasswordWithToken(rawToken: string, newPassword: string): Promise<boolean> {
    this.assertPersistenceAvailable();
    const tokenHash = sha256Hex(rawToken.trim());
    const nowIso = new Date().toISOString();
    const newHash = hashPassword(newPassword);

    if (this.supabase) {
      const { data } = await this.supabase
        .from('password_recovery_tokens')
        .select('id, user_id, expires_at, used_at')
        .eq('token_hash', tokenHash)
        .maybeSingle();
      if (!data || data.used_at || new Date(data.expires_at).getTime() < Date.now()) {
        return false;
      }
      await this.supabase
        .from('profiles')
        .update({ password_hash: newHash, updated_at: nowIso })
        .eq('id', data.user_id);
      await this.supabase
        .from('password_recovery_tokens')
        .update({ used_at: nowIso })
        .eq('id', data.id);
      return true;
    }

    const tokenRec = this.state.recoveryTokens.find((t) => t.tokenHash === tokenHash);
    if (!tokenRec || tokenRec.usedAtIso || new Date(tokenRec.expiresAtIso).getTime() < Date.now()) {
      return false;
    }
    const user = this.state.users.find((u) => u.id === tokenRec.userId);
    if (!user) return false;
    user.passwordHash = newHash;
    tokenRec.usedAtIso = nowIso;
    this.persistLocalState();
    return true;
  }

  public async verifyExternalSupabaseJwt(token: string): Promise<AuthUser | null> {
    if (!this.supabase) return null;
    try {
      const { data, error } = await this.supabase.auth.getUser(token);
      if (error || !data.user || !data.user.email) return null;
      const profile = await this.getUserById(data.user.id);
      if (profile) return profile;
      const { data: created } = await this.supabase
        .from('profiles')
        .upsert({
          id: data.user.id,
          email: data.user.email.toLowerCase(),
          full_name: (data.user.user_metadata?.full_name as string) || data.user.email,
          role: 'user',
        })
        .select('id, email, full_name, role, created_at')
        .single();
      if (!created) return null;
      return {
        id: created.id,
        email: created.email,
        fullName: created.full_name,
        role: created.role as UserRole,
        createdAtIso: created.created_at,
        authProvider: 'supabase',
      };
    } catch {
      return null;
    }
  }

  public async listUsers(): Promise<AuthUser[]> {
    this.assertPersistenceAvailable();
    if (this.supabase) {
      const { data } = await this.supabase
        .from('profiles')
        .select('id, email, full_name, role, created_at')
        .order('created_at', { ascending: false })
        .limit(100);
      return (data ?? []).map((u) => ({
        id: u.id,
        email: u.email,
        fullName: u.full_name,
        role: u.role as UserRole,
        createdAtIso: u.created_at,
        authProvider: 'supabase',
      }));
    }
    return this.state.users.map((u) => this.stripPassword(u));
  }

  private stripPassword(u: StoredUserRecord): AuthUser {
    return {
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      role: u.role,
      createdAtIso: u.createdAtIso,
      authProvider: u.authProvider,
    };
  }

  // -------------------- USER PREFERENCES (ISOLATED) --------------------

  public async getPreferencesForUser(userId: string): Promise<UserPreferences> {
    this.assertPersistenceAvailable();
    const defaults: UserPreferences = {
      userId,
      defaultStationId: 'basco_airport',
      preferredLanguage: 'en',
      windUnit: 'kt',
      quietHoursEnabled: false,
      quietStartHourManila: 22,
      quietEndHourManila: 6,
      browserPushEnabled: false,
      updatedAtIso: new Date().toISOString(),
    };
    if (this.supabase) {
      const { data } = await this.supabase
        .from('user_preferences')
        .select('*')
        .eq('user_id', userId)
        .maybeSingle();
      if (!data) return defaults;
      return {
        userId: data.user_id,
        defaultStationId: data.default_station_id as StationId,
        preferredLanguage: data.preferred_language,
        windUnit: data.wind_unit,
        quietHoursEnabled: Boolean(data.quiet_hours_enabled),
        quietStartHourManila: Number(data.quiet_start_hour_manila),
        quietEndHourManila: Number(data.quiet_end_hour_manila),
        browserPushEnabled: Boolean(data.browser_push_enabled),
        updatedAtIso: data.updated_at,
      };
    }
    return this.state.preferences.find((p) => p.userId === userId) ?? defaults;
  }

  public async savePreferencesForUser(
    userId: string,
    patch: Partial<Omit<UserPreferences, 'userId' | 'updatedAtIso'>>
  ): Promise<UserPreferences> {
    this.assertPersistenceAvailable();
    const existing = await this.getPreferencesForUser(userId);
    const updated: UserPreferences = {
      ...existing,
      ...patch,
      userId,
      updatedAtIso: new Date().toISOString(),
    };
    if (this.supabase) {
      await this.supabase.from('user_preferences').upsert({
        user_id: userId,
        default_station_id: updated.defaultStationId,
        preferred_language: updated.preferredLanguage,
        wind_unit: updated.windUnit,
        quiet_hours_enabled: updated.quietHoursEnabled,
        quiet_start_hour_manila: updated.quietStartHourManila,
        quiet_end_hour_manila: updated.quietEndHourManila,
        browser_push_enabled: updated.browserPushEnabled,
        updated_at: updated.updatedAtIso,
      });
      return updated;
    }
    const idx = this.state.preferences.findIndex((p) => p.userId === userId);
    if (idx >= 0) {
      this.state.preferences[idx] = updated;
    } else {
      this.state.preferences.push(updated);
    }
    this.persistLocalState();
    return updated;
  }

  // -------------------- SAVED TRIPS (USER ISOLATED) --------------------

  public async listTripsForUser(userId: string): Promise<SavedTrip[]> {
    this.assertPersistenceAvailable();
    if (this.supabase) {
      const { data } = await this.supabase
        .from('saved_trips')
        .select('*')
        .eq('user_id', userId)
        .order('travel_date', { ascending: true })
        .limit(50);
      return (data ?? []).map(mapSupabaseTrip);
    }
    return this.state.savedTrips
      .filter((t) => t.userId === userId)
      .sort((a, b) => a.travelDate.localeCompare(b.travelDate));
  }

  public async listAllUpcomingTrips(): Promise<SavedTrip[]> {
    this.assertPersistenceAvailable();
    if (this.supabase) {
      const { data } = await this.supabase.from('saved_trips').select('*').limit(300);
      return (data ?? []).map(mapSupabaseTrip);
    }
    return this.state.savedTrips;
  }

  public async createTripForUser(
    userId: string,
    payload: Omit<SavedTrip, 'id' | 'userId' | 'createdAtIso' | 'updatedAtIso'>
  ): Promise<SavedTrip> {
    this.assertPersistenceAvailable();
    const nowIso = new Date().toISOString();
    if (this.supabase) {
      const { data, error } = await this.supabase
        .from('saved_trips')
        .insert({
          user_id: userId,
          title: payload.title,
          route: payload.route,
          station_id: payload.stationId,
          travel_date: payload.travelDate,
          flight_number_optional: payload.flightNumberOptional,
          remind_7d: payload.remind7d,
          remind_3d: payload.remind3d,
          remind_same_day: payload.remindSameDay,
          notify_weather_change: payload.notifyWeatherChange,
          notes: payload.notes,
        })
        .select('*')
        .single();
      if (error || !data) throw new Error('Failed to create saved trip.');
      return mapSupabaseTrip(data);
    }
    const created: SavedTrip = {
      id: crypto.randomUUID(),
      userId,
      ...payload,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };
    this.state.savedTrips.push(created);
    this.persistLocalState();
    return created;
  }

  public async deleteTripForUser(userId: string, tripId: string): Promise<boolean> {
    this.assertPersistenceAvailable();
    if (this.supabase) {
      const { data } = await this.supabase
        .from('saved_trips')
        .delete()
        .eq('id', tripId)
        .eq('user_id', userId)
        .select('id');
      return (data?.length ?? 0) > 0;
    }
    const before = this.state.savedTrips.length;
    this.state.savedTrips = this.state.savedTrips.filter(
      (t) => !(t.id === tripId && t.userId === userId)
    );
    if (this.state.savedTrips.length !== before) {
      this.persistLocalState();
      return true;
    }
    return false;
  }

  // -------------------- WEATHER REVISION HISTORY --------------------

  public async getLatestWeatherRevision(
    stationId: StationId
  ): Promise<ForecastRevisionRecord | null> {
    if (this.supabase) {
      const { data } = await this.supabase
        .from('weather_revisions')
        .select('*')
        .eq('station_id', stationId)
        .order('recorded_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!data) return null;
      return {
        id: data.id,
        stationId: data.station_id as StationId,
        recordedAtIso: data.recorded_at,
        recordedAtManila: formatManilaDateTime(data.recorded_at),
        temperatureC: data.temperature_c !== null ? Number(data.temperature_c) : null,
        windSpeedKt: data.wind_speed_kt !== null ? Number(data.wind_speed_kt) : null,
        windGustsKt: data.wind_gusts_kt !== null ? Number(data.wind_gusts_kt) : null,
        surfacePressureHpa:
          data.surface_pressure_hpa !== null ? Number(data.surface_pressure_hpa) : null,
        precipitationMm: data.precipitation_mm !== null ? Number(data.precipitation_mm) : null,
        advisoryBand: data.advisory_band,
      };
    }
    const list = this.state.weatherRevisions.filter((r) => r.stationId === stationId);
    return list[0] ?? null;
  }

  public async listWeatherRevisions(
    stationId: StationId,
    limit = 20
  ): Promise<ForecastRevisionRecord[]> {
    if (this.supabase) {
      const { data } = await this.supabase
        .from('weather_revisions')
        .select('*')
        .eq('station_id', stationId)
        .order('recorded_at', { ascending: false })
        .limit(limit);
      return (data ?? []).map((row) => ({
        id: row.id,
        stationId: row.station_id as StationId,
        recordedAtIso: row.recorded_at,
        recordedAtManila: formatManilaDateTime(row.recorded_at),
        temperatureC: row.temperature_c !== null ? Number(row.temperature_c) : null,
        windSpeedKt: row.wind_speed_kt !== null ? Number(row.wind_speed_kt) : null,
        windGustsKt: row.wind_gusts_kt !== null ? Number(row.wind_gusts_kt) : null,
        surfacePressureHpa:
          row.surface_pressure_hpa !== null ? Number(row.surface_pressure_hpa) : null,
        precipitationMm: row.precipitation_mm !== null ? Number(row.precipitation_mm) : null,
        advisoryBand: row.advisory_band,
      }));
    }
    return this.state.weatherRevisions.filter((r) => r.stationId === stationId).slice(0, limit);
  }

  public async saveWeatherRevision(
    rec: Omit<ForecastRevisionRecord, 'id'>
  ): Promise<ForecastRevisionRecord> {
    if (this.supabase) {
      const { data } = await this.supabase
        .from('weather_revisions')
        .insert({
          station_id: rec.stationId,
          recorded_at: rec.recordedAtIso,
          temperature_c: rec.temperatureC,
          wind_speed_kt: rec.windSpeedKt,
          wind_gusts_kt: rec.windGustsKt,
          surface_pressure_hpa: rec.surfacePressureHpa,
          precipitation_mm: rec.precipitationMm,
          advisory_band: rec.advisoryBand,
        })
        .select('id')
        .maybeSingle();
      return { id: data?.id ?? crypto.randomUUID(), ...rec };
    }
    const created: ForecastRevisionRecord = { id: crypto.randomUUID(), ...rec };
    this.state.weatherRevisions.unshift(created);
    this.state.weatherRevisions = this.state.weatherRevisions.slice(0, 300);
    this.persistLocalState();
    return created;
  }

  // -------------------- ALERT SUBSCRIPTIONS (USER ISOLATED) --------------------

  public async listSubscriptionsForUser(userId: string): Promise<AlertSubscription[]> {
    this.assertPersistenceAvailable();
    if (this.supabase) {
      const { data } = await this.supabase
        .from('alert_subscriptions')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(50);
      return (data ?? []).map(mapSupabaseSubscription);
    }
    return this.state.subscriptions
      .filter((s) => s.userId === userId)
      .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
  }

  public async listAllEnabledSubscriptions(): Promise<AlertSubscription[]> {
    this.assertPersistenceAvailable();
    if (this.supabase) {
      const { data } = await this.supabase
        .from('alert_subscriptions')
        .select('*')
        .eq('enabled', true)
        .limit(200);
      return (data ?? []).map(mapSupabaseSubscription);
    }
    return this.state.subscriptions.filter((s) => s.enabled);
  }

  public async createSubscription(
    userId: string,
    payload: Omit<
      AlertSubscription,
      'id' | 'userId' | 'unsubscribeToken' | 'createdAtIso' | 'updatedAtIso'
    >
  ): Promise<AlertSubscription> {
    this.assertPersistenceAvailable();
    const nowIso = new Date().toISOString();
    const unsubscribeToken = crypto.randomBytes(16).toString('hex');
    if (this.supabase) {
      const { data, error } = await this.supabase
        .from('alert_subscriptions')
        .insert({
          user_id: userId,
          station_id: payload.stationId,
          label: payload.label,
          channel: payload.channel,
          destination: payload.destination,
          min_wind_kt: payload.minWindKt,
          min_gust_kt: payload.minGustKt,
          min_rain_mm: payload.minRainMm,
          min_wave_m: payload.minWaveM,
          enabled: payload.enabled,
          unsubscribe_token: unsubscribeToken,
        })
        .select('*')
        .single();
      if (error || !data) throw new Error('Failed to create alert subscription.');
      return mapSupabaseSubscription(data);
    }

    const created: AlertSubscription = {
      id: crypto.randomUUID(),
      userId,
      ...payload,
      unsubscribeToken,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };
    this.state.subscriptions.unshift(created);
    this.persistLocalState();
    return created;
  }

  public async updateSubscriptionForUser(
    userId: string,
    subscriptionId: string,
    patch: Partial<
      Pick<
        AlertSubscription,
        | 'label'
        | 'stationId'
        | 'channel'
        | 'destination'
        | 'minWindKt'
        | 'minGustKt'
        | 'minRainMm'
        | 'minWaveM'
        | 'enabled'
      >
    >
  ): Promise<AlertSubscription | null> {
    this.assertPersistenceAvailable();
    const nowIso = new Date().toISOString();
    if (this.supabase) {
      const updateObj: Record<string, unknown> = { updated_at: nowIso };
      if (patch.label !== undefined) updateObj.label = patch.label;
      if (patch.stationId !== undefined) updateObj.station_id = patch.stationId;
      if (patch.channel !== undefined) updateObj.channel = patch.channel;
      if (patch.destination !== undefined) updateObj.destination = patch.destination;
      if (patch.minWindKt !== undefined) updateObj.min_wind_kt = patch.minWindKt;
      if (patch.minGustKt !== undefined) updateObj.min_gust_kt = patch.minGustKt;
      if (patch.minRainMm !== undefined) updateObj.min_rain_mm = patch.minRainMm;
      if (patch.minWaveM !== undefined) updateObj.min_wave_m = patch.minWaveM;
      if (patch.enabled !== undefined) updateObj.enabled = patch.enabled;

      const { data } = await this.supabase
        .from('alert_subscriptions')
        .update(updateObj)
        .eq('id', subscriptionId)
        .eq('user_id', userId)
        .select('*')
        .maybeSingle();
      return data ? mapSupabaseSubscription(data) : null;
    }

    const idx = this.state.subscriptions.findIndex(
      (s) => s.id === subscriptionId && s.userId === userId
    );
    if (idx === -1) return null;
    const updated: AlertSubscription = {
      ...this.state.subscriptions[idx],
      ...patch,
      updatedAtIso: nowIso,
    };
    this.state.subscriptions[idx] = updated;
    this.persistLocalState();
    return updated;
  }

  public async unsubscribeByToken(token: string): Promise<boolean> {
    this.assertPersistenceAvailable();
    if (!token.trim()) return false;
    if (this.supabase) {
      const { data } = await this.supabase
        .from('alert_subscriptions')
        .update({ enabled: false, updated_at: new Date().toISOString() })
        .eq('unsubscribe_token', token.trim())
        .select('id');
      return (data?.length ?? 0) > 0;
    }
    const found = this.state.subscriptions.find((s) => s.unsubscribeToken === token.trim());
    if (!found) return false;
    found.enabled = false;
    found.updatedAtIso = new Date().toISOString();
    this.persistLocalState();
    return true;
  }

  public async deleteSubscriptionForUser(userId: string, subscriptionId: string): Promise<boolean> {
    this.assertPersistenceAvailable();
    if (this.supabase) {
      const { data } = await this.supabase
        .from('alert_subscriptions')
        .delete()
        .eq('id', subscriptionId)
        .eq('user_id', userId)
        .select('id');
      return (data?.length ?? 0) > 0;
    }
    const before = this.state.subscriptions.length;
    this.state.subscriptions = this.state.subscriptions.filter(
      (s) => !(s.id === subscriptionId && s.userId === userId)
    );
    if (this.state.subscriptions.length !== before) {
      this.persistLocalState();
      return true;
    }
    return false;
  }

  // -------------------- NOTIFICATION LOGS WITH RESTART-SAFE DEDUPLICATION --------------------

  public async hasNotificationWithDedupeKey(userId: string, dedupeKey: string): Promise<boolean> {
    if (this.supabase) {
      const { count } = await this.supabase
        .from('notification_logs')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('dedupe_key', dedupeKey);
      return (count ?? 0) > 0;
    }
    return this.state.notificationLogs.some(
      (n) => n.userId === userId && n.dedupeKey === dedupeKey
    );
  }

  public async listNotificationsForUser(userId: string): Promise<NotificationLogRecord[]> {
    this.assertPersistenceAvailable();
    if (this.supabase) {
      const { data } = await this.supabase
        .from('notification_logs')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(50);
      return (data ?? []).map((n) => ({
        id: n.id,
        userId: n.user_id,
        subscriptionId: n.subscription_id,
        tripId: n.trip_id ?? null,
        stationId: n.station_id as StationId,
        category: n.category ?? 'threshold_alert',
        dedupeKey: n.dedupe_key ?? '',
        channel: n.channel,
        destinationMasked: n.destination_masked,
        severity: n.severity,
        title: n.title,
        message: n.message,
        deliveryStatus: n.delivery_status,
        retryCount: Number(n.retry_count ?? 0),
        failedReason: n.failed_reason ?? null,
        createdAtIso: n.created_at,
        createdAtManila: formatManilaDateTime(n.created_at),
      }));
    }
    return this.state.notificationLogs
      .filter((n) => n.userId === userId)
      .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso))
      .slice(0, 50);
  }

  public async addNotificationLog(
    entry: Omit<NotificationLogRecord, 'id' | 'createdAtIso' | 'createdAtManila'>
  ): Promise<NotificationLogRecord | null> {
    // Persistent duplicate notification prevention across restarts
    if (entry.dedupeKey && (await this.hasNotificationWithDedupeKey(entry.userId, entry.dedupeKey))) {
      return null;
    }

    const nowIso = new Date().toISOString();
    if (this.supabase) {
      const { data, error } = await this.supabase
        .from('notification_logs')
        .insert({
          user_id: entry.userId,
          subscription_id: entry.subscriptionId,
          trip_id: entry.tripId ?? null,
          station_id: entry.stationId,
          category: entry.category,
          dedupe_key: entry.dedupeKey,
          channel: entry.channel,
          destination_masked: entry.destinationMasked,
          severity: entry.severity,
          title: entry.title,
          message: entry.message,
          delivery_status: entry.deliveryStatus,
          retry_count: entry.retryCount,
          failed_reason: entry.failedReason ?? null,
        })
        .select('*')
        .single();
      if (!error && data) {
        return {
          id: data.id,
          ...entry,
          createdAtIso: data.created_at,
          createdAtManila: formatManilaDateTime(data.created_at),
        };
      }
      return null;
    }

    const record: NotificationLogRecord = {
      id: crypto.randomUUID(),
      ...entry,
      createdAtIso: nowIso,
      createdAtManila: formatManilaDateTime(nowIso),
    };
    this.state.notificationLogs.unshift(record);
    this.state.notificationLogs = this.state.notificationLogs.slice(0, 400);
    this.persistLocalState();
    return record;
  }

  // -------------------- MONITORING RULES & RUNS --------------------

  public async listMonitoringRules(): Promise<MonitoringRule[]> {
    if (this.supabase) {
      const { data } = await this.supabase.from('monitoring_rules').select('*').order('id');
      if (data && data.length > 0) {
        return data.map((r) => ({
          id: r.id,
          stationId: r.station_id as StationId,
          name: r.name,
          windThresholdKt: Number(r.wind_threshold_kt),
          gustThresholdKt: Number(r.gust_threshold_kt),
          rainThresholdMm: Number(r.rain_threshold_mm),
          waveThresholdM: Number(r.wave_threshold_m),
          enabled: Boolean(r.enabled),
          updatedAtIso: r.updated_at,
        }));
      }
    }
    return this.state.monitoringRules;
  }

  public async upsertMonitoringRule(rule: MonitoringRule): Promise<MonitoringRule> {
    this.assertPersistenceAvailable();
    const updated: MonitoringRule = { ...rule, updatedAtIso: new Date().toISOString() };
    if (this.supabase) {
      await this.supabase.from('monitoring_rules').upsert({
        id: updated.id,
        station_id: updated.stationId,
        name: updated.name,
        wind_threshold_kt: updated.windThresholdKt,
        gust_threshold_kt: updated.gustThresholdKt,
        rain_threshold_mm: updated.rainThresholdMm,
        wave_threshold_m: updated.waveThresholdM,
        enabled: updated.enabled,
        updated_at: updated.updatedAtIso,
      });
      return updated;
    }

    const idx = this.state.monitoringRules.findIndex((r) => r.id === updated.id);
    if (idx >= 0) {
      this.state.monitoringRules[idx] = updated;
    } else {
      this.state.monitoringRules.push(updated);
    }
    this.persistLocalState();
    return updated;
  }

  public async listMonitoringRuns(limit = 20): Promise<MonitoringRunRecord[]> {
    if (this.supabase) {
      const { data } = await this.supabase
        .from('monitoring_runs')
        .select('*')
        .order('executed_at', { ascending: false })
        .limit(limit);
      return (data ?? []).map((r) => ({
        id: r.id,
        triggeredBy: r.triggered_by,
        executedAtIso: r.executed_at,
        executedAtManila: formatManilaDateTime(r.executed_at),
        stationsChecked: r.stations_checked,
        alertsTriggered: r.alerts_triggered,
        tripRemindersTriggered: Number(r.trip_reminders_triggered ?? 0),
        highestAdvisoryBand: r.highest_advisory_band,
        summary: r.summary,
        findings: r.findings ?? [],
      }));
    }
    return this.state.monitoringRuns.slice(0, limit);
  }

  public async saveMonitoringRun(
    run: Omit<MonitoringRunRecord, 'id'>
  ): Promise<MonitoringRunRecord> {
    if (this.supabase) {
      const { data } = await this.supabase
        .from('monitoring_runs')
        .insert({
          triggered_by: run.triggeredBy,
          executed_at: run.executedAtIso,
          stations_checked: run.stationsChecked,
          alerts_triggered: run.alertsTriggered,
          highest_advisory_band: run.highestAdvisoryBand,
          summary: run.summary,
          findings: run.findings,
        })
        .select('*')
        .single();
      if (data) return { id: data.id, ...run };
    }
    const record: MonitoringRunRecord = {
      id: crypto.randomUUID(),
      ...run,
    };
    this.state.monitoringRuns.unshift(record);
    this.state.monitoringRuns = this.state.monitoringRuns.slice(0, 100);
    this.persistLocalState();
    return record;
  }

  // -------------------- AI ANALYSES HISTORY --------------------

  public async saveAIAnalysis(record: AIAnalysisRecord): Promise<AIAnalysisRecord> {
    if (this.supabase && record.userId) {
      await this.supabase.from('ai_analyses').insert({
        id: record.id,
        user_id: record.userId,
        capability_id: record.capabilityId,
        capability_title: record.capabilityTitle,
        station_id: record.stationId,
        station_name: record.stationName,
        question: record.question ?? null,
        model: record.model,
        summary: record.summary,
        sections: record.sections,
        advisory_band: record.advisoryBand,
        compliance_disclaimer: record.complianceDisclaimer,
        created_at: record.generatedAtIso,
      });
      return record;
    }
    if (record.userId) {
      this.state.aiAnalyses.unshift(record);
      this.state.aiAnalyses = this.state.aiAnalyses.slice(0, 200);
      this.persistLocalState();
    }
    return record;
  }

  public async listAIAnalysesForUser(userId: string): Promise<AIAnalysisRecord[]> {
    this.assertPersistenceAvailable();
    if (this.supabase) {
      const { data } = await this.supabase
        .from('ai_analyses')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(30);
      return (data ?? []).map((a) => ({
        id: a.id,
        userId: a.user_id,
        capabilityId: a.capability_id,
        capabilityCode: a.capability_id,
        capabilityTitle: a.capability_title,
        stationId: a.station_id as StationId,
        stationName: a.station_name,
        language: 'en',
        question: a.question ?? undefined,
        model: a.model,
        fallbackUsed: false,
        timestampValidated: true,
        sources: ['Open-Meteo Forecast API'],
        generatedAtIso: a.created_at,
        generatedAtManila: formatManilaDateTime(a.created_at),
        summary: a.summary,
        sections: a.sections ?? [],
        advisoryBand: a.advisory_band,
        complianceDisclaimer: a.compliance_disclaimer,
      }));
    }
    return this.state.aiAnalyses.filter((a) => a.userId === userId).slice(0, 30);
  }

  // -------------------- AUDIT LOGS --------------------

  public async addAuditLog(entry: {
    actorUserId: string | null;
    actorEmail: string;
    action: string;
    target: string;
    detail: string;
  }): Promise<void> {
    const nowIso = new Date().toISOString();
    if (this.supabase) {
      await this.supabase.from('audit_logs').insert({
        actor_user_id: entry.actorUserId,
        actor_email: entry.actorEmail,
        action: entry.action,
        target: entry.target,
        detail: entry.detail,
      });
      return;
    }
    const record: AuditLogRecord = {
      id: crypto.randomUUID(),
      ...entry,
      createdAtIso: nowIso,
      createdAtManila: formatManilaDateTime(nowIso),
    };
    this.state.auditLogs.unshift(record);
    this.state.auditLogs = this.state.auditLogs.slice(0, 200);
    this.persistLocalState();
  }

  public async listAuditLogs(limit = 50): Promise<AuditLogRecord[]> {
    this.assertPersistenceAvailable();
    if (this.supabase) {
      const { data } = await this.supabase
        .from('audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);
      return (data ?? []).map((a) => ({
        id: a.id,
        actorUserId: a.actor_user_id,
        actorEmail: a.actor_email,
        action: a.action,
        target: a.target,
        detail: a.detail,
        createdAtIso: a.created_at,
        createdAtManila: formatManilaDateTime(a.created_at),
      }));
    }
    return this.state.auditLogs.slice(0, limit);
  }
}

function mapSupabaseSubscription(row: Record<string, unknown>): AlertSubscription {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    stationId: row.station_id as StationId,
    label: String(row.label),
    channel: row.channel as AlertSubscription['channel'],
    destination: String(row.destination ?? ''),
    minWindKt: Number(row.min_wind_kt),
    minGustKt: Number(row.min_gust_kt),
    minRainMm: Number(row.min_rain_mm),
    minWaveM: Number(row.min_wave_m),
    enabled: Boolean(row.enabled),
    unsubscribeToken: row.unsubscribe_token ? String(row.unsubscribe_token) : undefined,
    createdAtIso: String(row.created_at),
    updatedAtIso: String(row.updated_at),
  };
}

function mapSupabaseTrip(row: Record<string, unknown>): SavedTrip {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    title: String(row.title),
    route: String(row.route),
    stationId: row.station_id as StationId,
    travelDate: String(row.travel_date),
    flightNumberOptional: String(row.flight_number_optional ?? ''),
    remind7d: Boolean(row.remind_7d),
    remind3d: Boolean(row.remind_3d),
    remindSameDay: Boolean(row.remind_same_day),
    notifyWeatherChange: Boolean(row.notify_weather_change),
    notes: String(row.notes ?? ''),
    createdAtIso: String(row.created_at),
    updatedAtIso: String(row.updated_at),
  };
}

export const dbService = new SkyGuardDatabaseService();
