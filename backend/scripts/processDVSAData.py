#!/usr/bin/env python3
"""
Process DVSA Anonymised MOT Tests Bulk Data
Generates motPassRates.json for AutoScout reliability scoring

SETUP:
  1. Go to: https://data.gov.uk/dataset/e3939ef8-30c7-4ca8-9c7c-ad9475cc9b2e
  2. Download the CSV files (one per year, named like 'test_result_YYYY.csv.zip')
  3. Unzip them all into a single folder
  4. Run:
       python processDVSAData.py --data-dir ~/Downloads/dvsa-mot-data
       python processDVSAData.py --data-dir ~/Downloads/dvsa-mot-data --output ../data/motPassRates.json

REQUIREMENTS:
  pip install pandas   (optional but strongly recommended - 10x faster)
"""

import argparse
import csv
import json
import os
import sys
from collections import defaultdict
from datetime import datetime
from pathlib import Path

try:
    import pandas as pd
    HAS_PANDAS = True
except ImportError:
    HAS_PANDAS = False
    print("Note: pandas not installed. Using slower stdlib csv reader.")
    print("Install with: pip install pandas\n")

# ── Make normalisation (DVSA uppercase → app title case) ───────────────────────
MAKE_MAP = {
    'FORD': 'Ford',
    'VAUXHALL': 'Vauxhall',
    'VOLKSWAGEN': 'Volkswagen',
    'BMW': 'BMW',
    'AUDI': 'Audi',
    'TOYOTA': 'Toyota',
    'HONDA': 'Honda',
    'NISSAN': 'Nissan',
    'MERCEDES-BENZ': 'Mercedes',
    'MERCEDES': 'Mercedes',
    'RENAULT': 'Renault',
    'PEUGEOT': 'Peugeot',
    'CITROEN': 'Citroen',
    'CITROËN': 'Citroen',
    'MAZDA': 'Mazda',
    'HYUNDAI': 'Hyundai',
    'KIA': 'Kia',
    'SKODA': 'Skoda',
    'SEAT': 'Seat',
    'MINI': 'Mini',
    'LAND ROVER': 'Land Rover',
    'JAGUAR': 'Jaguar',
    'VOLVO': 'Volvo',
    'SUZUKI': 'Suzuki',
    'DACIA': 'Dacia',
    'TESLA': 'Tesla',
    'MG': 'MG',
    'FIAT': 'Fiat',
    'SUBARU': 'Subaru',
    'MITSUBISHI': 'Mitsubishi',
    'LEXUS': 'Lexus',
    'PORSCHE': 'Porsche',
    'DS': 'DS',
    'JEEP': 'Jeep',
    'CUPRA': 'Cupra',
    'ALFA ROMEO': 'Alfa Romeo',
    'SMART': 'Smart',
    'RANGE ROVER': 'Range Rover',
}

TRACKED_MAKES = set(MAKE_MAP.keys())

# ── Model normalisation (DVSA names → app names) ───────────────────────────────
# DVSA often uses abbreviated or different spellings. Map the most common ones.
MODEL_MAP = {
    # Mazda (DVSA sometimes prefixes model with make, e.g. "MAZDA 3" → just "3")
    'MAZDA 2': '2', 'MAZDA2': '2',
    'MAZDA 3': '3', 'MAZDA3': '3',
    'MAZDA 6': '6', 'MAZDA6': '6',
    # Ford
    'FIESTA': 'Fiesta', 'FOCUS': 'Focus', 'PUMA': 'Puma', 'KUGA': 'Kuga',
    'MONDEO': 'Mondeo', 'GALAXY': 'Galaxy', 'S-MAX': 'S-Max', 'ECOSPORT': 'EcoSport',
    'RANGER': 'Ranger', 'MUSTANG': 'Mustang',
    # Vauxhall
    'CORSA': 'Corsa', 'ASTRA': 'Astra', 'MOKKA': 'Mokka', 'INSIGNIA': 'Insignia',
    'CROSSLAND': 'Crossland', 'CROSSLAND X': 'Crossland', 'GRANDLAND': 'Grandland',
    'GRANDLAND X': 'Grandland',
    # Volkswagen
    'GOLF': 'Golf', 'POLO': 'Polo', 'PASSAT': 'Passat', 'TIGUAN': 'Tiguan',
    'T-ROC': 'T-Roc', 'T-CROSS': 'T-Cross', 'UP': 'Up!', 'UP!': 'Up!',
    'TOUAREG': 'Touareg', 'ARTEON': 'Arteon', 'TOURAN': 'Touran',
    # BMW
    '1 SERIES': '1 Series', '2 SERIES': '2 Series', '3 SERIES': '3 Series',
    '4 SERIES': '4 Series', '5 SERIES': '5 Series', '7 SERIES': '7 Series',
    '8 SERIES': '8 Series', 'X1': 'X1', 'X2': 'X2', 'X3': 'X3',
    'X4': 'X4', 'X5': 'X5', 'X6': 'X6', 'X7': 'X7', 'Z4': 'Z4',
    'I3': 'i3', 'I4': 'i4',
    # Audi
    'A1': 'A1', 'A3': 'A3', 'A4': 'A4', 'A5': 'A5', 'A6': 'A6',
    'A7': 'A7', 'A8': 'A8', 'Q2': 'Q2', 'Q3': 'Q3', 'Q5': 'Q5',
    'Q7': 'Q7', 'Q8': 'Q8', 'TT': 'TT',
    # Toyota
    'YARIS': 'Yaris', 'COROLLA': 'Corolla', 'AYGO': 'Aygo', 'C-HR': 'C-HR',
    'RAV4': 'RAV4', 'RAV 4': 'RAV4', 'PRIUS': 'Prius', 'LAND CRUISER': 'Land Cruiser',
    'YARIS CROSS': 'Yaris Cross',
    # Honda
    'CIVIC': 'Civic', 'JAZZ': 'Jazz', 'CR-V': 'CR-V', 'HR-V': 'HR-V',
    # Nissan
    'QASHQAI': 'Qashqai', 'JUKE': 'Juke', 'MICRA': 'Micra', 'LEAF': 'Leaf',
    'X-TRAIL': 'X-Trail',
    # Mercedes-Benz
    'A CLASS': 'A-Class', 'A-CLASS': 'A-Class',
    'B CLASS': 'B-Class', 'B-CLASS': 'B-Class',
    'C CLASS': 'C-Class', 'C-CLASS': 'C-Class',
    'E CLASS': 'E-Class', 'E-CLASS': 'E-Class',
    'S CLASS': 'S-Class', 'S-CLASS': 'S-Class',
    'GLA': 'GLA', 'GLB': 'GLB', 'GLC': 'GLC', 'GLE': 'GLE', 'GLS': 'GLS',
    'CLA': 'CLA', 'CLS': 'CLS', 'SL': 'SL',
    # Renault
    'CLIO': 'Clio', 'CAPTUR': 'Captur', 'MEGANE': 'Megane',
    'KADJAR': 'Kadjar', 'ZOE': 'Zoe',
    # Peugeot
    '208': '208', '2008': '2008', '308': '308', '3008': '3008',
    '408': '408', '508': '508', '5008': '5008',
    # Citroen
    'C1': 'C1', 'C3': 'C3', 'C4': 'C4', 'C5': 'C5',
    'C3 AIRCROSS': 'C3 Aircross', 'C4 CACTUS': 'C4 Cactus',
    'C4 PICASSO': 'C4 Picasso', 'C5 AIRCROSS': 'C5 Aircross',
    # Mazda (bare number models: DVSA make=MAZDA, model=3 → key "mazda 3")
    '2': '2', '3': '3', '6': '6',
    'CX-3': 'CX-3', 'CX-5': 'CX-5', 'CX-30': 'CX-30', 'MX-5': 'MX-5',
    # Hyundai
    'I10': 'i10', 'I20': 'i20', 'I30': 'i30', 'I40': 'i40',
    'KONA': 'Kona', 'TUCSON': 'Tucson', 'SANTA FE': 'Santa Fe',
    'IONIQ': 'IONIQ', 'IONIQ 5': 'IONIQ 5',
    # Kia
    'CEED': 'Ceed', "CEE'D": 'Ceed', 'PICANTO': 'Picanto', 'RIO': 'Rio',
    'SPORTAGE': 'Sportage', 'NIRO': 'Niro', 'SORENTO': 'Sorento', 'SOUL': 'Soul',
    'STONIC': 'Stonic', 'XCEED': 'XCeed',
    # Skoda
    'FABIA': 'Fabia', 'OCTAVIA': 'Octavia', 'SUPERB': 'Superb',
    'KAMIQ': 'Kamiq', 'KAROQ': 'Karoq', 'KODIAQ': 'Kodiaq',
    # Seat
    'IBIZA': 'Ibiza', 'LEON': 'Leon', 'ARONA': 'Arona', 'ATECA': 'Ateca',
    'TARRACO': 'Tarraco',
    # Mini
    'HATCH': 'Hatch', 'COUNTRYMAN': 'Countryman', 'CLUBMAN': 'Clubman',
    'CONVERTIBLE': 'Convertible',
    # Land Rover (non-Range-Rover models)
    'DEFENDER': 'Defender', 'DISCOVERY': 'Discovery',
    'DISCOVERY SPORT': 'Discovery Sport', 'FREELANDER': 'Freelander',
    # Range Rover models – keep full "Range Rover X" name so build_output key = "range rover evoque"
    'RANGE ROVER EVOQUE': 'Range Rover Evoque',
    'RANGE ROVER SPORT': 'Range Rover Sport',
    'RANGE ROVER VELAR': 'Range Rover Velar',
    'RANGE ROVER': 'Range Rover',
    'R ROVER EVOQUE': 'Range Rover Evoque',
    # Volvo
    'XC40': 'XC40', 'XC60': 'XC60', 'XC90': 'XC90',
    'V40': 'V40', 'V60': 'V60', 'V90': 'V90',
    'S60': 'S60', 'S90': 'S90', 'C40': 'C40',
    # Suzuki
    'SWIFT': 'Swift', 'VITARA': 'Vitara', 'JIMNY': 'Jimny',
    'IGNIS': 'Ignis', 'S-CROSS': 'S-Cross',
    # Dacia
    'SANDERO': 'Sandero', 'DUSTER': 'Duster', 'JOGGER': 'Jogger',
    # Tesla
    'MODEL 3': 'Model 3', 'MODEL S': 'Model S',
    'MODEL X': 'Model X', 'MODEL Y': 'Model Y',
    # Lexus
    'CT': 'CT', 'CT 200H': 'CT', 'IS': 'IS', 'NX': 'NX', 'RX': 'RX',
    'UX': 'UX', 'ES': 'ES',
    # Fiat
    '500': '500', '500X': '500X', 'TIPO': 'Tipo', 'PANDA': 'Panda',
    # Jaguar
    'F-PACE': 'F-Pace', 'E-PACE': 'E-Pace', 'I-PACE': 'I-Pace',
    'XE': 'XE', 'XF': 'XF', 'F-TYPE': 'F-Type',
    # MG
    'ZS': 'ZS', 'HS': 'HS', 'MG3': 'MG3', 'MG4': 'MG4',
    # Alfa Romeo
    'GIULIA': 'Giulia', 'STELVIO': 'Stelvio', 'GIULIETTA': 'Giulietta',
    # Smart
    'FORTWO': 'ForTwo', 'FORFOUR': 'ForFour',
}


def normalize_make(dvsa_make: str):
    return MAKE_MAP.get(dvsa_make.upper().strip())


MERCEDES_LETTER_MAP = {
    'A': 'A-Class', 'B': 'B-Class', 'C': 'C-Class', 'E': 'E-Class',
    'G': 'G-Class', 'M': 'M-Class', 'R': 'R-Class', 'S': 'S-Class',
    'V': 'V-Class', 'X': 'X-Class',
}


def normalize_model(dvsa_make: str, dvsa_model: str) -> str:
    model_up = dvsa_model.upper().strip()

    # Strip make prefix if DVSA prefixed the model with the make name
    # e.g. MAZDA model "MAZDA 3" → "3", then look up in MODEL_MAP
    make_prefix = dvsa_make.upper().strip() + ' '
    if model_up.startswith(make_prefix):
        model_up = model_up[len(make_prefix):]

    # Mercedes-Benz single-letter models: "C" → "C-Class", "E" → "E-Class", etc.
    if dvsa_make in ('MERCEDES-BENZ', 'MERCEDES') and model_up in MERCEDES_LETTER_MAP:
        return MERCEDES_LETTER_MAP[model_up]

    if model_up in MODEL_MAP:
        return MODEL_MAP[model_up]
    return model_up.title()


def year_from_first_use(first_use_date: str):
    if not first_use_date or len(first_use_date) < 4:
        return None
    year = first_use_date[:4]
    if year.isdigit() and 2000 <= int(year) <= 2025:
        return year
    return None


# ── Processing ─────────────────────────────────────────────────────────────────

def process_with_pandas(csv_files: list, min_tests: int):
    print(f"Processing {len(csv_files)} file(s) with pandas...\n")
    results = defaultdict(lambda: {'pass': 0, 'total': 0})
    total_records = 0

    # Determine which columns exist (column names vary slightly across years)
    NEEDED = {'make', 'model', 'first_use_date', 'test_result', 'test_type'}

    for csv_file in csv_files:
        print(f"  → {csv_file.name}")
        try:
            # Peek at header to detect delimiter and available columns
            with open(csv_file, 'r', encoding='utf-8', errors='replace') as fh:
                first_line = fh.readline()
            sep = '|' if '|' in first_line else ','

            header_df = pd.read_csv(csv_file, nrows=0, dtype=str, sep=sep)
            use_cols = [c for c in header_df.columns if c.lower() in NEEDED]

            if not use_cols:
                print(f"     Skipping: could not find expected columns. Found: {list(header_df.columns)}")
                continue

            file_records = 0
            for chunk in pd.read_csv(csv_file, chunksize=500_000, usecols=use_cols, dtype=str, low_memory=False, sep=sep):
                # Normalise column names
                chunk.columns = chunk.columns.str.lower()

                # Filter: normal tests only
                if 'test_type' in chunk.columns:
                    chunk = chunk[chunk['test_type'].str.upper().str.strip() == 'NT']

                if chunk.empty:
                    continue

                # Filter to tracked makes
                chunk['_make_up'] = chunk['make'].str.upper().str.strip()
                chunk = chunk[chunk['_make_up'].isin(TRACKED_MAKES)]

                if chunk.empty:
                    continue

                chunk['_norm_make'] = chunk['_make_up'].map(MAKE_MAP)
                chunk['_norm_model'] = chunk.apply(
                    lambda r: normalize_model(r['_make_up'], str(r.get('model', ''))), axis=1
                )
                chunk['_year'] = chunk['first_use_date'].apply(year_from_first_use)
                chunk = chunk.dropna(subset=['_year', '_norm_make', '_norm_model'])
                chunk['_passed'] = (chunk['test_result'].str.upper().str.strip() == 'P').astype(int)

                grouped = chunk.groupby(['_norm_make', '_norm_model', '_year'])['_passed'].agg(['sum', 'count'])
                for (make, model, year), row in grouped.iterrows():
                    results[(make, model, year)]['pass'] += int(row['sum'])
                    results[(make, model, year)]['total'] += int(row['count'])

                file_records += len(chunk)
                total_records += len(chunk)

            print(f"     {file_records:,} matching records")

        except Exception as exc:
            print(f"     ERROR: {exc}")

    return results, total_records


def process_with_csv_reader(csv_files: list, min_tests: int):
    print(f"Processing {len(csv_files)} file(s) with stdlib csv (slow)...\n")
    results = defaultdict(lambda: {'pass': 0, 'total': 0})
    total_records = 0

    for csv_file in csv_files:
        print(f"  → {csv_file.name}")
        file_records = 0
        try:
            with open(csv_file, 'r', encoding='utf-8', errors='replace') as f:
                reader = csv.DictReader(f)
                # Normalise keys
                fieldnames = [k.lower().strip() for k in (reader.fieldnames or [])]

                for raw_row in reader:
                    row = {k.lower().strip(): v for k, v in raw_row.items()}

                    if row.get('test_type', '').upper().strip() != 'NT':
                        continue

                    dvsa_make = row.get('make', '').upper().strip()
                    if dvsa_make not in TRACKED_MAKES:
                        continue

                    norm_make = MAKE_MAP[dvsa_make]
                    norm_model = normalize_model(dvsa_make, row.get('model', ''))
                    year = year_from_first_use(row.get('first_use_date', ''))
                    if not year or not norm_model:
                        continue

                    passed = 1 if row.get('test_result', '').upper().strip() == 'P' else 0
                    results[(norm_make, norm_model, year)]['pass'] += passed
                    results[(norm_make, norm_model, year)]['total'] += 1
                    file_records += 1
                    total_records += 1

                    if total_records % 1_000_000 == 0:
                        print(f"     ... {total_records:,} records processed")

            print(f"     {file_records:,} matching records")

        except Exception as exc:
            print(f"     ERROR: {exc}")

    return results, total_records


def build_output(results: dict, min_tests: int) -> dict:
    """Convert aggregated counters to nested {make+model: {year: {passRate, totalTests}}}."""
    output = {}
    skipped = 0

    for (make, model, year), counts in results.items():
        total = counts['total']
        if total < min_tests:
            skipped += 1
            continue

        pass_rate = round((counts['pass'] / total) * 100, 1)

        # Build key: "ford fiesta" style
        make_lower = make.lower()
        model_lower = model.lower()

        # Range Rover models live under Land Rover in DVSA but the app treats
        # "Range Rover Evoque", "Range Rover Sport" etc. as separate make "Range Rover"
        if make_lower == 'land rover' and model_lower.startswith('range rover'):
            key = model_lower  # e.g. "range rover evoque", "range rover sport"
        else:
            # Guard against double-make prefix e.g. "mazda mazda 3" → "mazda 3"
            if model_lower.startswith(make_lower + ' '):
                model_lower = model_lower[len(make_lower) + 1:]
            key = f"{make_lower} {model_lower}"

        if key not in output:
            output[key] = {}

        output[key][year] = {
            'passRate': pass_rate,
            'totalTests': total,
            'sampleSize': 'large' if total > 10_000 else ('medium' if total > 1_000 else 'small'),
        }

    print(f"Skipped {skipped:,} make/model/year groups with fewer than {min_tests} tests.")
    return output


# ── Entry point ────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(
        description='Generate motPassRates.json from DVSA bulk MOT data',
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog=__doc__
    )
    parser.add_argument('--data-dir', required=True,
                        help='Folder containing unzipped DVSA CSV files')
    parser.add_argument('--output', default='../data/motPassRates.json',
                        help='Output path for motPassRates.json (default: ../data/motPassRates.json)')
    parser.add_argument('--min-tests', type=int, default=100,
                        help='Min tests per model/year to include (default: 100)')
    args = parser.parse_args()

    data_dir = Path(args.data_dir)
    if not data_dir.exists():
        print(f"Error: directory not found: {data_dir}")
        sys.exit(1)

    csv_files = sorted(data_dir.glob('*.csv')) + sorted(data_dir.glob('*.CSV'))
    if not csv_files:
        print(f"No CSV files found in {data_dir}")
        print("Download from: https://data.gov.uk/dataset/e3939ef8-30c7-4ca8-9c7c-ad9475cc9b2e")
        sys.exit(1)

    print(f"Found {len(csv_files)} CSV file(s)")
    print(f"Tracking {len(TRACKED_MAKES)} makes | min {args.min_tests} tests per group\n")

    if HAS_PANDAS:
        results, total = process_with_pandas(csv_files, args.min_tests)
    else:
        results, total = process_with_csv_reader(csv_files, args.min_tests)

    print(f"\nTotal matching records processed : {total:,}")
    print(f"Unique make/model/year groups    : {len(results):,}")

    output_data = build_output(results, args.min_tests)
    print(f"Groups with sufficient data      : {len(output_data):,}")

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    payload = {
        'generatedAt': datetime.now().isoformat(),
        'source': 'DVSA Anonymised MOT Tests and Results — data.gov.uk',
        'datasetUrl': 'https://data.gov.uk/dataset/e3939ef8-30c7-4ca8-9c7c-ad9475cc9b2e',
        'totalRecordsProcessed': total,
        'minimumTestsRequired': args.min_tests,
        'note': 'Pass rates calculated from normal MOT tests (test_type=NT) only. Retests excluded.',
        'data': output_data,
    }

    with open(output_path, 'w') as f:
        json.dump(payload, f, indent=2)

    size_kb = output_path.stat().st_size / 1024
    print(f"\nWritten to : {output_path}  ({size_kb:.0f} KB)")

    # Quick sanity sample
    sample = list(output_data.items())[:3]
    print("\nSample output:")
    for model_key, years in sample:
        for year in sorted(years.keys())[-2:]:
            d = years[year]
            print(f"  {model_key} ({year}): {d['passRate']}% pass  ({d['totalTests']:,} tests)")


if __name__ == '__main__':
    main()
