/**
 * DVSA MOT History Trade API — v2 client
 * Authentication: OAuth2 client-credentials via Microsoft Entra ID
 * Documentation: https://documentation.history.mot.api.gov.uk/
 *
 * Rate limits: 500k requests/day, 15 req/s avg, burst 10.
 * Tokens expire in ~20 minutes — cache them.
 */

import axios from 'axios';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { deriveEngineFromDvsa } from '../utils/engineDerivation.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '..', '.env') });

const {
  DVSA_CLIENT_ID,
  DVSA_CLIENT_SECRET,
  DVSA_API_KEY,
  DVSA_TENANT_ID,
} = process.env;

const SCOPE = 'https://tapi.dvsa.gov.uk/.default';
const API_BASE = 'https://history.mot.api.gov.uk/v1/trade/vehicles';

// Token cache: { token, expiresAt }
let _tokenCache = null;
let _tokenFetchPromise = null;

/**
 * Fetch (or return cached) OAuth2 bearer token.
 * Tokens last ~1199 seconds; we refresh 60s early.
 */
const getAccessToken = async () => {
  const now = Date.now();
  if (_tokenCache && _tokenCache.expiresAt > now) {
    return _tokenCache.token;
  }
  if (_tokenFetchPromise) return _tokenFetchPromise;

  _tokenFetchPromise = (async () => {
    if (!DVSA_CLIENT_ID || !DVSA_CLIENT_SECRET || !DVSA_TENANT_ID || !DVSA_API_KEY) {
      _tokenFetchPromise = null;
      throw new Error(
        'DVSA credentials missing. Set DVSA_CLIENT_ID, DVSA_CLIENT_SECRET, DVSA_TENANT_ID, DVSA_API_KEY in backend/.env'
      );
    }

    const tokenUrl = `https://login.microsoftonline.com/${DVSA_TENANT_ID}/oauth2/v2.0/token`;
    const params = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: DVSA_CLIENT_ID,
      client_secret: DVSA_CLIENT_SECRET,
      scope: SCOPE,
    });

    const response = await axios.post(tokenUrl, params.toString(), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });

    const { access_token, expires_in } = response.data;
    _tokenCache = {
      token: access_token,
      expiresAt: Date.now() + (expires_in - 60) * 1000,
    };
    _tokenFetchPromise = null;
    return access_token;
  })();
  return _tokenFetchPromise;
};

/**
 * Build authenticated headers for every API request.
 */
const authHeaders = async () => {
  const token = await getAccessToken();
  return {
    Authorization: `Bearer ${token}`,
    'X-API-Key': DVSA_API_KEY,
    Accept: 'application/json',
  };
};

/**
 * Free DVLA Vehicle Enquiry Service — returns tax/MOT status, colour, etc.
 * Returns null when unconfigured or on any error (VES is nice-to-have).
 *
 * @param {string} registration
 */
const getDvlaVesData = async (registration) => {
  const apiKey = process.env.DVLA_VES_API_KEY;
  if (!apiKey) return null;
  try {
    const { data } = await axios.post(
      'https://driver-vehicle-licensing.api.gov.uk/vehicle-enquiry/v1/vehicles',
      { registrationNumber: registration.toUpperCase().replace(/\s/g, '') },
      { headers: { 'x-api-key': apiKey, 'Content-Type': 'application/json' }, timeout: 5000 },
    );
    return data;
  } catch {
    return null;
  }
};

/**
 * Get MOT history for a specific vehicle by registration (VRM).
 * Returns parsed history object or null on error.
 *
 * @param {string} registration - UK vehicle registration, e.g. "AB12CDE"
 */
export const getMOTHistoryByVRM = async (registration) => {
  try {
    const headers = await authHeaders();
    const [motResult, vesResult] = await Promise.allSettled([
      axios.get(
        `${API_BASE}/registration/${encodeURIComponent(registration.toUpperCase())}`,
        { headers },
      ),
      getDvlaVesData(registration),
    ]);
    if (motResult.status === 'rejected') {
      const err = motResult.reason;
      if (err?.response?.status === 404) return null;
      throw err;
    }
    const vesData = vesResult.status === 'fulfilled' ? vesResult.value : null;
    return parseMOTHistory(motResult.value.data, vesData);
  } catch (error) {
    if (error.response?.status === 404) return null;  // Vehicle not found
    // Re-throw all other errors (auth failure, network, rate limit, DVSA 500)
    // so the caller can return an appropriate error response
    throw error;
  }
};

/**
 * Get download URLs for bulk (weekly) and delta (daily) MOT data files.
 * Returns { bulk: string[], delta: string[] } or null on error.
 *
 * Bulk file: full snapshot, generated each Sunday.
 * Delta files: data for each day since the last bulk.
 * New files available from 08:00 UK time.
 */
export const getBulkDownloadURLs = async () => {
  try {
    const headers = await authHeaders();
    const response = await axios.get(`${API_BASE}/bulk-download`, { headers });
    return response.data;  // { bulk: [...], delta: [...] }
  } catch (error) {
    console.error('DVSA bulk download URL fetch failed:', error.message);
    return null;
  }
};

const toNumberOrNull = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const normaliseDate = (value, { dateOnly = false } = {}) => {
  if (!value) return null;
  const raw = String(value).trim();
  if (!raw) return null;

  // Old examples used "YYYY.MM.DD HH:mm:ss"; the new API uses ISO-ish forms.
  const normalised = raw
    .replace(/^(\d{4})[./](\d{2})[./](\d{2})/, '$1-$2-$3')
    .replace(/^(\d{4}-\d{2}-\d{2})\s+/, '$1T');

  const parsed = new Date(normalised);
  if (Number.isNaN(parsed.getTime())) return raw;
  return dateOnly ? parsed.toISOString().slice(0, 10) : parsed.toISOString();
};

const dateMs = (value) => {
  const d = normaliseDate(value);
  if (!d) return null;
  const ms = new Date(d).getTime();
  return Number.isFinite(ms) ? ms : null;
};

const roundPct = (value) => Math.round(value * 10) / 10;

const getDefects = (test) => {
  if (Array.isArray(test.defects)) return test.defects;
  if (Array.isArray(test.rfrAndComments)) return test.rfrAndComments;
  return [];
};

const defectText = (defect) => String(defect?.text || '').trim();

const isFailureDefect = (defect, testResult) => {
  const type = String(defect?.type || '').toUpperCase();
  if (type === 'DANGEROUS' || type === 'MAJOR' || type === 'FAIL') return true;
  if (type === 'ADVISORY' || type === 'MINOR' || type === 'PRS' || type === 'USER ENTERED') return false;
  return /^FAIL/.test(testResult);
};

const isAdvisoryDefect = (defect) => {
  const type = String(defect?.type || '').toUpperCase();
  return type === 'ADVISORY' || type === 'MINOR' || type === 'USER ENTERED';
};

const testKey = (test) =>
  String(test.motTestNumber || `${test.completedDate || ''}:${test.odometerValue || ''}`);

const buildRetestMap = (testsAsc) => {
  const retests = new Map();

  testsAsc.forEach((test, idx) => {
    const result = String(test.testResult || '').toUpperCase();
    if (!/^FAIL/.test(result)) return;

    const failMs = dateMs(test.completedDate);
    if (failMs == null) return;

    for (let i = idx + 1; i < testsAsc.length; i++) {
      const candidate = testsAsc[i];
      const candidateResult = String(candidate.testResult || '').toUpperCase();
      if (!/^PASS/.test(candidateResult)) continue;

      const passMs = dateMs(candidate.completedDate);
      if (passMs == null || passMs < failMs) continue;

      const days = Math.round((passMs - failMs) / 86_400_000);
      if (days <= 14) {
        retests.set(testKey(test), days);
      }
      break;
    }
  });

  return retests;
};

const calculateFirstTimePassRate = (testsAsc, retestMap) => {
  let firstAttempts = 0;
  let firstPasses = 0;
  const retestPassKeys = new Set();

  testsAsc.forEach((test, idx) => {
    const result = String(test.testResult || '').toUpperCase();
    if (!/^FAIL/.test(result)) return;

    const failMs = dateMs(test.completedDate);
    if (failMs == null || !retestMap.has(testKey(test))) return;

    for (let i = idx + 1; i < testsAsc.length; i++) {
      const candidate = testsAsc[i];
      const candidateResult = String(candidate.testResult || '').toUpperCase();
      if (!/^PASS/.test(candidateResult)) continue;
      const passMs = dateMs(candidate.completedDate);
      if (passMs == null || passMs < failMs) continue;
      const days = Math.round((passMs - failMs) / 86_400_000);
      if (days === retestMap.get(testKey(test))) {
        retestPassKeys.add(testKey(candidate));
      }
      break;
    }
  });

  for (const test of testsAsc) {
    const key = testKey(test);
    if (retestPassKeys.has(key)) continue;

    const result = String(test.testResult || '').toUpperCase();
    if (/^PASS/.test(result)) {
      firstAttempts += 1;
      firstPasses += 1;
    } else if (/^FAIL/.test(result)) {
      firstAttempts += 1;
    }
  }

  return firstAttempts > 0 ? roundPct((firstPasses / firstAttempts) * 100) : null;
};

const buildVesDetails = (vesData) => {
  if (!vesData) return null;
  return {
    taxDueDate: vesData.taxDueDate ?? null,
    motExpiryDate: vesData.motExpiryDate ?? null,
    co2Emissions: toNumberOrNull(vesData.co2Emissions),
    engineCapacity: toNumberOrNull(vesData.engineCapacity),
    euroStatus: vesData.euroStatus ?? null,
    dateOfLastV5CIssued: vesData.dateOfLastV5CIssued ?? null,
    monthOfFirstRegistration: vesData.monthOfFirstRegistration ?? null,
    markedForExport: typeof vesData.markedForExport === 'boolean' ? vesData.markedForExport : null,
  };
};

/** Parse a single-vehicle MOT history API response into a summary object.
 * DVSA v1 API returns a single object; older/batch responses may return an array.
 * Optional vesData merges DVLA Vehicle Enquiry Service fields (taxStatus, motStatus, colour).
 */
export const parseMOTHistory = (motData, vesData = null) => {
  if (!motData) return null;
  // Normalise: API returns a single object or an array with one element
  const vehicle = Array.isArray(motData) ? motData[0] : motData;
  if (!vehicle) return null;
  const tests = Array.isArray(vehicle.motTests) ? vehicle.motTests : [];
  const totalTests = tests.length;
  if (totalTests === 0) return null;

  const testsDesc = [...tests].sort((a, b) => (dateMs(b.completedDate) ?? 0) - (dateMs(a.completedDate) ?? 0));
  const testsAsc = [...testsDesc].reverse();
  const retestMap = buildRetestMap(testsAsc);

  const passedTests = tests.filter((t) => /^PASS/.test(String(t.testResult || '').toUpperCase())).length;
  const passRate = (passedTests / totalTests) * 100;
  const firstTimePassRate = calculateFirstTimePassRate(testsAsc, retestMap);

  const failures = tests.flatMap((t) => {
    const result = String(t.testResult || '').toUpperCase();
    return getDefects(t)
      .filter((d) => isFailureDefect(d, result))
      .map(defectText)
      .filter(Boolean);
  });

  const centres = new Set(
    tests
      .map((t) => ((t.location ?? t.testedByMotcentre) || '').toString().trim().toLowerCase())
      .filter((s) => s.length > 0),
  );
  const vesDetails = buildVesDetails(vesData);
  const engineSize = toNumberOrNull(vehicle.engineSize ?? vehicle.engineCapacity ?? vesDetails?.engineCapacity);
  const engine = deriveEngineFromDvsa(vehicle.make, engineSize, vehicle.fuelType ?? vesData?.fuelType ?? null);
  const primaryColour = vehicle.primaryColour ?? vehicle.colour ?? vesData?.colour ?? null;
  const lastMotTestDate = normaliseDate(vehicle.lastMotTestDate ?? testsDesc[0]?.completedDate ?? null);

  return {
    registration: vehicle.registration,
    make: vehicle.make,
    model: vehicle.model,
    firstUsedDate: normaliseDate(vehicle.firstUsedDate ?? vehicle.registrationDate ?? null, { dateOnly: true }),
    fuelType: vehicle.fuelType ?? vesData?.fuelType ?? null,
    colour: vesData?.colour ?? primaryColour,
    primaryColour,
    engineSize,
    engine,
    lastMotTestDate,
    taxStatus: vesData?.taxStatus ?? null,
    motStatus: vesData?.motStatus ?? null,
    distinctMotCentres: centres.size,
    passRate: roundPct(passRate),
    firstTimePassRate: firstTimePassRate ?? undefined,
    totalTests,
    failureTypes: categorizeMOTFailures(failures),
    commonIssues: extractTopIssues(failures, 5),
    mileageHistory: testsDesc.map((t) => {
      const result = String(t.testResult || '').toUpperCase();
      const defects = getDefects(t);
      return {
        date: normaliseDate(t.completedDate),
        mileage: toNumberOrNull(t.odometerValue),
        result: result || String(t.testResult || ''),
        failureReasons: defects
          .filter((d) => isFailureDefect(d, result))
          .map(defectText)
          .filter(Boolean),
        advisories: defects
          .filter(isAdvisoryDefect)
          .map(defectText)
          .filter(Boolean),
        retestPassedAfterDays: /^FAIL/.test(result) ? (retestMap.get(testKey(t)) ?? null) : null,
      };
    }),
    vesDetails,
  };
};

const categorizeMOTFailures = (failures) => {
  const counts = { structural: 0, engine: 0, electronics: 0, consumables: 0 };
  failures.forEach((text) => {
    const t = text.toLowerCase();
    if (t.match(/brake|suspension|corrosion|body|steering/)) counts.structural++;
    else if (t.match(/engine|exhaust|fuel|oil|coolant|emission/)) counts.engine++;
    else if (t.match(/light|lamp|ecu|warning|abs|sensor|horn/)) counts.electronics++;
    else if (t.match(/tyre|wiper|bulb|windscreen|mirror/)) counts.consumables++;
  });
  return counts;
};

const extractTopIssues = (failures, limit) => {
  const counts = {};
  failures.forEach((text) => {
    const simplified = simplifyFailure(text);
    counts[simplified] = (counts[simplified] || 0) + 1;
  });
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([issue, count]) => ({ issue, count, pct: Math.round((count / failures.length) * 100) }));
};

const simplifyFailure = (text) => {
  const t = text.toLowerCase().replace(/\d+/g, '').replace(/nearside|offside|front|rear|left|right/g, '').trim();
  if (t.includes('brake')) return 'Brake issues';
  if (t.includes('suspension')) return 'Suspension issues';
  if (t.includes('tyre')) return 'Tyre issues';
  if (t.includes('light') || t.includes('lamp')) return 'Lighting issues';
  if (t.includes('emission')) return 'Emissions failure';
  if (t.includes('corrosion')) return 'Corrosion/rust';
  return t.substring(0, 50);
};
