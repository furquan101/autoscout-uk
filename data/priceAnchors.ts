/**
 * UK Used Car Price Anchors — ICE, Hybrid & PHEV Models
 *
 * Purpose: give the AI prompt and the budget filters a typical used price for
 * each model, so reports for similar cars start from consistent figures.
 *
 * These are AutoScout's own rough estimates: new price × the share of value
 * left at that age. They don't come from adverts and aren't valuations. The
 * formula is in scripts/estimatePrices.ts. Run it again after adding a model:
 *
 *   npx tsx scripts/estimatePrices.ts
 *
 * Note: EV prices are handled separately in data/evData.ts
 */

export interface ICEPriceAnchor {
  /** AutoScout's rough estimate for the example in `ref`. See scripts/estimatePrices.ts */
  typicalUsedPrice2026: number;
  /** Short description of the representative example */
  ref: string;
  /** Optional buyer note injected into prompt */
  note?: string;
}

/**
 * Normalized (lowercase) model name → price anchor.
 * Keys should match the most common search term patterns.
 */
const ICE_ANCHORS: Record<string, ICEPriceAnchor> = {

  // ── FORD ──────────────────────────────────────────────────────────────────
  'ford fiesta': {
    typicalUsedPrice2026: 10000,
    ref: '1.0T EcoBoost Titanium 2021',
    note: 'Ford discontinued Fiesta in 2023 — supply is finite, expect prices to hold or rise slightly.',
  },
  'ford focus': {
    typicalUsedPrice2026: 11750,
    ref: '1.0T EcoBoost ST-Line 2021',
  },
  'ford focus st': {
    typicalUsedPrice2026: 16750,
    ref: '2.3T ST 2021',
  },
  'ford puma': {
    typicalUsedPrice2026: 13000,
    ref: '1.0T ST-Line X 2021',
  },
  'ford kuga': {
    typicalUsedPrice2026: 16250,
    ref: 'ST-Line 1.5T 2021',
  },
  'ford mondeo': {
    typicalUsedPrice2026: 17500,
    ref: 'Vignale Hybrid 2021',
  },
  'ford s-max': {
    typicalUsedPrice2026: 16500,
    ref: 'ST-Line 2020',
  },
  'ford galaxy': {
    typicalUsedPrice2026: 15500,
    ref: 'Titanium 2020',
  },
  'ford ranger': {
    typicalUsedPrice2026: 17750,
    ref: 'Wildtrak 2021',
  },
  'ford mustang': {
    typicalUsedPrice2026: 32500,
    ref: '5.0 GT Fastback 2021',
  },

  // ── VOLKSWAGEN ────────────────────────────────────────────────────────────
  'volkswagen polo': {
    typicalUsedPrice2026: 9500,
    ref: 'SE 1.0 TSI 2021',
  },
  'vw polo': {
    typicalUsedPrice2026: 9500,
    ref: 'SE 1.0 TSI 2021',
  },
  'volkswagen polo gti': {
    typicalUsedPrice2026: 13500,
    ref: '2.0 TSI GTI 2021',
  },
  'volkswagen golf': {
    typicalUsedPrice2026: 12750,
    ref: 'Life 1.5 TSI 2021',
  },
  'vw golf': {
    typicalUsedPrice2026: 12750,
    ref: 'Life 1.5 TSI 2021',
  },
  'volkswagen golf gti': {
    typicalUsedPrice2026: 18750,
    ref: '2.0 TSI GTI Mk8 2021',
  },
  'vw golf gti': {
    typicalUsedPrice2026: 18750,
    ref: '2.0 TSI GTI Mk8 2021',
  },
  'volkswagen golf r': {
    typicalUsedPrice2026: 20000,
    ref: '2.0 TSI Golf R 2021',
  },
  'volkswagen golf gtd': {
    typicalUsedPrice2026: 17250,
    ref: '2.0 TDI GTD 2021',
  },
  'volkswagen t-roc': {
    typicalUsedPrice2026: 12500,
    ref: 'SE 1.5 TSI 2021',
  },
  'vw t-roc': {
    typicalUsedPrice2026: 12500,
    ref: 'SE 1.5 TSI 2021',
  },
  'volkswagen tiguan': {
    typicalUsedPrice2026: 15750,
    ref: 'Life 1.5 TSI 2021',
  },
  'vw tiguan': {
    typicalUsedPrice2026: 15750,
    ref: 'Life 1.5 TSI 2021',
  },
  'volkswagen touareg': {
    typicalUsedPrice2026: 32500,
    ref: 'R-Line 3.0 TDI 2021',
  },
  'volkswagen passat': {
    typicalUsedPrice2026: 15250,
    ref: 'SE Business 2021',
  },
  'volkswagen arteon': {
    typicalUsedPrice2026: 20000,
    ref: 'Shooting Brake 2021',
  },
  'volkswagen touran': {
    typicalUsedPrice2026: 15250,
    ref: 'SE 1.5 TSI 2021',
  },
  'vw up': {
    typicalUsedPrice2026: 6500,
    ref: 'Up! Move 1.0 2020',
  },
  'volkswagen up': {
    typicalUsedPrice2026: 6500,
    ref: 'Up! Move 1.0 2020',
  },
  'volkswagen t-cross': {
    typicalUsedPrice2026: 14250,
    ref: 'SE 1.0 TSI 2022',
  },
  'vw t-cross': {
    typicalUsedPrice2026: 14250,
    ref: 'SE 1.0 TSI 2022',
  },
  'volkswagen taigo': {
    typicalUsedPrice2026: 14250,
    ref: 'SE 1.0 TSI 2022',
  },

  // ── VAUXHALL ──────────────────────────────────────────────────────────────
  'vauxhall corsa': {
    typicalUsedPrice2026: 9750,
    ref: 'SE 1.2T 100ps 2021',
  },
  'vauxhall astra': {
    typicalUsedPrice2026: 12000,
    ref: 'SE 1.2T 2021',
  },
  'vauxhall mokka': {
    typicalUsedPrice2026: 14250,
    ref: 'SE 1.2T 2022',
  },
  'vauxhall crossland': {
    typicalUsedPrice2026: 11750,
    ref: 'SE 1.2T 2021',
  },
  'vauxhall grandland': {
    typicalUsedPrice2026: 14500,
    ref: 'SE 1.2T 2021',
  },
  'vauxhall insignia': {
    typicalUsedPrice2026: 11250,
    ref: 'SE Nav 2021',
  },

  // ── BMW ───────────────────────────────────────────────────────────────────
  'bmw 1 series': {
    typicalUsedPrice2026: 14250,
    ref: 'Sport 118i 2021',
  },
  'bmw 2 series': {
    typicalUsedPrice2026: 16500,
    ref: 'Sport Coupe 218i 2021',
  },
  'bmw 3 series': {
    typicalUsedPrice2026: 18250,
    ref: 'Sport 320d 2021',
  },
  'bmw 4 series': {
    typicalUsedPrice2026: 22000,
    ref: 'Sport Coupe 420i 2021',
  },
  'bmw 5 series': {
    typicalUsedPrice2026: 18000,
    ref: 'SE 520d 2020',
  },
  'bmw 7 series': {
    typicalUsedPrice2026: 38000,
    ref: '730d M Sport 2021',
  },
  'bmw x1': {
    typicalUsedPrice2026: 18250,
    ref: 'xDrive20d xLine 2021',
  },
  'bmw x2': {
    typicalUsedPrice2026: 17000,
    ref: 'xDrive20d M Sport 2021',
  },
  'bmw x3': {
    typicalUsedPrice2026: 23500,
    ref: 'xDrive30d M Sport 2021',
  },
  'bmw x4': {
    typicalUsedPrice2026: 27500,
    ref: 'xDrive30d M Sport 2021',
  },
  'bmw x5': {
    typicalUsedPrice2026: 31500,
    ref: 'xDrive40d M Sport 2021',
  },
  'bmw x6': {
    typicalUsedPrice2026: 38500,
    ref: 'xDrive40d M Sport 2021',
  },
  'bmw z4': {
    typicalUsedPrice2026: 21000,
    ref: 'sDrive20i M Sport 2021',
  },
  'bmw m3': {
    typicalUsedPrice2026: 41000,
    ref: 'M3 Competition 2021',
  },
  'bmw m4': {
    typicalUsedPrice2026: 34000,
    ref: 'M4 Competition 2021',
  },

  // ── MERCEDES ──────────────────────────────────────────────────────────────
  'mercedes a-class': {
    typicalUsedPrice2026: 16750,
    ref: 'AMG Line A200d 2021',
  },
  'mercedes b-class': {
    typicalUsedPrice2026: 15750,
    ref: 'SE B200d 2021',
  },
  'mercedes c-class': {
    typicalUsedPrice2026: 19000,
    ref: 'AMG Line C220d 2021',
  },
  'mercedes e-class': {
    typicalUsedPrice2026: 21000,
    ref: 'AMG Line E300de 2020',
  },
  'mercedes s-class': {
    typicalUsedPrice2026: 55000,
    ref: 'S500L AMG Line 2021',
  },
  'mercedes cla': {
    typicalUsedPrice2026: 18250,
    ref: 'AMG Line CLA220d 2021',
  },
  'mercedes gla': {
    typicalUsedPrice2026: 18250,
    ref: 'AMG Line GLA220d 2021',
  },
  'mercedes glb': {
    typicalUsedPrice2026: 20000,
    ref: 'AMG Line GLB220d 2021',
  },
  'mercedes glc': {
    typicalUsedPrice2026: 24000,
    ref: 'AMG Line GLC300d 2021',
  },
  'mercedes gle': {
    typicalUsedPrice2026: 35000,
    ref: 'AMG Line GLE350d 2021',
  },
  'mercedes sl': {
    typicalUsedPrice2026: 85500,
    ref: 'SL55 AMG 2022',
  },

  // ── AUDI ──────────────────────────────────────────────────────────────────
  'audi a1': {
    typicalUsedPrice2026: 11250,
    ref: 'Sport 1.0 TFSI 2021',
  },
  'audi a3': {
    typicalUsedPrice2026: 14750,
    ref: 'S Line 35 TFSI 2021',
  },
  'audi a4': {
    typicalUsedPrice2026: 16500,
    ref: 'S Line 35 TFSI 2020',
  },
  'audi a5': {
    typicalUsedPrice2026: 23000,
    ref: 'S Line 40 TFSI 2021',
  },
  'audi a6': {
    typicalUsedPrice2026: 20500,
    ref: 'S Line 40 TDI 2020',
  },
  'audi a7': {
    typicalUsedPrice2026: 28500,
    ref: 'S Line 40 TDI 2021',
  },
  'audi a8': {
    typicalUsedPrice2026: 39500,
    ref: 'Sport 50 TDI 2021',
  },
  'audi q2': {
    typicalUsedPrice2026: 15250,
    ref: 'S Line 35 TFSI 2021',
  },
  'audi q3': {
    typicalUsedPrice2026: 17500,
    ref: 'S Line 35 TFSI 2021',
  },
  'audi q5': {
    typicalUsedPrice2026: 20500,
    ref: 'S Line 40 TDI 2020',
  },
  'audi q7': {
    typicalUsedPrice2026: 31500,
    ref: 'S Line 50 TDI 2021',
  },
  'audi q8': {
    typicalUsedPrice2026: 35500,
    ref: 'S Line 50 TDI 2021',
  },
  'audi rs3': {
    typicalUsedPrice2026: 27500,
    ref: 'RS 3 Saloon 2022',
  },
  'audi rs4': {
    typicalUsedPrice2026: 40500,
    ref: 'RS 4 Avant 2021',
  },
  'audi rs6': {
    typicalUsedPrice2026: 55000,
    ref: 'RS 6 Avant Performance 2021',
  },
  'audi tt': {
    typicalUsedPrice2026: 17250,
    ref: 'S Line 40 TFSI Coupe 2021',
  },

  // ── TOYOTA ────────────────────────────────────────────────────────────────
  'toyota aygo': {
    typicalUsedPrice2026: 6750,
    ref: 'Aygo X-Play 2020',
  },
  'toyota aygo x': {
    typicalUsedPrice2026: 11000,
    ref: 'Aygo X Pure 2022',
  },
  'toyota yaris': {
    typicalUsedPrice2026: 12000,
    ref: 'Hybrid Design 2021',
    note: 'Toyota Yaris holds value better than average — expect to pay nearer upper end of range.',
  },
  'toyota yaris cross': {
    typicalUsedPrice2026: 14000,
    ref: 'Design Hybrid 2021',
  },
  'toyota corolla': {
    typicalUsedPrice2026: 16000,
    ref: 'Excel Touring Sports Hybrid 2021',
    note: 'Toyota Corolla is one of the best value-retention cars in the UK — prices hold very well.',
  },
  'toyota c-hr': {
    typicalUsedPrice2026: 18500,
    ref: 'Dynamic Hybrid 2021',
  },
  'toyota rav4': {
    typicalUsedPrice2026: 20000,
    ref: 'Excel Hybrid 2021',
    note: 'RAV4 Hybrid has exceptional demand — prices are firm, expect minimal negotiation.',
  },
  'toyota prius': {
    typicalUsedPrice2026: 14750,
    ref: 'Excel Excel 2020',
  },
  'toyota land cruiser': {
    typicalUsedPrice2026: 36000,
    ref: 'Invincible 2021',
    note: 'Land Cruiser commands strong premiums — very high demand, limited supply.',
  },
  'toyota supra': {
    typicalUsedPrice2026: 38500,
    ref: 'Pro 3.0 2021',
  },
  'toyota highlander': {
    typicalUsedPrice2026: 31000,
    ref: 'Excel Hybrid 2021',
  },

  // ── HONDA ─────────────────────────────────────────────────────────────────
  'honda jazz': {
    typicalUsedPrice2026: 11500,
    ref: 'e:HEV Elegance 2021',
  },
  'honda civic': {
    typicalUsedPrice2026: 13000,
    ref: 'Elegance 1.0 VTEC Turbo 2021',
  },
  'honda cr-v': {
    typicalUsedPrice2026: 16250,
    ref: 'SE 1.5 VTEC 2020',
  },
  'honda hr-v': {
    typicalUsedPrice2026: 17750,
    ref: 'e:HEV Elegance 2022',
  },
  'honda zr-v': {
    typicalUsedPrice2026: 29000,
    ref: 'e:HEV Sport 2023',
  },

  // ── KIA ───────────────────────────────────────────────────────────────────
  'kia picanto': {
    typicalUsedPrice2026: 7500,
    ref: 'SE 1.0 2021',
  },
  'kia rio': {
    typicalUsedPrice2026: 9750,
    ref: 'SE 1.0 T-GDi 2021',
  },
  'kia ceed': {
    typicalUsedPrice2026: 12000,
    ref: 'GT Line 1.0 T-GDi 2021',
  },
  'kia xceed': {
    typicalUsedPrice2026: 13500,
    ref: 'GT Line 1.0 T-GDi 2021',
  },
  'kia niro': {
    typicalUsedPrice2026: 14250,
    ref: 'HEV 2 2021',
  },
  'kia sportage': {
    typicalUsedPrice2026: 13750,
    ref: 'GT Line 1.6 T-GDi 2021',
  },
  'kia sorento': {
    typicalUsedPrice2026: 23500,
    ref: 'GT Line 1.6 HEV 2021',
  },
  'kia stonic': {
    typicalUsedPrice2026: 11000,
    ref: 'GT Line 1.0 T-GDi 2021',
  },
  'kia soul': {
    typicalUsedPrice2026: 17750,
    ref: '2 1.6 GDi 2020',
  },

  // ── HYUNDAI ───────────────────────────────────────────────────────────────
  'hyundai i10': {
    typicalUsedPrice2026: 7750,
    ref: 'Premium 1.0 2021',
  },
  'hyundai i20': {
    typicalUsedPrice2026: 10500,
    ref: 'Premium 1.0 T-GDi 2021',
  },
  'hyundai i30': {
    typicalUsedPrice2026: 11500,
    ref: 'Premium 1.0 T-GDi 2021',
  },
  'hyundai bayon': {
    typicalUsedPrice2026: 11250,
    ref: 'SE Connect 1.0 T-GDi 2022',
  },
  'hyundai tucson': {
    typicalUsedPrice2026: 16000,
    ref: 'Premium 1.6 T-GDi 2021',
  },
  'hyundai santa fe': {
    typicalUsedPrice2026: 19750,
    ref: 'Premium 1.6 T-GDi HEV 2021',
  },

  // ── NISSAN ────────────────────────────────────────────────────────────────
  'nissan micra': {
    typicalUsedPrice2026: 7000,
    ref: 'Acenta 1.0 IG-T 2020',
  },
  'nissan juke': {
    typicalUsedPrice2026: 12000,
    ref: 'Tekna 1.0 DIG-T 2021',
  },
  'nissan qashqai': {
    typicalUsedPrice2026: 16250,
    ref: 'Tekna 1.3 DIG-T 2021',
  },
  'nissan x-trail': {
    typicalUsedPrice2026: 22500,
    ref: 'Tekna 1.5 VC-T HEV 2022',
  },

  // ── RENAULT ───────────────────────────────────────────────────────────────
  'renault clio': {
    typicalUsedPrice2026: 9500,
    ref: 'Iconic TCe 130 2021',
  },
  'renault captur': {
    typicalUsedPrice2026: 11500,
    ref: 'Iconic TCe 130 2021',
  },
  'renault megane': {
    typicalUsedPrice2026: 11500,
    ref: 'Iconic TCe 115 2021',
  },
  'renault arkana': {
    typicalUsedPrice2026: 16000,
    ref: 'S Edition E-Tech 2022',
  },
  'renault austral': {
    typicalUsedPrice2026: 24000,
    ref: 'Techno E-Tech 2023',
  },
  'renault scenic': {
    typicalUsedPrice2026: 14500,
    ref: 'Iconic E-Tech 2024',
  },

  // ── SKODA ─────────────────────────────────────────────────────────────────
  'skoda fabia': {
    typicalUsedPrice2026: 9250,
    ref: 'Monte Carlo 1.0 TSI 2022',
  },
  'skoda scala': {
    typicalUsedPrice2026: 11000,
    ref: 'SE 1.0 TSI 2021',
  },
  'skoda octavia': {
    typicalUsedPrice2026: 13000,
    ref: 'SE 1.5 TSI 2021',
  },
  'skoda superb': {
    typicalUsedPrice2026: 14250,
    ref: 'SE Business 2.0 TDI 2021',
  },
  'skoda kamiq': {
    typicalUsedPrice2026: 12000,
    ref: 'SE 1.0 TSI 2021',
  },
  'skoda karoq': {
    typicalUsedPrice2026: 13750,
    ref: 'SE L 1.5 TSI 2021',
  },
  'skoda kodiaq': {
    typicalUsedPrice2026: 17250,
    ref: 'SE L 2.0 TDI 2021',
  },

  // ── SEAT / CUPRA ──────────────────────────────────────────────────────────
  'seat ibiza': {
    typicalUsedPrice2026: 9500,
    ref: 'FR 1.0 TSI 2021',
  },
  'seat leon': {
    typicalUsedPrice2026: 12000,
    ref: 'FR 1.5 TSI 2021',
  },
  'seat arona': {
    typicalUsedPrice2026: 11500,
    ref: 'FR 1.0 TSI 2021',
  },
  'seat ateca': {
    typicalUsedPrice2026: 14500,
    ref: 'FR 1.5 TSI 2021',
  },
  'seat tarraco': {
    typicalUsedPrice2026: 17250,
    ref: 'FR 2.0 TDI 2021',
  },
  'cupra formentor': {
    typicalUsedPrice2026: 16500,
    ref: 'VZi 1.5 TSI 2021',
  },
  'cupra leon': {
    typicalUsedPrice2026: 17500,
    ref: '1.5 TSI 2021',
  },
  'cupra ateca': {
    typicalUsedPrice2026: 22000,
    ref: '2.0 TSI 2021',
  },
  'cupra born': {
    typicalUsedPrice2026: 22000,
    ref: 'Born V2 58kWh 2022',
  },

  // ── PEUGEOT ───────────────────────────────────────────────────────────────
  'peugeot 208': {
    typicalUsedPrice2026: 16000,
    ref: 'Allure 1.2 PureTech 2021',
  },
  'peugeot 2008': {
    typicalUsedPrice2026: 11750,
    ref: 'Allure 1.2 PureTech 2021',
  },
  'peugeot 308': {
    typicalUsedPrice2026: 14250,
    ref: 'GT Line 1.2 PureTech 2021',
  },
  'peugeot 3008': {
    typicalUsedPrice2026: 16000,
    ref: 'GT 1.2 PureTech 2021',
  },
  'peugeot 408': {
    typicalUsedPrice2026: 22500,
    ref: 'GT Hybrid 1.2 PureTech 2023',
  },
  'peugeot 508': {
    typicalUsedPrice2026: 15500,
    ref: 'GT Line 2.0 BlueHDi 2020',
  },
  'peugeot 5008': {
    typicalUsedPrice2026: 17750,
    ref: 'GT 1.5 BlueHDi 2021',
  },
  'peugeot rifter': {
    typicalUsedPrice2026: 12000,
    ref: 'Allure 1.5 BlueHDi 2021',
  },

  // ── CITROEN ───────────────────────────────────────────────────────────────
  'citroen c1': {
    typicalUsedPrice2026: 5750,
    ref: 'Flair 1.0 VTi 2020',
  },
  'citroen c3': {
    typicalUsedPrice2026: 9000,
    ref: 'Flair 1.2 PureTech 2021',
  },
  'citroen c3 aircross': {
    typicalUsedPrice2026: 11500,
    ref: 'Flair Plus 1.2 PureTech 2021',
  },
  'citroen c4': {
    typicalUsedPrice2026: 14250,
    ref: 'Shine Plus 1.2 PureTech 2021',
  },
  'citroen c5 aircross': {
    typicalUsedPrice2026: 14750,
    ref: 'Shine Plus 1.5 BlueHDi 2021',
  },
  'citroen berlingo': {
    typicalUsedPrice2026: 13750,
    ref: 'Flair XTR 1.5 BlueHDi 2021',
  },

  // ── DACIA ─────────────────────────────────────────────────────────────────
  'dacia sandero': {
    typicalUsedPrice2026: 6250,
    ref: 'Comfort TCe 90 2021',
    note: 'Dacía Sandero has excellent value retention — budget price when new but holds well in used market.',
  },
  'dacia sandero stepway': {
    typicalUsedPrice2026: 6500,
    ref: 'Comfort TCe 90 2021',
  },
  'dacia duster': {
    typicalUsedPrice2026: 7500,
    ref: 'Comfort TCe 130 4x2 2021',
  },
  'dacia jogger': {
    typicalUsedPrice2026: 9500,
    ref: 'Comfort TCe 110 2022',
  },

  // ── SUZUKI ────────────────────────────────────────────────────────────────
  'suzuki swift': {
    typicalUsedPrice2026: 9000,
    ref: 'SZ-T 1.2 Hybrid 2021',
  },
  'suzuki ignis': {
    typicalUsedPrice2026: 9000,
    ref: 'SZ5 1.2 Hybrid 2021',
  },
  'suzuki vitara': {
    typicalUsedPrice2026: 12000,
    ref: 'SZ-T BoosterJet 2021',
  },
  'suzuki s-cross': {
    typicalUsedPrice2026: 12000,
    ref: 'SZ5 BoosterJet 2021',
  },
  'suzuki jimny': {
    typicalUsedPrice2026: 12500,
    ref: 'SZ5 AllGrip 2020',
    note: 'Suzuki Jimny commands a significant premium due to extremely high demand and very limited supply — often priced above new car cost.',
  },
  'suzuki across': {
    typicalUsedPrice2026: 26000,
    ref: 'Across PHEV 2021',
  },
  'suzuki swace': {
    typicalUsedPrice2026: 16750,
    ref: 'SZ5 Hybrid 2021',
  },

  // ── MAZDA ─────────────────────────────────────────────────────────────────
  'mazda 2': {
    typicalUsedPrice2026: 9250,
    ref: 'Sport Nav 1.5 2020',
  },
  'mazda 3': {
    typicalUsedPrice2026: 14250,
    ref: 'Sport Nav+ 2.0 SkyActiv 2021',
  },
  'mazda 6': {
    typicalUsedPrice2026: 14500,
    ref: 'Sport Nav 2.0 SkyActiv 2020',
  },
  'mazda cx-3': {
    typicalUsedPrice2026: 11500,
    ref: 'Sport Nav+ 2.0 SkyActiv 2020',
  },
  'mazda cx-30': {
    typicalUsedPrice2026: 15000,
    ref: 'Sport Lux 2.0 SkyActiv 2021',
  },
  'mazda cx-5': {
    typicalUsedPrice2026: 17250,
    ref: 'Sport Lux 2.0 SkyActiv 2021',
  },
  'mazda cx-60': {
    typicalUsedPrice2026: 31000,
    ref: 'Homura 2.5T 2022',
  },
  'mazda mx-5': {
    typicalUsedPrice2026: 14000,
    ref: 'Sport Nav+ 2.0 2020',
  },
  'mazda mx-30': {
    typicalUsedPrice2026: 18250,
    ref: 'Makoto 35.5kWh 2022',
  },

  // ── MINI ──────────────────────────────────────────────────────────────────
  'mini hatch': {
    typicalUsedPrice2026: 13750,
    ref: 'Cooper S Sport 2021',
  },
  'mini clubman': {
    typicalUsedPrice2026: 14750,
    ref: 'Cooper S Sport 2021',
  },
  'mini countryman': {
    typicalUsedPrice2026: 16000,
    ref: 'Cooper S Sport 2021',
  },
  'mini convertible': {
    typicalUsedPrice2026: 15000,
    ref: 'Cooper S Sport 2021',
  },

  // ── FIAT ──────────────────────────────────────────────────────────────────
  'fiat 500': {
    typicalUsedPrice2026: 9250,
    ref: 'Dolcevita 1.0 Mild-Hybrid 2021',
  },
  'fiat 500x': {
    typicalUsedPrice2026: 11500,
    ref: 'Dolcevita 1.0 FireFly 2021',
  },
  'fiat panda': {
    typicalUsedPrice2026: 6000,
    ref: 'Lounge 1.0 Mild-Hybrid 2021',
  },
  'fiat tipo': {
    typicalUsedPrice2026: 9000,
    ref: 'Life Hatchback 1.0 2021',
  },
  'fiat grande panda': {
    typicalUsedPrice2026: 13000,
    ref: 'Launch Edition 1.2 HEV 2024',
  },

  // ── LAND ROVER ────────────────────────────────────────────────────────────
  'land rover defender': {
    typicalUsedPrice2026: 43500,
    ref: 'Defender 110 S D200 2021',
    note: 'Defender holds value extremely well — expect firm prices and limited negotiation.',
  },
  'land rover discovery': {
    typicalUsedPrice2026: 28500,
    ref: 'Discovery SE D250 2021',
  },
  'land rover discovery sport': {
    typicalUsedPrice2026: 19500,
    ref: 'SE D150 2021',
  },
  'range rover evoque': {
    typicalUsedPrice2026: 19500,
    ref: 'SE D165 2021',
  },
  'range rover sport': {
    typicalUsedPrice2026: 32500,
    ref: 'HSE D250 2021',
  },
  'range rover velar': {
    typicalUsedPrice2026: 23500,
    ref: 'S D200 2021',
  },
  'range rover': {
    typicalUsedPrice2026: 45000,
    ref: 'HSE D350 2021',
  },

  // ── JAGUAR ────────────────────────────────────────────────────────────────
  'jaguar e-pace': {
    typicalUsedPrice2026: 17500,
    ref: 'R-Dynamic SE D150 2021',
  },
  'jaguar f-pace': {
    typicalUsedPrice2026: 21500,
    ref: 'R-Dynamic SE D165 2021',
  },
  'jaguar xe': {
    typicalUsedPrice2026: 14750,
    ref: 'R-Dynamic SE D180 2020',
  },
  'jaguar xf': {
    typicalUsedPrice2026: 17000,
    ref: 'R-Dynamic SE D200 2020',
  },
  'jaguar f-type': {
    typicalUsedPrice2026: 35000,
    ref: 'R-Dynamic SE 2021',
  },

  // ── VOLVO ─────────────────────────────────────────────────────────────────
  'volvo xc40': {
    typicalUsedPrice2026: 18250,
    ref: 'Momentum Pro B4 2021',
  },
  'volvo xc60': {
    typicalUsedPrice2026: 23000,
    ref: 'Momentum Pro B4 2021',
  },
  'volvo xc90': {
    typicalUsedPrice2026: 29500,
    ref: 'Momentum Pro B5 2021',
  },
  'volvo s60': {
    typicalUsedPrice2026: 21500,
    ref: 'Momentum Pro B4 2021',
  },
  'volvo s90': {
    typicalUsedPrice2026: 21500,
    ref: 'Momentum Pro B4 2021',
  },
  'volvo v60': {
    typicalUsedPrice2026: 20000,
    ref: 'Momentum Pro B4 Cross Country 2021',
  },
  'volvo v90': {
    typicalUsedPrice2026: 22500,
    ref: 'Momentum Pro B4 2021',
  },

  // ── SUBARU ────────────────────────────────────────────────────────────────
  'subaru forester': {
    typicalUsedPrice2026: 17750,
    ref: 'XE 2.0i-L EyeSight CVT 2021',
  },
  'subaru outback': {
    typicalUsedPrice2026: 20000,
    ref: 'Touring 2.5i Lineartronic 2021',
  },
  'subaru crosstrek': {
    typicalUsedPrice2026: 18750,
    ref: 'SE Premium 2.0i Hybrid 2022',
  },

  // ── PORSCHE ───────────────────────────────────────────────────────────────
  'porsche 911': {
    typicalUsedPrice2026: 61500,
    ref: 'Carrera 3.0 PDK 2021',
    note: 'Porsche 911 retains value exceptionally well — expect to pay near or above original RRP for some variants.',
  },
  'porsche 718 boxster': {
    typicalUsedPrice2026: 37500,
    ref: 'Boxster S 2.5 2020',
  },
  'porsche 718 cayman': {
    typicalUsedPrice2026: 37000,
    ref: 'Cayman S 2.5 2020',
  },
  'porsche cayenne': {
    typicalUsedPrice2026: 41500,
    ref: 'Cayenne Platinum Edition 2021',
  },
  'porsche macan': {
    typicalUsedPrice2026: 31500,
    ref: 'Macan S PDK 2021',
  },
  'porsche panamera': {
    typicalUsedPrice2026: 53500,
    ref: 'Panamera 4S E-Hybrid 2021',
  },

  // ── ALFA ROMEO ────────────────────────────────────────────────────────────
  'alfa romeo giulia': {
    typicalUsedPrice2026: 16500,
    ref: 'Sprint 2.0 Turbo 2021',
  },
  'alfa romeo stelvio': {
    typicalUsedPrice2026: 18750,
    ref: 'Sprint 2.0 Turbo 2021',
  },
  'alfa romeo tonale': {
    typicalUsedPrice2026: 18750,
    ref: 'Sprint 1.5 Hybrid 2022',
  },

  // ── JEEP ──────────────────────────────────────────────────────────────────
  'jeep avenger': {
    typicalUsedPrice2026: 15500,
    ref: 'Altitude 1.2 T3 2023',
  },
  'jeep compass': {
    typicalUsedPrice2026: 13250,
    ref: 'S 1.3 T4 2021',
  },
  'jeep renegade': {
    typicalUsedPrice2026: 11750,
    ref: 'S 1.3 T4 2021',
  },
  'jeep wrangler': {
    typicalUsedPrice2026: 21500,
    ref: 'Sahara 2.0 Turbo 2021',
  },
  'jeep grand cherokee': {
    typicalUsedPrice2026: 40000,
    ref: 'Overland 2.0 T 4xe 2022',
  },

  // ── DS ────────────────────────────────────────────────────────────────────
  'ds 3': {
    typicalUsedPrice2026: 13250,
    ref: 'Performance Line 1.2 PureTech 2022',
  },
  'ds 4': {
    typicalUsedPrice2026: 16000,
    ref: 'Performance Line 1.2 PureTech 2022',
  },
  'ds 7': {
    typicalUsedPrice2026: 16250,
    ref: 'Performance Line 1.5 BlueHDi 2021',
  },
  'ds 9': {
    typicalUsedPrice2026: 26000,
    ref: 'Performance Line E-TENSE 225 2022',
  },

  // ── GENESIS ───────────────────────────────────────────────────────────────
  'genesis gv70': {
    typicalUsedPrice2026: 38000,
    ref: 'Premium 2.5T 2022',
  },
  'genesis g70': {
    typicalUsedPrice2026: 20000,
    ref: 'Premium 2.5T 2021',
  },

  // ── LEXUS ─────────────────────────────────────────────────────────────────
  'lexus ct': {
    typicalUsedPrice2026: 15750,
    ref: 'F-Sport 1.8 Hybrid 2020',
  },
  'lexus is': {
    typicalUsedPrice2026: 22500,
    ref: 'F-Sport 2.0 Turbo 2021',
  },
  'lexus nx': {
    typicalUsedPrice2026: 26500,
    ref: 'F-Sport 2.5 Hybrid 2022',
  },
  'lexus rx': {
    typicalUsedPrice2026: 45500,
    ref: 'F-Sport 2.5 Plug-in Hybrid 2023',
  },
  'lexus ux': {
    typicalUsedPrice2026: 19750,
    ref: 'F-Sport 2.0 Hybrid 2021',
  },
  'lexus es': {
    typicalUsedPrice2026: 24000,
    ref: 'F-Sport 2.5 Hybrid 2021',
  },
  'lexus lbx': {
    typicalUsedPrice2026: 25000,
    ref: 'Premium 1.5 Hybrid 2024',
  },

  // ── MG ICE / HYBRID ───────────────────────────────────────────────────────
  'mg mg3': {
    typicalUsedPrice2026: 7000,
    ref: 'Excite 1.5 2021',
  },
  'mg zs': {
    typicalUsedPrice2026: 9250,
    ref: 'Excite 1.5 2021',
  },
  'mg hs': {
    typicalUsedPrice2026: 12750,
    ref: 'Exclusive 1.5T 2021',
  },

  // ── SMART (ICE) ───────────────────────────────────────────────────────────
  'smart fortwo': {
    typicalUsedPrice2026: 5250,
    ref: 'Passion 1.0T 2019',
  },
  'smart forfour': {
    typicalUsedPrice2026: 5750,
    ref: 'Passion 1.0T 2019',
  },

  // ── ABARTH ────────────────────────────────────────────────────────────────
  'abarth 500': {
    typicalUsedPrice2026: 11500,
    ref: 'Competizione 1.4T 2021',
  },
  'abarth 595': {
    typicalUsedPrice2026: 12000,
    ref: 'Competizione 1.4T 2021',
  },
  'abarth 695': {
    typicalUsedPrice2026: 14250,
    ref: 'Esseesse 1.4T 2021',
  },

  // ── ALPINE ────────────────────────────────────────────────────────────────
  'alpine a110': {
    typicalUsedPrice2026: 34000,
    ref: 'Pure 1.8T 2021',
  },

  // ── MITSUBISHI ────────────────────────────────────────────────────────────
  'mitsubishi outlander': {
    typicalUsedPrice2026: 20000,
    ref: 'GX4h PHEV 2021',
    note: 'Outlander PHEV is one of the most popular used PHEVs in the UK — strong demand keeps prices firm.',
  },
  'mitsubishi asx': {
    typicalUsedPrice2026: 10500,
    ref: 'Exceed 2.0 2020',
  },
  'mitsubishi eclipse cross': {
    typicalUsedPrice2026: 15000,
    ref: 'Design PHEV 1.5T 2021',
  },
  'mitsubishi l200': {
    typicalUsedPrice2026: 15750,
    ref: 'Warrior 2.4D 2021',
  },

  // ── BMW (additional) ──────────────────────────────────────────────────────
  'bmw 6 series': {
    typicalUsedPrice2026: 24500,
    ref: 'M Sport 630d Gran Coupe 2020',
  },
  'bmw 8 series': {
    typicalUsedPrice2026: 42500,
    ref: 'M Sport 840d Gran Coupe 2021',
  },
  'bmw 2 series gran coupe': {
    typicalUsedPrice2026: 15750,
    ref: 'M Sport 218i 2021',
  },

  // ── AUDI PERFORMANCE ──────────────────────────────────────────────────────
  'audi s3': {
    typicalUsedPrice2026: 22500,
    ref: 'S3 Saloon 2.0 TFSI 2021',
  },
  'audi s4': {
    typicalUsedPrice2026: 24500,
    ref: 'S4 Avant 3.0 TDI 2020',
  },
  'audi s5': {
    typicalUsedPrice2026: 23000,
    ref: 'S5 Sportback 3.0 TDI 2020',
  },

  // ── NISSAN (additional) ───────────────────────────────────────────────────
  'nissan note': {
    typicalUsedPrice2026: 12000,
    ref: 'Acenta e-Power 2022',
  },
  'nissan navara': {
    typicalUsedPrice2026: 17750,
    ref: 'Tekna 2.3 dCi 2021',
  },

  // ── KIA (additional) ──────────────────────────────────────────────────────
  'kia carnival': {
    typicalUsedPrice2026: 26000,
    ref: 'GT Line 2.2D 2022',
  },

  // ── VOLKSWAGEN (additional) ───────────────────────────────────────────────
  'volkswagen sharan': {
    typicalUsedPrice2026: 17250,
    ref: 'SE 2.0 TDI DSG 2021',
  },
  'volkswagen multivan': {
    typicalUsedPrice2026: 30500,
    ref: 'Life SWB 1.4 eHybrid 2022',
  },
  'volkswagen caravelle': {
    typicalUsedPrice2026: 27500,
    ref: 'Executive SWB 2.0 TDI 2021',
  },
  'volkswagen amarok': {
    typicalUsedPrice2026: 29000,
    ref: 'Aventura 3.0 TDI 2021',
  },

  // ── SEAT (additional) ─────────────────────────────────────────────────────
  'seat alhambra': {
    typicalUsedPrice2026: 16750,
    ref: 'SE 2.0 TDI 2021',
  },

  // ── FORD (additional) ─────────────────────────────────────────────────────
  'ford edge': {
    typicalUsedPrice2026: 19000,
    ref: 'ST-Line 2.0 TDCi AWD 2020',
  },
  'ford tourneo connect': {
    typicalUsedPrice2026: 17500,
    ref: 'Sport 1.5T 2022',
  },

  // ── TOYOTA (additional) ───────────────────────────────────────────────────
  'toyota proace city': {
    typicalUsedPrice2026: 15500,
    ref: 'Verso Excel 1.5D 2021',
  },
  'toyota gr86': {
    typicalUsedPrice2026: 23500,
    ref: 'GR86 2.4 2022',
  },
};

// ── ALIASES ──────────────────────────────────────────────────────────────────
// Alternative names that map to canonical keys above
const ALIASES: Record<string, string> = {
  'vauxhall mokka x':    'vauxhall mokka',
  'vw golf mk8':         'vw golf',
  'volkswagen golf mk8': 'volkswagen golf',
  'golf mk7':            'volkswagen golf',
  'golf mk8':            'volkswagen golf',
  'bmw 320':             'bmw 3 series',
  'bmw 320d':            'bmw 3 series',
  'bmw 318':             'bmw 3 series',
  'bmw 330':             'bmw 3 series',
  'bmw 520d':            'bmw 5 series',
  'bmw 530':             'bmw 5 series',
  'mercedes a class':    'mercedes a-class',
  'mercedes c class':    'mercedes c-class',
  'mercedes e class':    'mercedes e-class',
  'mercedes glc coupe':  'mercedes glc',
  'audi a3 sportback':   'audi a3',
  'audi a3 saloon':      'audi a3',
  'audi q3 sportback':   'audi q3',
  'toyota gr yaris':     'toyota yaris',
  'honda e:hev':         'honda jazz',
  'honda e:ev':          'honda jazz',
  'kia niro hybrid':     'kia niro',
  'kia niro hev':        'kia niro',
  'nissan leaf':         'nissan leaf',    // keep — redirects to evData.ts
  'land rover discovery sport': 'land rover discovery sport',
  'lr discovery sport':  'land rover discovery sport',
  'rr evoque':           'range rover evoque',
  'range rover evoque':  'range rover evoque',
  'rr sport':            'range rover sport',
  'discovery sport':     'land rover discovery sport',
  'mini cooper':         'mini hatch',
  'mini jcw':            'mini hatch',
  'volkswagen beetle':   'volkswagen polo',
  'seat mii':            'volkswagen polo',
  'skoda citigo':        'volkswagen polo',
  'vw up!':              'vw up',
  'volkswagen up!':      'volkswagen up',
  'fiat 500 hybrid':     'fiat 500',
  'suzuki swace hybrid': 'suzuki swace',
};

/**
 * Look up a price anchor for an ICE/hybrid car.
 * Returns null for EVs (handled by evData.ts) or unknown models.
 *
 * Matching priority:
 *   1. Exact match (normalized lowercase)
 *   2. Alias match
 *   3. Substring match (anchor key contained in carName)
 *   4. Word-overlap match
 */
export function getICEPriceAnchor(carName: string): ICEPriceAnchor | null {
  if (!carName) return null;

  const normalized = carName.toLowerCase().trim();

  // Skip EVs — handled by evData.ts
  // NOTE: use word-boundary checks for short patterns to avoid false positives
  // e.g. "range rover evoque" contains "ev" but is NOT an EV.
  const evSubstrings = [
    'electric', 'e-tron', 'ioniq 5', 'ioniq 6', 'ioniq 9',
    'model 3', 'model y', 'model s', 'model x', 'leaf', 'zoe', 'mg4',
    'id.3', 'id.4', 'id.5', 'id.7', 'id.buzz', 'enyaq', 'polestar',
    'mach-e', 'ariya', 'i-pace', 'taycan', 'e-niro', 'kona electric',
    'byd', 'e-208', 'e-2008', 'corsa-e', 'mokka-e',
    'eqa', 'eqb', 'eqc', 'eqe', 'eqs', 'c40 recharge',
    'ex30', 'ex90', 'xc40 recharge', 'dacia spring',
  ];
  // Word-boundary check for short/ambiguous EV tokens
  // Use specific BMW EV model names (not generic ' ev' which matches "evoque")
  const evWordBoundary = ['bmw i3', 'bmw i4', 'bmw i5', 'bmw i7', 'bmw ix'];
  const isEV =
    evSubstrings.some(kw => normalized.includes(kw)) ||
    evWordBoundary.some(kw => normalized.includes(kw)) ||
    /\bev\d*\b/.test(normalized);   // matches "ev6", "ev9", "ev3", standalone "ev"
  if (isEV) return null;

  // 1. Exact match
  if (ICE_ANCHORS[normalized]) return ICE_ANCHORS[normalized];

  // 2. Alias match
  if (ALIASES[normalized]) {
    const aliasKey = ALIASES[normalized];
    if (ICE_ANCHORS[aliasKey]) return ICE_ANCHORS[aliasKey];
  }

  // 3. Check if any anchor key is a substring of the search term
  for (const key of Object.keys(ICE_ANCHORS)) {
    if (normalized.includes(key)) return ICE_ANCHORS[key];
  }

  // 4. Check if the search term is a substring of any anchor key
  for (const key of Object.keys(ICE_ANCHORS)) {
    if (key.includes(normalized) && normalized.length >= 6) return ICE_ANCHORS[key];
  }

  // 5. Word-overlap match (≥2 words match)
  const searchWords = normalized.split(/\s+/).filter(w => w.length > 2);
  let bestScore = 0;
  let bestKey: string | null = null;
  for (const key of Object.keys(ICE_ANCHORS)) {
    const keyWords = key.split(/\s+/);
    const matches = searchWords.filter(w => keyWords.includes(w)).length;
    if (matches >= 2 && matches > bestScore) {
      bestScore = matches;
      bestKey = key;
    }
  }
  if (bestKey) return ICE_ANCHORS[bestKey];

  return null;
}

/**
 * Build a compact price-anchor line for injection into the Gemini prompt.
 * Returns empty string if no anchor is found.
 *
 * Example output:
 *   "ESTIMATED USED PRICE: £14,500 (Golf Life 1.5 TSI 2021. AutoScout's rough estimate, not checked against adverts)"
 */
export function buildICEPriceBlock(carName: string): string {
  const anchor = getICEPriceAnchor(carName);
  if (!anchor) return '';

  const formattedPrice = anchor.typicalUsedPrice2026.toLocaleString('en-GB', {
    style: 'currency',
    currency: 'GBP',
    maximumFractionDigits: 0,
  });

  let block = `• ESTIMATED USED PRICE: ${formattedPrice} (${anchor.ref}. AutoScout's rough estimate, not checked against adverts)
  Start from this figure, and call it an estimate, not a market or verified price.`;

  if (anchor.note) {
    block += `\n  📌 ${anchor.note}`;
  }

  return block;
}
