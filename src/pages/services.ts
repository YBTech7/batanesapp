import type { ForecastRevisionRecord, StationId } from '../shared/types.ts';
import { buildDeterministicFallbackSummary } from '../shared/digest.ts';

const revisions = new Map<StationId, ForecastRevisionRecord[]>();
export const dbService = {
  async listWeatherRevisions(id: StationId, count: number) {
    return (revisions.get(id) ?? []).slice(0, count);
  },
  async getLatestWeatherRevision(id: StationId) {
    return revisions.get(id)?.[0] ?? null;
  },
  async saveWeatherRevision(record: Omit<ForecastRevisionRecord, 'id'>) {
    const recent = revisions.get(record.stationId) ?? [];
    revisions.set(record.stationId, [{ ...record, id: crypto.randomUUID() }, ...recent.slice(0, 19)]);
  },
};

type Digest = Parameters<typeof buildDeterministicFallbackSummary>[0];
export async function runSkyGuardAIAnalysis(input: Pick<Digest, 'bundle' | 'capabilityId' | 'question'> & {language?: Digest['language']}) {
  return buildDeterministicFallbackSummary({
    ...input, language: input.language ?? 'en', userId: null,
    fallbackReason: 'GitHub Pages provides weather calculations only. Gemini requires the server deployment.',
  });
}
