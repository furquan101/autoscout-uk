/**
 * generateCarList.mjs
 * One-shot script — generates backend/data/carList.js from data/top100UKCars.ts
 *
 * Run: node backend/scripts/generateCarList.mjs
 */

import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');

// ─── Parse the 500-car list from the TypeScript source ───────────────────────

function parseTop500() {
  const src = readFileSync(join(ROOT, 'data', 'top100UKCars.ts'), 'utf-8');
  const m = src.match(/TOP_500_UK_CARS\s*=\s*\[([\s\S]*?)\];/);
  if (!m) throw new Error('Could not find TOP_500_UK_CARS array');
  return [...m[1].matchAll(/"([^"]+)"/g)].map(x => x[1]);
}

// ─── Make / model splitting ───────────────────────────────────────────────────

// Two-word makes where both words together form the brand on AutoTrader
const TWO_WORD_MAKES = new Set([
  'Alfa Romeo', 'Aston Martin', 'Land Rover', 'Range Rover',
  'Rolls-Royce', 'BMW Alpina',
]);

// AutoTrader brand name overrides (first word → AT make string)
const AT_MAKE = {
  'Mercedes':   'Mercedes-Benz',
  'Mini':       'MINI',
  'DS':         'DS Automobiles',
  'Cupra':      'CUPRA',
  'MG':         'MG',
  'Polestar':   'Polestar',
  'Genesis':    'Genesis',
  'Tesla':      'Tesla',
  'Peugeot':    'Peugeot',
  'Citroen':    'Citroen',
  'Dacia':      'Dacia',
  'Skoda':      'Skoda',
  'Ssangyong':  'SsangYong',
  'Honda':      'Honda',
  'Hyundai':    'Hyundai',
  'Kia':        'Kia',
  'Mazda':      'Mazda',
  'Mitsubishi': 'Mitsubishi',
  'Nissan':     'Nissan',
  'Porsche':    'Porsche',
  'Renault':    'Renault',
  'SEAT':       'SEAT',
  'Subaru':     'Subaru',
  'Suzuki':     'Suzuki',
  'Toyota':     'Toyota',
  'Vauxhall':   'Vauxhall',
  'Volkswagen': 'Volkswagen',
  'Volvo':      'Volvo',
  'BMW':        'BMW',
  'Audi':       'Audi',
  'Ford':       'Ford',
  'Jeep':       'Jeep',
  'Jaguar':     'Jaguar',
  'Lexus':      'Lexus',
  'Lamborghini':'Lamborghini',
  'Maserati':   'Maserati',
  'McLaren':    'McLaren',
  'Ferrari':    'Ferrari',
  'Bentley':    'Bentley',
  'Fiat':       'Fiat',
  'Infiniti':   'Infiniti',
  'Isuzu':      'Isuzu',
  'Lancia':     'Lancia',
  'Lotus':      'Lotus',
  'Opel':       'Opel',
  'Ram':        'RAM',
  'Rover':      'Rover',
  'Saab':       'Saab',
  'Smart':      'Smart',
  'Abarth':     'Abarth',
  'Aixam':      'Aixam',
  'Alpine':     'Alpine',
  'Ariel':      'Ariel',
  'BAC':        'BAC',
  'Baic':       'BAIC',
  'BYD':        'BYD',
  'Cadillac':   'Cadillac',
  'Chery':      'Chery',
  'Deepal':     'Deepal',
  'Jaecoo':     'Jaecoo',
  'Leapmotor':  'Leapmotor',
  'Omoda':      'Omoda',
  'Xpeng':      'XPENG',
};

// Range Rover is a Land Rover model on AutoTrader; BMW Alpina is "Alpina"
const AT_MAKE_TWO = {
  'Alfa Romeo': 'Alfa Romeo',
  'Aston Martin': 'Aston Martin',
  'Land Rover': 'Land Rover',
  'Range Rover': 'Land Rover',
  'Rolls-Royce': 'Rolls-Royce',
  'BMW Alpina': 'Alpina',
};

function splitMakeModel(name) {
  const words = name.split(' ');
  const twoWord = `${words[0]} ${words[1]}`;

  if (TWO_WORD_MAKES.has(twoWord)) {
    const make = AT_MAKE_TWO[twoWord];
    // For "Range Rover" keep full name as model (e.g. "Range Rover Evoque")
    // For others, model is everything after the two-word make
    let model;
    if (twoWord === 'Range Rover') {
      model = name; // "Range Rover", "Range Rover Sport", "Range Rover Evoque"
    } else if (twoWord === 'BMW Alpina') {
      model = words.slice(2).join(' '); // "B3", "B5"
    } else {
      model = words.slice(2).join(' '); // "Giulia", "DB11", "Cullinan" etc.
    }
    return { atMake: make, model: model || words[2] || '' };
  }

  const first = words[0];
  const atMake = AT_MAKE[first] || first;
  const model = words.slice(1).join(' ');
  return { atMake, model };
}

// ─── Model name normalisation (Mercedes A-Class → A Class, etc.) ──────────────

function normaliseModel(atMake, model) {
  // Mercedes: "A-Class" → "A Class", "E-Class" → "E Class" etc.
  if (atMake === 'Mercedes-Benz') {
    model = model.replace(/^([A-Z])-Class/, '$1 Class');
    // GLE Coupe, GLC Coupe etc. stay as-is
  }
  return model;
}

// ─── Year / mileage range ─────────────────────────────────────────────────────

// EV launch years (yearFrom for EV-only models)
const EV_YEAR_FROM = {
  'Tesla Model 3':        2019,
  'Tesla Model Y':        2021,
  'Tesla Model S':        2018,
  'Tesla Model X':        2018,
  'Hyundai IONIQ 5':      2021,
  'Hyundai IONIQ 6':      2023,
  'Hyundai IONIQ 9':      2024,
  'Kia EV6':              2021,
  'Kia EV9':              2023,
  'Kia EV3':              2024,
  'Kia e-Niro':           2019,
  'Volkswagen ID.3':      2020,
  'Volkswagen ID.4':      2021,
  'Volkswagen ID.5':      2022,
  'Volkswagen ID.7':      2023,
  'Volkswagen ID.Buzz':   2022,
  'Nissan Leaf':          2019,
  'Nissan Ariya':         2022,
  'Polestar 2':           2020,
  'Polestar 3':           2023,
  'Polestar 4':           2024,
  'Polestar 5':           2024,
  'Mercedes EQA':         2021,
  'Mercedes EQB':         2022,
  'Mercedes EQC':         2020,
  'Mercedes EQE':         2022,
  'Mercedes EQS':         2022,
  'BMW i3':               2019,
  'BMW i4':               2021,
  'BMW iX':               2021,
  'BMW iX3':              2021,
  'BMW iX1':              2022,
  'BMW i5':               2023,
  'Renault Zoe':          2019,
  'Renault Megane E-Tech': 2022,
  'Renault Twingo E-Tech': 2020,
  'Renault 5 E-Tech':     2024,
  'Renault Rafale':       2024,
  'Peugeot e-208':        2020,
  'Peugeot e-2008':       2020,
  'Citroen e-C4':         2021,
  'Dacia Spring':         2021,
  'Fiat 500e':            2020,
  'Honda e':              2020,
  'MG ZS EV':             2019,
  'MG MG4':               2022,
  'MG Marvel R':          2021,
  'MG Cyberster':         2023,
  'Mini Electric':        2020,
  'Audi Q4 e-tron':       2021,
  'Audi e-tron':          2019,
  'Audi e-tron GT':       2021,
  'Cupra Born':           2021,
  'Jaguar I-Pace':        2019,
  'Genesis GV60':         2022,
  'BYD Atto 3':           2022,
  'BYD Atto 2':           2024,
  'BYD Dolphin':          2023,
  'BYD Han':              2022,
  'BYD Seal':             2023,
  'BYD Seal U':           2023,
  'BYD Tang':             2022,
  'Smart #1':             2023,
  'Smart #3':             2023,
  'Volvo EX30':           2023,
  'Volvo EX90':           2024,
  'Volvo C40':            2021,
  'Lotus Eletre':         2023,
  'Porsche Taycan':       2019,
  'Mazda MX-30':          2020,
  'Hyundai IONIQ':        2017,
  'Kia Niro PHEV':        2022,
  'Ford Mustang Mach-E':  2021,
  'Alpine A290':          2024,
  'Audi e-tron GT':       2021,
  'Leapmotor T03':        2023,
  'Leapmotor C10':        2024,
  'Omoda E5':             2024,
  'Xpeng G6':             2023,
  'Lexus RZ':             2023,
  'Toyota bZ4X':          2022,
  'Renault Austral':      2022,
  'Ford Explorer':        2023,
  'Genesis GV60':         2022,
  'Honda ZR-V':           2022,
  'Jeep Avenger':         2023,
  'Smart Fortwo':         2016,
  'Smart Forfour':        2016,
  'DS 3 Crossback':       2019,
  'DS 3':                 2019,
};

// Older/discontinued models — use an older bracket so AT finds stock
const OLDER_BRACKET = new Set([
  'Toyota Auris', 'Toyota Avensis', 'Toyota Avensis Verso', 'Toyota Celica',
  'Toyota iQ', 'Toyota MR2', 'Toyota Previa', 'Toyota Prius+', 'Toyota Prius Plug-in',
  'Toyota Starlet', 'Toyota Urban Cruiser', 'Toyota Verso', 'Toyota Verso-S',
  'Rover 25', 'Rover 45', 'Rover 75',
  'Saab 9-3', 'Saab 9-5',
  'Renault Espace', 'Renault Fluence', 'Renault Grand Scenic', 'Renault Koleos',
  'Renault Laguna', 'Renault Latitude', 'Renault Modus', 'Renault Wind',
  'Peugeot 107', 'Peugeot 206', 'Peugeot 207', 'Peugeot 306', 'Peugeot 307',
  'Peugeot 406', 'Peugeot 407', 'Peugeot 4007', 'Peugeot Partner Tepee', 'Peugeot RCZ',
  'Volkswagen Beetle', 'Volkswagen CC', 'Volkswagen Jetta', 'Volkswagen Scirocco',
  'Volkswagen Bora', 'Volkswagen Eos', 'Volkswagen Fox', 'Volkswagen Lupo',
  'Volkswagen Phaeton',
  'Volvo V40', 'Volvo V50', 'Volvo V70', 'Volvo C30', 'Volvo C70', 'Volvo XC70',
  'Seat Cordoba', 'Seat Exeo', 'Seat Mii', 'Seat Toledo',
  'Skoda Citigo', 'Skoda Felicia', 'Skoda Rapid', 'Skoda Roomster', 'Skoda Yeti',
  'Vauxhall Agila', 'Vauxhall Ampera', 'Vauxhall Antara', 'Vauxhall Cascada',
  'Vauxhall Meriva', 'Vauxhall Signum', 'Vauxhall Tigra', 'Vauxhall VXR8',
  'Vauxhall Combo Life', 'Vauxhall Vivaro Life',
  'Honda Accord', 'Honda NSX',
  'Mazda 6', 'Mazda CX-3', 'Mazda RX-8',
  'Mitsubishi Colt', 'Mitsubishi Lancer', 'Mitsubishi Pajero', 'Mitsubishi Shogun',
  'Nissan 350Z', 'Nissan Cube', 'Nissan Murano', 'Nissan Pixo',
  'Nissan Pulsar', 'Nissan Primera', 'Nissan Qashqai+2', 'Nissan Skyline',
  'Nissan Note', 'Nissan Pathfinder',
  'Subaru Impreza', 'Subaru Legacy', 'Subaru WRX STI',
  'Suzuki Alto', 'Suzuki Grand Vitara', 'Suzuki Kizashi', 'Suzuki Splash',
  'Suzuki SX4', 'Suzuki Baleno',
  'Opel Astra', 'Opel Corsa', 'Opel Insignia',
  'Lancia Ypsilon',
  'Infiniti Q30', 'Infiniti Q50', 'Infiniti QX30',
  'Hyundai i40',
  'Kia Optima', 'Kia Soul', 'Kia Stinger', 'Kia Venga', 'Kia Proceed',
  'BMW Z3',
  'Mercedes R-Class', 'Mercedes SLK', 'Mercedes SLC', 'Mercedes ML-Class',
  'MG 6', 'MG GS', 'MG TF', 'MG ZR', 'MG ZT',
  'Mini Paceman', 'Mini Roadster',
  'Porsche Boxster', 'Porsche Cayman',
  'Toyota GT86',
  'Abarth Punto',
  'Abarth 595', 'Abarth 695',
  'Renault Kangoo', 'Renault Scenic', 'Renault Megane', 'Renault Twingo',
  'Toyota Highlander',
  'Ssangyong Korando', 'Ssangyong Tivoli', 'Ssangyong Musso',
  'Ssangyong Rexton', 'Ssangyong Rodius',
  'Jeep Cherokee', 'Jeep Compass', 'Jeep Renegade',
  'Jaguar XE', 'Jaguar XF',
  'Kia Soul',
]);

// True supercars / ultra-luxury — very low mileage, low supply
const EXOTIC = new Set([
  'Ferrari 296 GTB', 'Ferrari 812 Superfast', 'Ferrari F8 Tributo',
  'Ferrari Portofino', 'Ferrari Roma', 'Ferrari SF90 Stradale',
  'Lamborghini Huracan', 'Lamborghini Urus',
  'McLaren 720S', 'McLaren Artura', 'McLaren GT',
  'Porsche 918 Spyder',
  'Aston Martin DB11', 'Aston Martin DBX', 'Aston Martin Vantage',
  'Bentley Bentayga', 'Bentley Continental GT', 'Bentley Flying Spur',
  'Rolls-Royce Cullinan', 'Rolls-Royce Ghost', 'Rolls-Royce Phantom', 'Rolls-Royce Wraith',
  'Maserati GranTurismo', 'Maserati Ghibli', 'Maserati Levante',
  'Maserati Grecale', 'Maserati MC20', 'Maserati Quattroporte',
  'Ariel Atom', 'BAC Mono', 'Lotus Emira', 'Lotus Evora',
  'Nissan GT-R',
  'Porsche 911', 'Porsche 718 Boxster', 'Porsche 718 Cayman', 'Porsche Boxster', 'Porsche Cayman',
  'Mercedes AMG GT',
  'Alpine A110',
  'Jaguar F-Type',
  'Honda NSX',
]);

// Performance / prestige — moderate low mileage (10k-35k)
const PERFORMANCE = new Set([
  'BMW M2', 'BMW M3', 'BMW M4', 'BMW M5', 'BMW M6', 'BMW M8',
  'BMW Alpina B3', 'BMW Alpina B5',
  'BMW 8 Series', 'BMW 6 Series', 'BMW Z4', 'BMW Z3',
  'Mercedes A-Class AMG', 'Mercedes C-Class AMG', 'Mercedes E-Class AMG',
  'Mercedes GLE Coupe', 'Mercedes GLC Coupe', 'Mercedes GLB AMG',
  'Mercedes G-Class', 'Mercedes GLS',
  'Mercedes S-Class', 'Mercedes SL', 'Mercedes SLC', 'Mercedes SLK',
  'Porsche Cayenne', 'Porsche Panamera', 'Porsche Macan',
  'Porsche Panamera Sport Turismo', 'Porsche Taycan',
  'Range Rover', 'Range Rover Sport',
  'Land Rover Defender',
  'Volkswagen Golf GTI', 'Volkswagen Golf R', 'Volkswagen T-Roc R', 'Volkswagen Tiguan R',
  'Volkswagen Polo GTI',
  'Abarth 124 Spider', 'Abarth 500', 'Abarth 595', 'Abarth 695', 'Abarth Punto',
  'Cupra Formentor', 'Cupra Ateca', 'Cupra Leon', 'Cupra Born',
  'Toyota Supra',
  'Kia Stinger',
  'Honda Civic Type R',
  'Ford Mustang', 'Ford Mustang Mach-E',
  'Subaru BRZ', 'Subaru WRX STI', 'Subaru Impreza',
  'Mazda MX-5', 'Mazda RX-8',
  'Nissan 370Z', 'Nissan 350Z',
  'Jaguar XE', 'Jaguar XF', 'Jaguar F-Pace', 'Jaguar E-Pace', 'Jaguar I-Pace',
  'Genesis G70', 'Genesis G80', 'Genesis GV70', 'Genesis GV80', 'Genesis GV60',
  'Ram 1500',
  'Cadillac CT4', 'Cadillac CT5',
  'Lotus Eletre',
  'Polestar 2', 'Polestar 3', 'Polestar 4', 'Polestar 5',
  'Tesla Model S', 'Tesla Model X',
  'Lexus GS', 'Lexus IS', 'Lexus LC', 'Lexus LS', 'Lexus LX', 'Lexus RC',
  'Volvo S60', 'Volvo S90', 'Volvo V60', 'Volvo V90',
  'Audi S3', 'Audi S4', 'Audi S5', 'Audi RS3', 'Audi RS4', 'Audi RS6',
  'Audi A7', 'Audi A8', 'Audi Q7', 'Audi Q8', 'Audi TT',
  'Audi e-tron GT',
  'BMW 7 Series',
  'Mercedes E-Class', 'Mercedes CLS',
  'BMW 4 Series',
  'Lexus RX', 'Lexus NX',
  'Volvo XC90',
  'Land Rover Discovery',
  'Audi e-tron',
]);

// Small city cars (lower mileage)
const SMALL_CAR = new Set([
  'Ford Fiesta', 'Vauxhall Corsa', 'Volkswagen Polo', 'Toyota Yaris',
  'Peugeot 208', 'Renault Clio', 'Citroen C3', 'Dacia Sandero', 'Fiat 500',
  'Honda Jazz', 'Hyundai i10', 'Hyundai i20', 'SEAT Ibiza', 'Kia Stonic',
  'Kia Picanto', 'Kia Rio', 'Nissan Micra', 'Suzuki Swift', 'Volkswagen Up!',
  'Mini Hatch', 'Audi A1', 'Skoda Fabia', 'Toyota Aygo', 'Toyota Aygo X',
  'Peugeot 108', 'Suzuki Ignis', 'Mazda 2', 'MG 3', 'MG MG3',
  'Hyundai Bayon', 'Dacia Sandero Stepway', 'Citroen C1',
  'Dacia Spring', 'Leapmotor T03', 'Smart Fortwo', 'Smart Forfour',
  'Smart #1', 'Smart #3', 'Fiat 500e', 'Mini Electric', 'Renault Twingo',
  'Renault Twingo E-Tech', 'Renault 5 E-Tech', 'Toyota Starlet', 'Toyota iQ',
  'Seat Mii', 'Skoda Citigo', 'Volkswagen Up!', 'Seat Cordoba', 'Lancia Ypsilon',
  'Aixam City', 'Alpine A290',
]);

function getYearRange(carName) {
  // EV with known launch year
  if (EV_YEAR_FROM[carName]) {
    const from = EV_YEAR_FROM[carName];
    const to = Math.min(from + 3, 2024);
    return { yearFrom: from, yearTo: to };
  }
  // Older discontinued
  if (OLDER_BRACKET.has(carName)) {
    return { yearFrom: 2015, yearTo: 2021 };
  }
  // Default modern range
  return { yearFrom: 2019, yearTo: 2023 };
}

function getMileRange(carName) {
  if (EXOTIC.has(carName)) {
    return { mileFrom: 5000, mileTo: 25000 };
  }
  if (PERFORMANCE.has(carName)) {
    return { mileFrom: 10000, mileTo: 35000 };
  }
  if (SMALL_CAR.has(carName)) {
    return { mileFrom: 15000, mileTo: 45000 };
  }
  // EVs accumulate fewer miles — cap at 40k so AT returns enough results
  if (EV_YEAR_FROM[carName]) {
    return { mileFrom: 15000, mileTo: 40000 };
  }
  return { mileFrom: 20000, mileTo: 50000 };
}

// ─── Main ─────────────────────────────────────────────────────────────────────

const cars = parseTop500();

// De-duplicate (top100UKCars.ts has "Volkswagen Up!" twice)
const seen = new Set();
const unique = cars.filter(c => {
  if (seen.has(c)) return false;
  seen.add(c);
  return true;
});

console.log(`Parsed ${unique.length} unique cars`);

const entries = unique.map(name => {
  const { atMake, model } = splitMakeModel(name);
  const normModel = normaliseModel(atMake, model);
  const { yearFrom, yearTo } = getYearRange(name);
  const { mileFrom, mileTo } = getMileRange(name);
  return { car: name, make: atMake, model: normModel, yearFrom, yearTo, mileFrom, mileTo };
});

// ─── Render JS ───────────────────────────────────────────────────────────────

const lines = entries.map(e => `  {
    car: ${JSON.stringify(e.car)},
    make: ${JSON.stringify(e.make)},
    model: ${JSON.stringify(e.model)},
    yearFrom: ${e.yearFrom},
    yearTo: ${e.yearTo},
    mileFrom: ${e.mileFrom},
    mileTo: ${e.mileTo},
  }`);

const output = `/**
 * List of UK used cars to scrape prices for.
 * Auto-generated from data/top100UKCars.ts by backend/scripts/generateCarList.mjs
 * Each entry contains make/model params for AutoTrader plus a year+mileage bracket.
 * AutoTrader is the single source — properly filters by year and mileage via URL.
 *
 * ${unique.length} cars total — expanded from 63 to cover the full TOP_500_UK_CARS list.
 */

export const TOP_CARS = [
${lines.join(',\n')}
];
`;

const outPath = join(__dirname, '..', 'data', 'carList.js');
writeFileSync(outPath, output, 'utf-8');
console.log(`Written ${entries.length} entries to ${outPath}`);
