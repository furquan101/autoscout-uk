export interface VesDetails {
  taxDueDate: string | null;
  motExpiryDate: string | null;
  co2Emissions: number | null;
  engineCapacity: number | null;
  euroStatus: string | null;
  dateOfLastV5CIssued: string | null;
  monthOfFirstRegistration: string | null;
  markedForExport: boolean | null;
}

export interface MOTHistoryEntry {
  date: string | null;
  mileage: number | null;
  result: string;
  failureReasons?: string[];
  advisories?: string[];
  /** Days to the free retest pass when this FAILED entry was resolved within the retest window. Null when no retest / unresolved. */
  retestPassedAfterDays?: number | null;
}

export interface MOTHistory {
  registration: string;
  make: string;
  model: string;
  firstUsedDate: string | null;
  fuelType: string | null;
  colour: string | null;
  primaryColour?: string | null;
  engineSize?: number | null;
  engineCapacity?: number | null;
  co2Emissions?: number | null;
  engine?: string | null;
  lastMotTestDate?: string | null;
  taxStatus: string | null;
  motStatus: string | null;
  distinctMotCentres: number;
  /** Raw pass rate: passes / (passes + fails) — every retest is counted separately. */
  passRate: number;
  /** First-time pass rate: collapses each FAIL→PASS retest pair into one event (result = fail). Closer to DVSA's published figure. */
  firstTimePassRate?: number;
  totalTests: number;
  failureTypes: {
    structural: number;
    engine: number;
    electronics: number;
    consumables: number;
  };
  commonIssues: Array<{ issue: string; count: number; pct: number }>;
  mileageHistory: MOTHistoryEntry[];
  vesDetails: VesDetails | null;
  identityWarnings?: string[];
}

export interface RegPlateResult {
  carSlug: string | null;
  /**
   * More specific name extracted from the DVSA model string (e.g. "BMW 330e"
   * when the carSlug resolved to "bmw-3-series"). Null when the variant
   * matches the canonical name (no extra granularity to surface).
   * Used to show a "showing series report — your car is a 330e" banner.
   */
  variantName: string | null;
  motData: MOTHistory;
}

import { envTrim } from '../utils/env';
import { deriveEngineFromDvsa } from '../utils/engineDerivation';

const BACKEND_URL =
  envTrim((import.meta as any).env?.VITE_BACKEND_URL) ||
  envTrim(typeof process !== 'undefined' ? process.env?.VITE_BACKEND_URL : '') ||
  'http://localhost:3001/api';

const SUPABASE_ANON_KEY =
  envTrim((import.meta as any).env?.VITE_SUPABASE_ANON_KEY) ||
  envTrim(typeof process !== 'undefined' ? process.env?.VITE_SUPABASE_ANON_KEY : '') ||
  '';

const authHeaders = {
  Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
  apikey: SUPABASE_ANON_KEY,
};

/**
 * Look up a UK registration plate via the backend DVSA proxy.
 * Returns null on 404 (vehicle not found).
 * Throws on network / server error.
 */
export const lookupRegPlate = async (reg: string): Promise<RegPlateResult | null> => {
  const vrm = reg.replace(/\s/g, '').toUpperCase();
  const url = `${BACKEND_URL}/mot-history/${encodeURIComponent(vrm)}`;
  const res = await fetch(url, { headers: authHeaders });
  if (res.status === 404) return null;
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Server error ${res.status}`);
  }
  const data = await res.json();
  const { carSlug, variantName, ...motData } = data;
  const engineSize = motData.engineSize ?? motData.vesDetails?.engineCapacity ?? null;
  const enrichedMotData = {
    ...motData,
    engine: motData.engine ?? deriveEngineFromDvsa(motData.make, engineSize, motData.fuelType),
  };
  return { carSlug, variantName: variantName ?? null, motData: enrichedMotData };
};
