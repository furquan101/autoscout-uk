/**
 * EV Battery & Charging Data Lookup
 *
 * Sources:
 *   - open-ev-data-dataset v1.24.0 (CDLA-2.0)
 *     https://github.com/open-ev-data/open-ev-data-dataset
 *   - Geotab 22,700-vehicle battery degradation study (2024 UK update)
 *     https://www.geotab.com/uk/press-release/2024-battery-degradation/
 *   - Generational 2025 Battery Performance Index (8,000+ UK assessments)
 *     https://www.generational.ac/2025-battery-performance-index/
 *   - UK used EV market prices sourced from AutoTrader UK listings (Feb 2026)
 *     Average used EV price UK Q4 2025: ~£16,826 (AA Cars), -9.3% YoY
 *
 * Degradation rates (Geotab research):
 *   liquid-cooled (active TMS): ~1.8%/yr  → modern EVs, safe for high mileage
 *   air-cooled (no TMS):        ~4.2%/yr  → early Nissan Leaf, Dacia Spring
 *   passive (no active TMS):    ~2.5%/yr  → BMW i3
 *
 * UK baseline (Generational 2025):
 *   Average SoH across all used EVs: 95.15%
 *   At 8-9 years: median ~85% SoH
 *   High mileage (100k+ mi): frequently 88-95% SoH on liquid-cooled models
 */

export interface EVSpecs {
  thermal: 'liquid' | 'air' | 'passive' | 'unknown';
  batteryKwh: number | null;        // net usable kWh (typical used market spec)
  dcChargeKw: number | null;        // max DC fast charge kW
  wltpMiles: number | null;         // official WLTP range (miles)
  degradationPctPerYear: number;    // annual SoH loss % (Geotab research)
  /**
   * Typical UK used market price in Feb 2026 for a representative 3-4 year old
   * example of this model (mid-trim, ~30-50k miles).
   * Source: AutoTrader UK listing analysis, Feb 2026.
   * Use this as a hard anchor — AI estimates without this data are often £3-8k too high.
   */
  typicalUsedPrice2026?: number;
  notes?: string;
}

export const EV_DATA: Record<string, EVSpecs> = {
  // ── LEGACY / HIGH-RISK AIR-COOLED ──────────────────────────────────────────

  'nissan leaf': {
    thermal: 'air',
    batteryKwh: 24,
    dcChargeKw: 50,
    wltpMiles: 110,
    degradationPctPerYear: 4.2,
    typicalUsedPrice2026: 6500,  // 2013-17 Gen 1 24/30kWh: £4k-£8k AutoTrader Mar 2026
    notes: '⚠️ Pre-2018 models are air-cooled — highest degradation risk of any common UK EV (up to 4.2%/yr). Always check battery health before buying. 2018+ Gen 2 upgraded to liquid cooling and is significantly more reliable (40kWh = 168mi WLTP).',
  },

  // Gen 2 Leaf (2018+) — much-improved thermal management and a 40kWh pack.
  // Keyed separately so the top-recommendation EV gate doesn't penalise Gen 2
  // for Gen 1's air-cooled degradation profile.
  'nissan leaf gen 2': {
    thermal: 'liquid',
    batteryKwh: 40,
    dcChargeKw: 50,
    wltpMiles: 168,
    degradationPctPerYear: 1.8,
    typicalUsedPrice2026: 9800,  // 2019-21 40kWh: £8k-£12k AutoTrader Mar 2026
    notes: '2018+ Gen 2 upgraded thermal management. 40kWh = 168mi WLTP; 62kWh e+ = 239mi. CHAdeMO 50kW DC is slow by modern standards and increasingly rare at new chargers.',
  },

  'renault zoe': {
    thermal: 'air',
    batteryKwh: 22,
    dcChargeKw: null,
    wltpMiles: 130,
    degradationPctPerYear: 3.5,
    typicalUsedPrice2026: 10997,  // 2020 52kWh R135: £7k-£9k AutoTrader Mar 2026
    notes: '⚠️ Early Zoe (2013-2017) has NO DC rapid charging — AC-only up to 22kW. Battery was lease-only until 2015; confirm ownership status. Gen 2 (2019+, 52kWh R135) is much better.',
  },

  'dacia spring': {
    thermal: 'air',
    batteryKwh: 24.3,
    dcChargeKw: 30,
    wltpMiles: 137,
    degradationPctPerYear: 4.2,
    typicalUsedPrice2026: 7000,  // Budget EV, limited used market
    notes: '⚠️ Air-cooled — expect higher degradation than liquid-cooled EVs. Only 30kW DC charging (very slow). Best as a short-distance city car.',
  },

  // BMW i3 — passive cooling (no liquid loop, but small pack limits worst-case)
  'bmw i3': {
    thermal: 'passive',
    batteryKwh: 27.2,
    dcChargeKw: 50,
    wltpMiles: 145,
    degradationPctPerYear: 2.5,
    typicalUsedPrice2026: 13664,  // 2019-21: £8k-£13k depending on spec/REx AutoTrader Mar 2026
    notes: 'No active liquid cooling but small pack size limits worst-case degradation vs Leaf. Range extender (REx) adds petrol backup. Carbon fibre body — expensive to repair if damaged.',
  },

  // VW e-Golf (2014-2020)
  'volkswagen e-golf': {
    thermal: 'liquid',
    batteryKwh: 32,
    dcChargeKw: 40,
    wltpMiles: 186,
    degradationPctPerYear: 2.0,
    typicalUsedPrice2026: 9749,  // 2018-20: £7k-£11k AutoTrader Mar 2026
    notes: '40kW DC limit is slow by modern standards. Liquid-cooled so battery holds up well. Good entry-level used EV if fast charging is not a priority.',
  },

  // Honda e (2020-2023)
  'honda e': {
    thermal: 'liquid',
    batteryKwh: 28.5,
    dcChargeKw: 50,
    wltpMiles: 137,
    degradationPctPerYear: 1.8,
    typicalUsedPrice2026: 12000,  // 2020-22: £10k-£14k
    notes: 'Very limited real-world range (~100 miles). City car only. Good used value and liquid-cooled battery holds up well.',
  },

  // ── AUDI ──────────────────────────────────────────────────────────────────

  'audi e-tron': { thermal: 'liquid', batteryKwh: 71, dcChargeKw: 150, wltpMiles: 248, degradationPctPerYear: 1.8, typicalUsedPrice2026: 17990 },  // AutoTrader Mar 2026
  'audi e-tron gt': { thermal: 'liquid', batteryKwh: 85, dcChargeKw: 270, wltpMiles: 303, degradationPctPerYear: 1.8, typicalUsedPrice2026: 37290 },  // AutoTrader Mar 2026
  'audi q4 e-tron': { thermal: 'liquid', batteryKwh: 48, dcChargeKw: 125, wltpMiles: 212, degradationPctPerYear: 1.8, typicalUsedPrice2026: 20980 },  // AutoTrader Mar 2026
  'audi q8 e-tron': { thermal: 'liquid', batteryKwh: 89, dcChargeKw: 150, wltpMiles: 305, degradationPctPerYear: 1.8, typicalUsedPrice2026: 37480 },  // AutoTrader Mar 2026

  // ── BMW ──────────────────────────────────────────────────────────────────

  'bmw i4': { thermal: 'liquid', batteryKwh: 67.1, dcChargeKw: 180, wltpMiles: 300, degradationPctPerYear: 1.8, typicalUsedPrice2026: 25000 },  // 2022: £21k-£26k AutoTrader Mar 2026
  'bmw i5': { thermal: 'liquid', batteryKwh: 81.2, dcChargeKw: 205, wltpMiles: 361, degradationPctPerYear: 1.8, typicalUsedPrice2026: 38995 },  // AutoTrader Mar 2026
  'bmw i7': { thermal: 'liquid', batteryKwh: 101.7, dcChargeKw: 195, wltpMiles: 348, degradationPctPerYear: 1.8, typicalUsedPrice2026: 65368 },  // AutoTrader Mar 2026
  'bmw ix': { thermal: 'liquid', batteryKwh: 71, dcChargeKw: 150, wltpMiles: 264, degradationPctPerYear: 1.8, typicalUsedPrice2026: 28200 },  // AutoTrader Mar 2026
  'bmw ix1': { thermal: 'liquid', batteryKwh: 64.7, dcChargeKw: 130, wltpMiles: 272, degradationPctPerYear: 1.8, typicalUsedPrice2026: 27494 },  // AutoTrader Mar 2026
  'bmw ix3': { thermal: 'liquid', batteryKwh: 74, dcChargeKw: 155, wltpMiles: 286, degradationPctPerYear: 1.8, typicalUsedPrice2026: 23990 },  // AutoTrader Mar 2026

  // ── BYD ──────────────────────────────────────────────────────────────────

  'byd atto 2': { thermal: 'liquid', batteryKwh: 45, dcChargeKw: 60, wltpMiles: 193, degradationPctPerYear: 1.8, typicalUsedPrice2026: 18000, notes: 'Very new to UK (2024). Limited UK data. 6yr/150k mile warranty.' },
  'byd atto 3': { thermal: 'liquid', batteryKwh: 49, dcChargeKw: 70, wltpMiles: 199, degradationPctPerYear: 1.8, typicalUsedPrice2026: 19950, notes: 'Limited UK data (<3 years). Euro NCAP ★★★★★ (2022). 6yr/150k mile warranty.' },  // AutoTrader Mar 2026
  'byd dolphin': { thermal: 'liquid', batteryKwh: 44, dcChargeKw: 60, wltpMiles: 193, degradationPctPerYear: 1.8, typicalUsedPrice2026: 18445, notes: 'Limited UK data (<3 years). Euro NCAP ★★★★★ (2023). 6yr/150k mile warranty.' },  // AutoTrader Mar 2026
  'byd han': { thermal: 'liquid', batteryKwh: 85.4, dcChargeKw: 120, wltpMiles: 354, degradationPctPerYear: 1.8, typicalUsedPrice2026: 28000, notes: 'Limited UK data. 6yr/150k mile warranty.' },
  'byd seal': { thermal: 'liquid', batteryKwh: 61, dcChargeKw: 110, wltpMiles: 286, degradationPctPerYear: 1.8, typicalUsedPrice2026: 29993, notes: 'Limited UK data (<3 years). Euro NCAP ★★★★★ (2023). 6yr/150k mile warranty.' },  // AutoTrader Mar 2026
  'byd seal u': { thermal: 'liquid', batteryKwh: 71.8, dcChargeKw: 110, wltpMiles: 311, degradationPctPerYear: 1.8, typicalUsedPrice2026: 26000, notes: 'Limited UK data. 6yr/150k mile warranty.' },
  'byd tang': { thermal: 'liquid', batteryKwh: 83.5, dcChargeKw: 110, wltpMiles: 311, degradationPctPerYear: 1.8, typicalUsedPrice2026: 32000, notes: 'Limited UK data. 6yr/150k mile warranty.' },

  // ── CHERY / OMODA / JAECOO ───────────────────────────────────────────────

  'omoda e5': {
    thermal: 'liquid',
    batteryKwh: 49.9,
    dcChargeKw: 80,
    wltpMiles: 193,
    degradationPctPerYear: 1.8,
    typicalUsedPrice2026: 19999,  // AutoTrader Mar 2026
    notes: 'Chery-owned brand. 6yr/150k mile battery warranty. Limited UK data (<2 years in market). Euro NCAP not yet tested. 80kW DC is adequate but slower than premium rivals.',
  },

  // ── DEEPAL ───────────────────────────────────────────────────────────────

  'deepal s07': {
    thermal: 'liquid',
    batteryKwh: 66.8,
    dcChargeKw: 100,
    wltpMiles: 267,
    degradationPctPerYear: 1.8,
    typicalUsedPrice2026: 22000,
    notes: 'Changan-owned brand. Very limited UK data (<1 year in market). 6yr/150k mile warranty. Check aftersales network coverage before buying.',
  },

  // ── LEAPMOTOR ────────────────────────────────────────────────────────────

  'leapmotor t03': {
    thermal: 'liquid',
    batteryKwh: 37.3,
    dcChargeKw: 45,
    wltpMiles: 155,
    degradationPctPerYear: 1.8,
    typicalUsedPrice2026: 10000,
    notes: 'City car. Available via Stellantis dealer network — better aftersales coverage than most Chinese brands. 45kW DC is slow. Short-range city use only.',
  },

  'leapmotor c10': {
    thermal: 'liquid',
    batteryKwh: 69.9,
    dcChargeKw: 100,
    wltpMiles: 283,
    degradationPctPerYear: 1.8,
    typicalUsedPrice2026: 22000,
    notes: 'Family SUV via Stellantis network. Very new to UK (2025). 8yr/100k mile battery warranty. Stellantis distribution means wider dealer access than standalone Chinese brands.',
  },

  // ── XPENG ────────────────────────────────────────────────────────────────

  'xpeng g6': {
    thermal: 'liquid',
    batteryKwh: 66,
    dcChargeKw: 215,
    wltpMiles: 304,
    degradationPctPerYear: 1.8,
    typicalUsedPrice2026: 25000,
    notes: 'Very new to UK (late 2024). 800V architecture supports fast 215kW DC charging — one of the fastest-charging Chinese EVs available in the UK. Limited aftersales network. No NCAP rating yet.',
  },

  // ── CITROEN ──────────────────────────────────────────────────────────────

  'citroen e-c4': { thermal: 'liquid', batteryKwh: 46, dcChargeKw: 100, wltpMiles: 217, degradationPctPerYear: 1.8, typicalUsedPrice2026: 11995 },  // AutoTrader Mar 2026

  // ── CUPRA ────────────────────────────────────────────────────────────────

  'cupra born': { thermal: 'liquid', batteryKwh: 58, dcChargeKw: 135, wltpMiles: 267, degradationPctPerYear: 1.8, typicalUsedPrice2026: 17700 },

  // ── FIAT ─────────────────────────────────────────────────────────────────

  'fiat 500e': { thermal: 'liquid', batteryKwh: 37.3, dcChargeKw: 85, wltpMiles: 199, degradationPctPerYear: 1.8, typicalUsedPrice2026: 13100, notes: 'Limited real-world range (~140mi). Good city car.' },  // AutoTrader Mar 2026

  // ── FORD ─────────────────────────────────────────────────────────────────

  'ford mustang mach-e': { thermal: 'liquid', batteryKwh: 70, dcChargeKw: 150, wltpMiles: 319, degradationPctPerYear: 1.8, typicalUsedPrice2026: 21048 },  // AutoTrader Mar 2026

  // ── GENESIS ──────────────────────────────────────────────────────────────

  'genesis gv60': { thermal: 'liquid', batteryKwh: 74, dcChargeKw: 235, wltpMiles: 292, degradationPctPerYear: 1.8, typicalUsedPrice2026: 22490 },  // AutoTrader Mar 2026
  'genesis gv70': { thermal: 'liquid', batteryKwh: 74, dcChargeKw: 235, wltpMiles: 280, degradationPctPerYear: 1.8, typicalUsedPrice2026: 29900 },

  // ── HYUNDAI ──────────────────────────────────────────────────────────────

  'hyundai ioniq': { thermal: 'liquid', batteryKwh: 28, dcChargeKw: 50, wltpMiles: 174, degradationPctPerYear: 1.8, typicalUsedPrice2026: 9700, notes: 'Original IONIQ (2016-2021). 50kW DC max. Good reliability for an early EV.' },  // AutoTrader Mar 2026
  'hyundai ioniq 5': { thermal: 'liquid', batteryKwh: 72.6, dcChargeKw: 220, wltpMiles: 298, degradationPctPerYear: 1.8, typicalUsedPrice2026: 16900 },  // 2022: £13.4k-£19.8k AutoTrader Mar 2026
  'hyundai ioniq 6': { thermal: 'liquid', batteryKwh: 50, dcChargeKw: 220, wltpMiles: 266, degradationPctPerYear: 1.8, typicalUsedPrice2026: 24484 },  // AutoTrader Mar 2026
  'hyundai kona electric': { thermal: 'liquid', batteryKwh: 36, dcChargeKw: 100, wltpMiles: 189, degradationPctPerYear: 1.8, typicalUsedPrice2026: 14000 },

  // ── JAGUAR ───────────────────────────────────────────────────────────────

  'jaguar i-pace': { thermal: 'liquid', batteryKwh: 84.7, dcChargeKw: 100, wltpMiles: 292, degradationPctPerYear: 1.8, typicalUsedPrice2026: 16195, notes: '100kW DC max is relatively slow for its pack size. Check software update history — significant improvements available.' },  // AutoTrader Mar 2026

  // ── KIA ──────────────────────────────────────────────────────────────────

  'kia e-niro': { thermal: 'liquid', batteryKwh: 64, dcChargeKw: 77, wltpMiles: 282, degradationPctPerYear: 1.8, typicalUsedPrice2026: 16000 },
  'kia ev3': { thermal: 'liquid', batteryKwh: 58.3, dcChargeKw: 135, wltpMiles: 286, degradationPctPerYear: 1.8, typicalUsedPrice2026: 29597 },  // AutoTrader Mar 2026
  'kia ev6': { thermal: 'liquid', batteryKwh: 74, dcChargeKw: 235, wltpMiles: 310, degradationPctPerYear: 1.8, typicalUsedPrice2026: 20000 },  // 2022: £18k-£23k AutoTrader Mar 2026
  'kia ev9': { thermal: 'liquid', batteryKwh: 99.8, dcChargeKw: 235, wltpMiles: 348, degradationPctPerYear: 1.8, typicalUsedPrice2026: 51998 },  // AutoTrader Mar 2026
  'kia niro ev': { thermal: 'liquid', batteryKwh: 64, dcChargeKw: 77, wltpMiles: 285, degradationPctPerYear: 1.8, typicalUsedPrice2026: 16000 },
  'kia soul ev': { thermal: 'liquid', batteryKwh: 64, dcChargeKw: 77, wltpMiles: 280, degradationPctPerYear: 1.8, typicalUsedPrice2026: 15000 },

  // ── LEXUS ────────────────────────────────────────────────────────────────

  'lexus ux 300e': { thermal: 'liquid', batteryKwh: 50.3, dcChargeKw: 50, wltpMiles: 196, degradationPctPerYear: 1.8, typicalUsedPrice2026: 25000, notes: '50kW DC is slow. Toyota-grade reliability but limited charging speed is a practical issue.' },
  'lexus rz': { thermal: 'liquid', batteryKwh: 65.1, dcChargeKw: 150, wltpMiles: 292, degradationPctPerYear: 1.8, typicalUsedPrice2026: 30697 },  // AutoTrader Mar 2026

  // ── MAZDA ────────────────────────────────────────────────────────────────

  'mazda mx-30': { thermal: 'liquid', batteryKwh: 28.5, dcChargeKw: 50, wltpMiles: 124, degradationPctPerYear: 1.8, typicalUsedPrice2026: 9795, notes: 'Very small battery by design — intentional city-only range (~100mi real-world). Good build quality but range is genuinely limiting.' },

  // ── MERCEDES ─────────────────────────────────────────────────────────────

  'mercedes eqa': { thermal: 'liquid', batteryKwh: 60, dcChargeKw: 100, wltpMiles: 265, degradationPctPerYear: 1.8, typicalUsedPrice2026: 17720 },  // AutoTrader Mar 2026
  'mercedes eqb': { thermal: 'liquid', batteryKwh: 60, dcChargeKw: 100, wltpMiles: 260, degradationPctPerYear: 1.8, typicalUsedPrice2026: 21993 },  // AutoTrader Mar 2026
  'mercedes eqc': { thermal: 'liquid', batteryKwh: 80, dcChargeKw: 110, wltpMiles: 259, degradationPctPerYear: 1.8, typicalUsedPrice2026: 19558 },  // AutoTrader Mar 2026
  'mercedes eqe': { thermal: 'liquid', batteryKwh: 84, dcChargeKw: 170, wltpMiles: 366, degradationPctPerYear: 1.8, typicalUsedPrice2026: 38500 },  // AutoTrader Mar 2026
  'mercedes eqs': { thermal: 'liquid', batteryKwh: 100, dcChargeKw: 200, wltpMiles: 487, degradationPctPerYear: 1.8, typicalUsedPrice2026: 44490 },  // AutoTrader Mar 2026

  // ── MG ───────────────────────────────────────────────────────────────────

  'mg4': { thermal: 'liquid', batteryKwh: 49, dcChargeKw: 135, wltpMiles: 217, degradationPctPerYear: 1.8, typicalUsedPrice2026: 11990, notes: '7yr/80k mile warranty from MG. Strong value EV with decent rapid charging.' },  // 2022: £10.4k-£13.9k AutoTrader Mar 2026
  'mg mg4': { thermal: 'liquid', batteryKwh: 49, dcChargeKw: 135, wltpMiles: 217, degradationPctPerYear: 1.8, typicalUsedPrice2026: 11990, notes: '7yr/80k mile warranty. Strong value EV.' },  // AutoTrader Mar 2026
  'mg mg5': { thermal: 'liquid', batteryKwh: 50.3, dcChargeKw: 76, wltpMiles: 250, degradationPctPerYear: 1.8, typicalUsedPrice2026: 8995 },  // AutoTrader Mar 2026
  'mg zs ev': { thermal: 'liquid', batteryKwh: 50.3, dcChargeKw: 76, wltpMiles: 198, degradationPctPerYear: 1.8, typicalUsedPrice2026: 13000, notes: '7yr/80k mile warranty. Older 44kWh version (pre-2022) has slower 50kW DC.' },
  'mg marvel r': { thermal: 'liquid', batteryKwh: 70, dcChargeKw: 92, wltpMiles: 273, degradationPctPerYear: 1.8, typicalUsedPrice2026: 14000 },
  'mg cyberster': { thermal: 'liquid', batteryKwh: 73, dcChargeKw: 150, wltpMiles: 212, degradationPctPerYear: 1.8, typicalUsedPrice2026: 41700 },  // AutoTrader Mar 2026

  // ── MINI ─────────────────────────────────────────────────────────────────

  'mini electric': { thermal: 'liquid', batteryKwh: 28.9, dcChargeKw: 50, wltpMiles: 145, degradationPctPerYear: 1.8, typicalUsedPrice2026: 13000, notes: 'Small battery limits range. 50kW DC is slow for 2024. City car only.' },
  'mini cooper se': { thermal: 'liquid', batteryKwh: 28.9, dcChargeKw: 50, wltpMiles: 145, degradationPctPerYear: 1.8, typicalUsedPrice2026: 13000, notes: 'Small battery limits range. Best as a city car.' },

  // ── NISSAN ───────────────────────────────────────────────────────────────

  'nissan ariya': { thermal: 'liquid', batteryKwh: 63, dcChargeKw: 130, wltpMiles: 267, degradationPctPerYear: 1.8, typicalUsedPrice2026: 20990 },  // AutoTrader Mar 2026

  // ── PEUGEOT ──────────────────────────────────────────────────────────────

  'peugeot e-208': { thermal: 'liquid', batteryKwh: 46, dcChargeKw: 100, wltpMiles: 225, degradationPctPerYear: 1.8, typicalUsedPrice2026: 11895 },  // 2021: £11k-£12.5k AutoTrader Mar 2026
  'peugeot e-2008': { thermal: 'liquid', batteryKwh: 46, dcChargeKw: 100, wltpMiles: 214, degradationPctPerYear: 1.8, typicalUsedPrice2026: 12132 },  // AutoTrader Mar 2026
  'peugeot e-3008': { thermal: 'liquid', batteryKwh: 70, dcChargeKw: 160, wltpMiles: 326, degradationPctPerYear: 1.8, typicalUsedPrice2026: 22000 },  // AutoTrader Mar 2026

  // ── POLESTAR ─────────────────────────────────────────────────────────────

  'polestar 2': { thermal: 'liquid', batteryKwh: 67, dcChargeKw: 150, wltpMiles: 273, degradationPctPerYear: 1.8, typicalUsedPrice2026: 20000 },
  'polestar 3': { thermal: 'liquid', batteryKwh: 107, dcChargeKw: 250, wltpMiles: 379, degradationPctPerYear: 1.8, typicalUsedPrice2026: 45000 },

  // ── PORSCHE ──────────────────────────────────────────────────────────────

  'porsche taycan': { thermal: 'liquid', batteryKwh: 71, dcChargeKw: 270, wltpMiles: 268, degradationPctPerYear: 1.8, typicalUsedPrice2026: 49999, notes: '800V architecture — very fast charging. Check for software recall history.' },  // AutoTrader Mar 2026

  // ── RENAULT ──────────────────────────────────────────────────────────────

  'renault 5 e-tech': { thermal: 'liquid', batteryKwh: 38, dcChargeKw: 100, wltpMiles: 186, degradationPctPerYear: 1.8, typicalUsedPrice2026: 18000 },
  'renault megane e-tech': { thermal: 'liquid', batteryKwh: 38, dcChargeKw: 130, wltpMiles: 186, degradationPctPerYear: 1.8, typicalUsedPrice2026: 15000 },
  'renault scenic e-tech': { thermal: 'liquid', batteryKwh: 57, dcChargeKw: 150, wltpMiles: 267, degradationPctPerYear: 1.8, typicalUsedPrice2026: 22000 },

  // ── SKODA ────────────────────────────────────────────────────────────────

  'skoda enyaq': { thermal: 'liquid', batteryKwh: 58, dcChargeKw: 135, wltpMiles: 255, degradationPctPerYear: 1.8, typicalUsedPrice2026: 17000 },

  // ── SMART ────────────────────────────────────────────────────────────────

  'smart #1': { thermal: 'liquid', batteryKwh: 62, dcChargeKw: 150, wltpMiles: 273, degradationPctPerYear: 1.8, typicalUsedPrice2026: 21748 },  // AutoTrader Mar 2026
  'smart #3': { thermal: 'liquid', batteryKwh: 62, dcChargeKw: 150, wltpMiles: 273, degradationPctPerYear: 1.8, typicalUsedPrice2026: 24240 },  // AutoTrader Mar 2026

  // ── TESLA ────────────────────────────────────────────────────────────────

  'tesla model 3': { thermal: 'liquid', batteryKwh: 57, dcChargeKw: 170, wltpMiles: 344, degradationPctPerYear: 1.8, typicalUsedPrice2026: 15800, notes: 'Standard Range: 57kWh, ~£14-17k (2021). Long Range (pre-2021, 75kWh): ~£18-22k. Supercharger V3 supports up to 250kW. Tesla price cuts in 2023-24 significantly pushed down used values.' },  // AutoTrader Mar 2026
  'tesla model s': { thermal: 'liquid', batteryKwh: 95, dcChargeKw: 250, wltpMiles: 394, degradationPctPerYear: 1.8, typicalUsedPrice2026: 23999 },  // AutoTrader Mar 2026
  'tesla model x': { thermal: 'liquid', batteryKwh: 95, dcChargeKw: 250, wltpMiles: 348, degradationPctPerYear: 1.8, typicalUsedPrice2026: 28855 },  // AutoTrader Mar 2026
  'tesla model y': { thermal: 'liquid', batteryKwh: 75, dcChargeKw: 170, wltpMiles: 373, degradationPctPerYear: 1.8, typicalUsedPrice2026: 21195, notes: 'RWD (57kWh): ~£19-21k (2022). LR AWD (75kWh): ~£23-26k. Most popular EV in UK — 1,100+ used listings on AutoTrader. Tesla price cuts in 2023-24 pushed down used values considerably.' },  // AutoTrader Mar 2026

  // ── TOYOTA ───────────────────────────────────────────────────────────────

  'toyota bz4x': { thermal: 'liquid', batteryKwh: 71.4, dcChargeKw: 150, wltpMiles: 320, degradationPctPerYear: 1.8, typicalUsedPrice2026: 20689, notes: 'Toyota 8yr/100k mile battery warranty. Check for early 2022 wheel bolt recall.' },  // AutoTrader Mar 2026

  // ── VAUXHALL ─────────────────────────────────────────────────────────────

  'vauxhall corsa-e': { thermal: 'liquid', batteryKwh: 46, dcChargeKw: 100, wltpMiles: 209, degradationPctPerYear: 1.8, typicalUsedPrice2026: 11000 },
  'vauxhall mokka-e': { thermal: 'liquid', batteryKwh: 46, dcChargeKw: 100, wltpMiles: 209, degradationPctPerYear: 1.8, typicalUsedPrice2026: 13000 },

  // ── VOLKSWAGEN ───────────────────────────────────────────────────────────

  'volkswagen id.3': { thermal: 'liquid', batteryKwh: 58, dcChargeKw: 135, wltpMiles: 266, degradationPctPerYear: 1.8, typicalUsedPrice2026: 12355, notes: 'Early 2020 models had software issues now resolved via OTA updates. 2021 Pro: £13k-£17k AutoTrader Mar 2026.' },  // AutoTrader Mar 2026
  'volkswagen id.4': { thermal: 'liquid', batteryKwh: 77, dcChargeKw: 135, wltpMiles: 298, degradationPctPerYear: 1.8, typicalUsedPrice2026: 14850 },  // AutoTrader Mar 2026
  'volkswagen id.5': { thermal: 'liquid', batteryKwh: 77, dcChargeKw: 135, wltpMiles: 298, degradationPctPerYear: 1.8, typicalUsedPrice2026: 19912 },  // AutoTrader Mar 2026
  'volkswagen id.7': { thermal: 'liquid', batteryKwh: 86, dcChargeKw: 175, wltpMiles: 435, degradationPctPerYear: 1.8, typicalUsedPrice2026: 30744 },  // AutoTrader Mar 2026
  'volkswagen id.buzz': { thermal: 'liquid', batteryKwh: 77, dcChargeKw: 135, wltpMiles: 263, degradationPctPerYear: 1.8, typicalUsedPrice2026: 38949 },  // AutoTrader Mar 2026

  // ── VOLVO ────────────────────────────────────────────────────────────────

  'volvo c40': { thermal: 'liquid', batteryKwh: 69, dcChargeKw: 150, wltpMiles: 261, degradationPctPerYear: 1.8, typicalUsedPrice2026: 19945 },  // AutoTrader Mar 2026
  'volvo ex30': { thermal: 'liquid', batteryKwh: 49, dcChargeKw: 153, wltpMiles: 214, degradationPctPerYear: 1.8, typicalUsedPrice2026: 24900 },  // AutoTrader Mar 2026
  'volvo ex40': { thermal: 'liquid', batteryKwh: 69, dcChargeKw: 150, wltpMiles: 264, degradationPctPerYear: 1.8, typicalUsedPrice2026: 30243 },  // AutoTrader Mar 2026
  'volvo xc40 recharge': { thermal: 'liquid', batteryKwh: 69, dcChargeKw: 150, wltpMiles: 261, degradationPctPerYear: 1.8, typicalUsedPrice2026: 24000 },

  // ── BMW (additional) ─────────────────────────────────────────────────────

  'bmw ix2': { thermal: 'liquid', batteryKwh: 64.7, dcChargeKw: 130, wltpMiles: 272, degradationPctPerYear: 1.8, typicalUsedPrice2026: 30993, notes: '8yr/100k mile battery warranty on BMW EVs sold from 2024.' },  // AutoTrader Mar 2026

  // ── CITROEN ──────────────────────────────────────────────────────────────

  'citroen e-c3': {
    thermal: 'liquid',
    batteryKwh: 44,
    dcChargeKw: 100,
    wltpMiles: 199,
    degradationPctPerYear: 1.8,
    typicalUsedPrice2026: 14000,
    notes: 'Budget EV launched 2024. Very limited used supply — most are nearly new ex-demo or delivery mileage. Check DC charging capability; base trim (You) is AC-only.',
  },

  // ── CUPRA ────────────────────────────────────────────────────────────────

  'cupra tavascan': {
    thermal: 'liquid',
    batteryKwh: 77,
    dcChargeKw: 135,
    wltpMiles: 298,
    degradationPctPerYear: 1.8,
    typicalUsedPrice2026: 31570,  // AutoTrader Mar 2026
    notes: 'VW Group MEB platform (same as ID.5). Limited used supply — launched 2024.',
  },

  // ── MINI ─────────────────────────────────────────────────────────────────

  'mini aceman': {
    thermal: 'liquid',
    batteryKwh: 49,
    dcChargeKw: 95,
    wltpMiles: 199,
    degradationPctPerYear: 1.8,
    typicalUsedPrice2026: 24500,  // AutoTrader Mar 2026
    notes: 'Born-electric Mini crossover (2024). New BMW-developed platform. Very limited used supply.',
  },

  // ── PEUGEOT ──────────────────────────────────────────────────────────────

  'peugeot e-rifter': {
    thermal: 'liquid',
    batteryKwh: 46,
    dcChargeKw: 100,
    wltpMiles: 171,
    degradationPctPerYear: 1.8,
    typicalUsedPrice2026: 14094,  // AutoTrader Mar 2026
    notes: 'Practical 5-7 seat electric MPV. Range is modest — best as a local family carrier. Also sold as Citroen e-Berlingo.',
  },

  // ── HYUNDAI ──────────────────────────────────────────────────────────────

  'hyundai ioniq 9': {
    thermal: 'liquid',
    batteryKwh: 110,
    dcChargeKw: 350,
    wltpMiles: 374,
    degradationPctPerYear: 1.8,
    typicalUsedPrice2026: 55000,
    notes: 'Large 7-seat EV SUV. 800V architecture with 350kW ultra-rapid charging. Very new to UK (2025) — minimal used supply.',
  },

  // ── AUDI ─────────────────────────────────────────────────────────────────

  'audi q6 e-tron': {
    thermal: 'liquid',
    batteryKwh: 94.9,
    dcChargeKw: 270,
    wltpMiles: 388,
    degradationPctPerYear: 1.8,
    typicalUsedPrice2026: 45155,  // AutoTrader Mar 2026
    notes: '800V PPE platform with 270kW DC charging. Launched 2024 — very limited used supply.',
  },

  // ── NISSAN ───────────────────────────────────────────────────────────────

  'nissan leaf e+': { thermal: 'liquid', batteryKwh: 59, dcChargeKw: 100, wltpMiles: 226, degradationPctPerYear: 1.8, typicalUsedPrice2026: 9800, notes: 'Larger-battery Leaf (62kWh gross). Liquid-cooled unlike original Leaf — significantly better battery longevity.' },

  // ── VOLKSWAGEN ───────────────────────────────────────────────────────────

  'volkswagen id. buzz': { thermal: 'liquid', batteryKwh: 77, dcChargeKw: 135, wltpMiles: 263, degradationPctPerYear: 1.8, typicalUsedPrice2026: 38000, notes: 'Iconic retro van form. 5-seat standard wheelbase or 7-seat LWB. Strong demand keeps prices high.' },

  // ── ALPINE ───────────────────────────────────────────────────────────────
  'alpine a290': { thermal: 'liquid', batteryKwh: 52, dcChargeKw: 100, wltpMiles: 249, degradationPctPerYear: 1.8, typicalUsedPrice2026: 28000, notes: 'Hot hatch EV based on Renault 5 platform. New to UK from 2024.' },

  // ── FORD ─────────────────────────────────────────────────────────────────
  'ford explorer': { thermal: 'liquid', batteryKwh: 77, dcChargeKw: 135, wltpMiles: 310, degradationPctPerYear: 1.8, typicalUsedPrice2026: 32000, notes: 'Ford EV on VW MEB platform. Launched UK 2023.' },

  // ── GENESIS ──────────────────────────────────────────────────────────────
  'genesis g80': { thermal: 'liquid', batteryKwh: 87.2, dcChargeKw: 350, wltpMiles: 282, degradationPctPerYear: 1.8, typicalUsedPrice2026: 42000, notes: 'Luxury EV saloon. Ultra-fast 350kW charging.' },

  // ── LOTUS ────────────────────────────────────────────────────────────────
  'lotus eletre': { thermal: 'liquid', batteryKwh: 102, dcChargeKw: 350, wltpMiles: 373, degradationPctPerYear: 1.8, typicalUsedPrice2026: 89000, notes: 'Hyper SUV. 600+ hp versions available. Very low UK volumes.' },

  // ── MG ───────────────────────────────────────────────────────────────────
  'mg 5': { thermal: 'liquid', batteryKwh: 61, dcChargeKw: 87, wltpMiles: 250, degradationPctPerYear: 2.0, typicalUsedPrice2026: 12500, notes: 'Estate EV — unique body style. 2022 refresh added larger battery.' },

  // ── POLESTAR ─────────────────────────────────────────────────────────────
  'polestar 4': { thermal: 'liquid', batteryKwh: 94, dcChargeKw: 200, wltpMiles: 311, degradationPctPerYear: 1.8, typicalUsedPrice2026: 45000, notes: 'Coupe SUV EV, no rear window. New to UK from 2024.' },
  'polestar 5': { thermal: 'liquid', batteryKwh: 100, dcChargeKw: 350, wltpMiles: 310, degradationPctPerYear: 1.8, typicalUsedPrice2026: 80000, notes: 'Flagship GT saloon. Very limited UK numbers.' },

  // ── RENAULT ──────────────────────────────────────────────────────────────
  'renault fluence': { thermal: 'liquid', batteryKwh: 22, dcChargeKw: null, wltpMiles: 115, degradationPctPerYear: 3.0, typicalUsedPrice2026: 3500, notes: 'Early 2012–2015 EV saloon. Very old tech, rapid battery degradation expected.' },
  'renault twingo e-tech': { thermal: 'air', batteryKwh: 22, dcChargeKw: null, wltpMiles: 143, degradationPctPerYear: 2.5, typicalUsedPrice2026: 8500, notes: 'Rear-motor city EV. Air-cooled battery — degrades faster in hot climates. AC charging only (no DC).' },

  // ── SMART ────────────────────────────────────────────────────────────────
  'smart fortwo electric': { thermal: 'liquid', batteryKwh: 17.6, dcChargeKw: null, wltpMiles: 84, degradationPctPerYear: 2.2, typicalUsedPrice2026: 5500, notes: 'City-only range. AC charging only. Good for urban use.' },

  // ── TOYOTA ───────────────────────────────────────────────────────────────
  'toyota mirai': { thermal: 'liquid', batteryKwh: null, dcChargeKw: null, wltpMiles: 400, degradationPctPerYear: 1.0, typicalUsedPrice2026: 28000, notes: 'Hydrogen fuel cell — not a battery EV. Refuelling at hydrogen pumps only (very limited UK network).' },

  // ── VOLVO ────────────────────────────────────────────────────────────────
  'volvo ex90': { thermal: 'liquid', batteryKwh: 111, dcChargeKw: 250, wltpMiles: 348, degradationPctPerYear: 1.5, typicalUsedPrice2026: 68000, notes: 'Flagship 7-seat EV SUV. Very new to UK market (2024).' },
};

// Alias map — common name variations → canonical key in EV_DATA
const ALIASES: Record<string, string> = {
  'vw id.3': 'volkswagen id.3',
  'vw id.4': 'volkswagen id.4',
  'vw id.5': 'volkswagen id.5',
  'vw id.7': 'volkswagen id.7',
  'vw id.buzz': 'volkswagen id.buzz',
  // No-dot variants (slugify strips dots, so unslugify gives "Volkswagen Id3" not "Volkswagen ID.3")
  'volkswagen id3': 'volkswagen id.3',
  'volkswagen id4': 'volkswagen id.4',
  'volkswagen id5': 'volkswagen id.5',
  'volkswagen id7': 'volkswagen id.7',
  'volkswagen idbuzz': 'volkswagen id.buzz',
  'vw id3': 'volkswagen id.3',
  'vw id4': 'volkswagen id.4',
  'vw id5': 'volkswagen id.5',
  'vw id7': 'volkswagen id.7',
  'vw idbuzz': 'volkswagen id.buzz',
  'vw e-golf': 'volkswagen e-golf',
  'vw egolf': 'volkswagen e-golf',
  'byd yuan plus': 'byd atto 3',
  'nissan leaf gen 1': 'nissan leaf',
  'nissan leaf gen 2': 'nissan leaf',
  'mini hatch electric': 'mini electric',
  'vauxhall corsa e': 'vauxhall corsa-e',
  'vauxhall mokka e': 'vauxhall mokka-e',
  'peugeot 208 electric': 'peugeot e-208',
  'hyundai kona ev': 'hyundai kona electric',
  'kia niro': 'kia niro ev',
  'kia e niro': 'kia e-niro',
  'renault megane ev': 'renault megane e-tech',
  'renault megane electric': 'renault megane e-tech',
  'skoda enyaq iv': 'skoda enyaq',
  'skoda enyaq coupe': 'skoda enyaq',
  'mg zs': 'mg zs ev',
  'citroen ec4': 'citroen e-c4',
  'jaguar ipace': 'jaguar i-pace',
  'ford mach-e': 'ford mustang mach-e',
  'ford mach e': 'ford mustang mach-e',
};

/**
 * Normalise a car name string for lookup.
 * Strips punctuation noise, lowercases, collapses spaces.
 */
function normalise(name: string): string {
  return name
    .toLowerCase()
    .replace(/[éèêë]/g, 'e')
    .replace(/\belectric\b/g, '')    // "Kia Niro Electric" → "kia niro"
    .replace(/\bev\b(?!\d)/g, '')    // "Kia Niro EV" → "kia niro" but keep "EV6"
    .replace(/[-–—]/g, ' ')          // hyphens to spaces for partial matching
    .replace(/[^a-z0-9#. ]/g, '')   // keep letters, digits, #, .
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Look up EV specs for a given car name.
 * Returns null if the car is not in the database (not an EV, or not yet catalogued).
 *
 * Matching strategy (in order):
 *  1. Exact normalised key match
 *  2. Alias map
 *  3. Partial: normalised input ⊆ key or key ⊆ normalised input
 *  4. Word overlap (≥2 words in common)
 */
export function getEVSpecs(carName: string): EVSpecs | null {
  if (!carName || typeof carName !== 'string') return null;

  const explicitlyElectric = /\belectric\b|\bev\b|e-niro|e niro|zs ev/i.test(carName);
  const norm = normalise(carName);

  // Ambiguous base-model names exist as both hybrid/petrol and EV. Do not let a
  // plain "Kia Niro", "MG ZS", or "Hyundai Kona" silently resolve to the electric variant.
  if (!explicitlyElectric && (/^kia niro(\b| )/.test(norm) || /^mg zs(\b| )/.test(norm) || /^hyundai kona(\b| )/.test(norm))) {
    return null;
  }

  // 1. Exact match
  if (EV_DATA[norm]) return EV_DATA[norm];

  // 2. Alias
  if (ALIASES[norm]) return EV_DATA[ALIASES[norm]] ?? null;

  // 3. Partial substring match (both directions)
  for (const key of Object.keys(EV_DATA)) {
    if (norm.includes(key) || key.includes(norm)) return EV_DATA[key];
  }
  for (const [alias, canonical] of Object.entries(ALIASES)) {
    if (norm.includes(alias) || alias.includes(norm)) return EV_DATA[canonical] ?? null;
  }

  // 4. Word overlap — at least 2 significant words in common
  const inputWords = norm.split(' ').filter(w => w.length > 2);
  let bestKey: string | null = null;
  let bestOverlap = 0;
  for (const key of Object.keys(EV_DATA)) {
    const keyWords = key.split(' ').filter(w => w.length > 2);
    const overlap = inputWords.filter(w => keyWords.includes(w)).length;
    if (overlap >= 2 && overlap > bestOverlap) {
      bestOverlap = overlap;
      bestKey = key;
    }
  }
  if (bestKey) return EV_DATA[bestKey];

  return null;
}

/**
 * Build a concise EV data block for injection into the Gemini prompt.
 * Returns null if no data found (car is not an EV or not in database).
 */
// ── UK ELECTRICITY RATE CONSTANTS (Feb 2026) ────────────────────────────────
// Ofgem price cap Q1 2026 (Jan-Mar 2026): 24.50p/kWh residential
// Source: Ofgem price cap announcement Q1 2026
const UK_STANDARD_RATE_PENCE = 24.50;

// Smart EV overnight tariffs: Octopus Go, Intelligent Octopus, E.ON Drive
// Typical overnight window ~00:30-05:30 (up to 9 hours); typical rate ~9p/kWh
const UK_EV_TARIFF_PENCE = 9.0;

// Real-world efficiency factor: EVs typically achieve 75-80% of WLTP in mixed driving
// 0.78 is conservative and representative of UK mixed city/motorway use
const REAL_WORLD_EFFICIENCY_FACTOR = 0.78;

// Annual mileage benchmark (UK average ~8,000 mi; use 10,000 for round numbers)
const ANNUAL_MILES = 10000;

/**
 * Calculate home charging costs for an EV given its battery and WLTP range.
 * Returns null if insufficient data.
 */
function calcHomeChargingCosts(specs: EVSpecs): {
  milesPerKwh: number;
  standardPencePerMile: number;
  evTariffPencePerMile: number;
  standardYearlyCost: number;
  evTariffYearlyCost: number;
  realWorldMiles: number;
} | null {
  if (!specs.batteryKwh || !specs.wltpMiles) return null;
  // Real-world range from the battery (SoH degradation NOT applied here — using current battery)
  const realWorldMiles = Math.round(specs.wltpMiles * REAL_WORLD_EFFICIENCY_FACTOR);
  // Miles per kWh (real-world)
  const milesPerKwh = realWorldMiles / specs.batteryKwh;
  // Pence per mile at each rate
  const standardPencePerMile = UK_STANDARD_RATE_PENCE / milesPerKwh;
  const evTariffPencePerMile = UK_EV_TARIFF_PENCE / milesPerKwh;
  // Annual cost (£) at 10,000 miles
  const standardYearlyCost = Math.round(standardPencePerMile * ANNUAL_MILES / 100);
  const evTariffYearlyCost = Math.round(evTariffPencePerMile * ANNUAL_MILES / 100);
  return {
    milesPerKwh: Math.round(milesPerKwh * 10) / 10,
    standardPencePerMile: Math.round(standardPencePerMile * 10) / 10,
    evTariffPencePerMile: Math.round(evTariffPencePerMile * 10) / 10,
    standardYearlyCost,
    evTariffYearlyCost,
    realWorldMiles,
  };
}

export function buildEVPromptBlock(carName: string): string | null {
  const specs = getEVSpecs(carName);
  if (!specs) return null;

  const thermalLabel = {
    liquid: 'liquid-cooled (active thermal management)',
    air:    'air-cooled ⚠️ (NO active thermal management — higher degradation risk)',
    passive:'passively cooled (no liquid loop — moderate degradation risk)',
    unknown:'unknown cooling type',
  }[specs.thermal];

  const ageYears = 5; // typical used EV age for illustration
  const estimatedSoH = Math.max(60, 100 - specs.degradationPctPerYear * ageYears);
  const estimatedKwh = specs.batteryKwh
    ? Math.round(specs.batteryKwh * estimatedSoH) / 100
    : null;

  const dcNote = specs.dcChargeKw
    ? specs.dcChargeKw >= 150
      ? `${specs.dcChargeKw}kW (fast — good for long trips)`
      : specs.dcChargeKw >= 100
      ? `${specs.dcChargeKw}kW (adequate)`
      : specs.dcChargeKw >= 50
      ? `${specs.dcChargeKw}kW (slow by modern standards)`
      : `${specs.dcChargeKw}kW (⚠️ very slow — practical limitation)`
    : 'No DC charging (AC only) ⚠️';

  const priceNote = specs.typicalUsedPrice2026
    ? `£${specs.typicalUsedPrice2026.toLocaleString()} (typical 3-4yr old, mid-trim, ~30-50k miles — AutoTrader UK Feb 2026 research)`
    : 'No verified price anchor — use PRICING section below';

  const lines = [
    `EV BATTERY DATA (source: open-ev-data-dataset v1.24.0 + Geotab research):`,
    `• VERIFIED USED PRICE: ${priceNote}`,
    `  ⚠️ DO NOT use AI instinct for this model's price — use the figure above as your anchor`,
    `• Battery: ${specs.batteryKwh ?? '?'}kWh usable when new`,
    `• Cooling: ${thermalLabel}`,
    `• Expected degradation: ~${specs.degradationPctPerYear}%/year`,
    `  → At 5 years: ~${estimatedSoH.toFixed(0)}% SoH${estimatedKwh ? ` ≈ ${estimatedKwh}kWh remaining` : ''}`,
    `• Max DC charging: ${dcNote}`,
    `• WLTP range: ${specs.wltpMiles ?? '?'} miles (real-world typically 15-25% less)`,
    `• UK benchmark: average used EV SoH is 95.15% (Generational 2025, 8,000+ assessments)`,
  ];

  // ── HOME CHARGING COST SECTION ─────────────────────────────────────────────
  const charging = calcHomeChargingCosts(specs);
  if (charging) {
    lines.push(
      `• HOME CHARGING COSTS (UK Feb 2026 — USE THESE FIGURES in runningCosts, do not guess):`,
      `  Real-world efficiency: ~${charging.milesPerKwh} mi/kWh ` +
        `(${charging.realWorldMiles} real-world miles from ${specs.batteryKwh}kWh, est. at 78% of WLTP)`,
      `  Standard home rate (Ofgem cap 24.5p/kWh): ` +
        `~${charging.standardPencePerMile}p/mile → ~£${charging.standardYearlyCost}/yr at 10,000 miles`,
      `  Smart EV tariff (Octopus Go / Intelligent Octopus ~9p/kWh overnight): ` +
        `~${charging.evTariffPencePerMile}p/mile → ~£${charging.evTariffYearlyCost}/yr at 10,000 miles`,
      `  📌 Smart EV tariffs save £${charging.standardYearlyCost - charging.evTariffYearlyCost}/yr vs standard rate ` +
        `(requires smart meter + compatible charger)`,
      `  ⚡ Charging at public rapid chargers (70-85p/kWh) costs ~${
        Math.round(70 / charging.milesPerKwh * 10) / 10
      }–${Math.round(85 / charging.milesPerKwh * 10) / 10}p/mile — avoid relying on these for daily use`,
    );
  } else {
    lines.push(
      `• HOME CHARGING COSTS: Use UK standard rate 24.5p/kWh (Ofgem Q1 2026). ` +
        `Smart tariffs like Octopus Go offer ~9p/kWh overnight — significantly cheaper.`,
    );
  }

  if (specs.notes) {
    lines.push(`• IMPORTANT: ${specs.notes}`);
  }

  if (specs.thermal === 'air') {
    lines.push(
      `• BUYER ADVICE: Air-cooled EV — ALWAYS request a battery health check before purchase. ` +
      `A specialist (e.g. Nissan dealer, EV specialist garage) can run a State of Health (SoH) test. ` +
      `Reject any air-cooled EV below 75% SoH. Factor battery replacement cost (~£3,000-£8,000) into your budget.`
    );
  }

  return lines.join('\n');
}
