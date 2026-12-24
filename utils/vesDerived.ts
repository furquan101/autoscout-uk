import type { MOTHistory, VesDetails } from '../services/regPlateService';

export const daysUntil = (isoDate: string | null): number | null => {
  if (!isoDate) return null;
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  d.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - today.getTime()) / 86_400_000);
};

export const formatCountdown = (days: number | null): string => {
  if (days == null) return '—';
  if (days === 0) return 'today';
  if (days > 0) {
    if (days === 1) return 'in 1 day';
    if (days < 30) return `in ${days} days`;
    const months = Math.round(days / 30);
    if (months === 1) return 'in 1 month';
    if (months < 12) return `in ${months} months`;
    const years = Math.round(days / 365);
    return years === 1 ? 'in 1 year' : `in ${years} years`;
  }
  const abs = -days;
  if (abs === 1) return 'expired yesterday';
  if (abs < 30) return `expired ${abs} days ago`;
  const months = Math.round(abs / 30);
  if (months === 1) return 'expired 1 month ago';
  if (months < 12) return `expired ${months} months ago`;
  const years = Math.round(abs / 365);
  return years === 1 ? 'expired 1 year ago' : `expired ${years} years ago`;
};

export type RiskFlag = {
  severity: 'red' | 'amber';
  label: string;
  detail: string;
};

export const riskFlags = (mot: MOTHistory): RiskFlag[] => {
  const flags: RiskFlag[] = [];
  const ves: VesDetails | null = mot.vesDetails;

  if (ves?.markedForExport) {
    flags.push({
      severity: 'red',
      label: 'Marked for export',
      detail: 'DVLA has flagged this vehicle for export. It cannot be legally driven on UK roads after the export date.',
    });
  }

  if ((mot.taxStatus || '').toUpperCase() === 'SORN') {
    flags.push({
      severity: 'red',
      label: 'SORN declared',
      detail: 'Vehicle is declared off-road. It must not be driven, parked on a public road, or tested without being taxed first.',
    });
  }

  if (ves?.taxDueDate) {
    const d = daysUntil(ves.taxDueDate);
    if (d != null && d < 0) {
      flags.push({
        severity: 'red',
        label: 'Tax expired',
        detail: `Vehicle tax expired ${formatCountdown(d).replace('expired ', '')}. Driving or parking on a public road is illegal until taxed.`,
      });
    } else if (d != null && d <= 14) {
      flags.push({
        severity: 'amber',
        label: 'Tax lapsing soon',
        detail: `Vehicle tax is due ${formatCountdown(d)}.`,
      });
    }
  }

  if (ves?.motExpiryDate) {
    const d = daysUntil(ves.motExpiryDate);
    if (d != null && d < 0) {
      flags.push({
        severity: 'red',
        label: 'MOT expired',
        detail: `MOT expired ${formatCountdown(d).replace('expired ', '')}. Vehicle cannot legally be driven until a new test is passed, other than to a pre-booked test.`,
      });
    } else if (d != null && d <= 14) {
      flags.push({
        severity: 'amber',
        label: 'MOT due soon',
        detail: `MOT expires ${formatCountdown(d)}.`,
      });
    }
  }

  if (ves?.dateOfLastV5CIssued && mot.firstUsedDate) {
    const v5cDays = daysUntil(ves.dateOfLastV5CIssued);
    const firstUsedYear = new Date(mot.firstUsedDate).getFullYear();
    const carAge = new Date().getFullYear() - (Number.isFinite(firstUsedYear) ? firstUsedYear : 0);
    if (v5cDays != null && v5cDays < 0 && v5cDays >= -90 && carAge >= 3) {
      flags.push({
        severity: 'amber',
        label: 'Recent V5C reissue',
        detail: `A new V5C logbook was issued ${formatCountdown(v5cDays).replace('expired ', '')} — possible change of keeper or lost-document reissue. Verify ownership docs match the seller.`,
      });
    }
  }

  return flags;
};
