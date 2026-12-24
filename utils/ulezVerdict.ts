/**
 * London ULEZ compliance verdict from DVLA VES data.
 *
 * Baseline cutoffs (TfL published):
 *   - Petrol: Euro 4, typically first registered from 2006-01
 *   - Diesel: Euro 6, typically first registered from 2015-09
 *   - Electric / hydrogen fuel cell: always compliant
 *   - Non-compliant vehicles pay £12.50/day inside the ULEZ zone.
 *
 * Euro status is authoritative; we fall back to first-registration date only
 * when DVLA omits the Euro field (happens for older records).
 */

export type UlezVerdict = {
  compliant: boolean | null;
  label: string;
  detail: string;
};

const DAILY_CHARGE = '£12.50/day';

const parseEuroNumber = (euroStatus: string | null): number | null => {
  if (!euroStatus) return null;
  const m = euroStatus.match(/(\d+)/);
  return m ? Number(m[1]) : null;
};

const firstRegYearMonth = (monthOfFirstRegistration: string | null): { year: number; month: number } | null => {
  if (!monthOfFirstRegistration) return null;
  const m = monthOfFirstRegistration.match(/^(\d{4})-(\d{2})/);
  if (!m) return null;
  return { year: Number(m[1]), month: Number(m[2]) };
};

const isOnOrAfter = (reg: { year: number; month: number }, y: number, mo: number): boolean =>
  reg.year > y || (reg.year === y && reg.month >= mo);

const isElectricOrFcev = (fuelType: string | null): boolean => {
  if (!fuelType) return false;
  const f = fuelType.toUpperCase();
  return f.includes('ELECTRICITY') || f.includes('ELECTRIC') || f.includes('HYDROGEN') || f.includes('FUEL CELL');
};

const isDiesel = (fuelType: string | null): boolean => {
  if (!fuelType) return false;
  return /DIESEL/i.test(fuelType);
};

const isPetrolFamily = (fuelType: string | null): boolean => {
  if (!fuelType) return false;
  const f = fuelType.toUpperCase();
  return f.includes('PETROL') || f.includes('HYBRID') || f === 'GAS' || f.includes('BI-FUEL') || f.includes('GAS/PETROL');
};

export const ulezVerdict = (input: {
  fuelType: string | null;
  euroStatus: string | null;
  monthOfFirstRegistration: string | null;
}): UlezVerdict => {
  const { fuelType, euroStatus, monthOfFirstRegistration } = input;

  if (isElectricOrFcev(fuelType)) {
    return {
      compliant: true,
      label: 'ULEZ compliant',
      detail: 'Zero-emission vehicle — no ULEZ charge.',
    };
  }

  const euroNum = parseEuroNumber(euroStatus);
  const reg = firstRegYearMonth(monthOfFirstRegistration);

  if (isDiesel(fuelType)) {
    const euroOk = euroNum != null && euroNum >= 6;
    const dateOk = reg != null && isOnOrAfter(reg, 2015, 9);
    if (euroOk || (euroNum == null && dateOk)) {
      return {
        compliant: true,
        label: 'ULEZ compliant',
        detail: euroOk ? 'Diesel, Euro 6 or newer.' : 'Diesel registered Sep 2015 or later — typically Euro 6.',
      };
    }
    return {
      compliant: false,
      label: `ULEZ ${DAILY_CHARGE}`,
      detail: 'Pre-Euro 6 diesel — subject to ULEZ daily charge.',
    };
  }

  if (isPetrolFamily(fuelType)) {
    const euroOk = euroNum != null && euroNum >= 4;
    const dateOk = reg != null && isOnOrAfter(reg, 2006, 1);
    if (euroOk || (euroNum == null && dateOk)) {
      return {
        compliant: true,
        label: 'ULEZ compliant',
        detail: euroOk ? 'Petrol, Euro 4 or newer.' : 'Petrol registered Jan 2006 or later — typically Euro 4.',
      };
    }
    return {
      compliant: false,
      label: `ULEZ ${DAILY_CHARGE}`,
      detail: 'Pre-Euro 4 petrol — subject to ULEZ daily charge.',
    };
  }

  return {
    compliant: null,
    label: 'ULEZ status unknown',
    detail: 'Not enough DVLA data to determine ULEZ compliance.',
  };
};
