const normaliseMake = (make: string | null | undefined): string =>
  String(make || '')
    .toLowerCase()
    .replace(/ë/g, 'e')
    .trim();

const normaliseFuel = (fuelType: string | null | undefined): string =>
  String(fuelType || '').toLowerCase();

const engineCc = (value: number | string | null | undefined): number | null => {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const inRange = (value: number | null, min: number, max: number): boolean =>
  value != null && value >= min && value <= max;

const isPsaMake = (make: string): boolean =>
  ['citroen', 'peugeot', 'vauxhall', 'opel', 'ds'].includes(make);

/**
 * Derive a fault-database engine label from DVSA/VES fields.
 *
 * DVSA gives us engine capacity and fuel, not marketing engine names. Keep this
 * table deliberately small and high-confidence so known-fault matching does
 * not invent variant identity where capacity alone is ambiguous.
 */
export const deriveEngineFromDvsa = (
  make: string | null | undefined,
  engineSize: number | string | null | undefined,
  fuelType: string | null | undefined,
): string | null => {
  const makeLower = normaliseMake(make);
  const fuelLower = normaliseFuel(fuelType);
  const cc = engineCc(engineSize);

  if (!makeLower || cc == null) return null;

  if (fuelLower.includes('petrol')) {
    if (isPsaMake(makeLower) && inRange(cc, 1150, 1249)) return '1.2 PureTech';
    if (makeLower === 'nissan' && inRange(cc, 1150, 1249)) return '1.2 DIG-T';
    if (makeLower === 'nissan' && inRange(cc, 1550, 1650)) return '1.6 DIG-T';
  }

  if (fuelLower.includes('diesel')) {
    if (isPsaMake(makeLower) && inRange(cc, 1540, 1580)) return '1.6 BlueHDi / 1.6 HDi';
    if (isPsaMake(makeLower) && inRange(cc, 1480, 1510)) return '1.5 BlueHDi';
  }

  return null;
};
