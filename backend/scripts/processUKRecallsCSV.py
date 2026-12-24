#!/usr/bin/env python3
"""
processUKRecallsCSV.py — Convert DVSA RecallsFile.csv to ukRecallData.json

Indexes recalls by build year so lookups return only recalls that affect
a specific year's vehicles (e.g. 2021 Corolla only sees 2021-era recalls).

Output structure:
  {
    "toyota corolla": {
      "2021": { "recalls": 2, "vehiclesAffected": 50816, "topConcerns": [...], ... },
      "2019": { ... }
    },
    ...
  }

Usage:
  python3 scripts/processUKRecallsCSV.py \
    --input  /tmp/recalls-csv/RecallsFile.csv \
    --output data/ukRecallData.json
"""

import argparse
import csv
import json
import re
from collections import defaultdict
from datetime import datetime
from pathlib import Path


# ── Launch-year gating ────────────────────────────────────────────────────────
# Reject per-year entries that predate the model's UK launch. Fixes cross-
# family contamination where, e.g., a multi-model Lexus/Toyota batch recall
# with build window 2019-2025 gets attributed to the Lexus RZ even though
# RZ didn't exist until 2023. Same for Mercedes EQC inheriting 2016-2018
# E-Class-era eCall recalls.
PRE_LAUNCH_TOLERANCE = 1   # DVSA sometimes logs pre-production test vehicles


def load_launch_years(gen_path):
    """Returns { 'mercedes eqc': 2019, ... } from carGenerations.json."""
    if not gen_path.exists():
        return {}
    with open(gen_path) as f:
        data = json.load(f)
    launch = {}
    for display_name, gens in data.items():
        starts = [g['startYear'] for g in gens if g.get('startYear')]
        if starts:
            launch[display_name.lower()] = min(starts)
    return launch

# ── Make normalisation (same as before) ──────────────────────────────────────

MAKE_OVERRIDES = {
    'MERCEDES-BENZ CARS UK LTD':  'mercedes',
    'MERCEDES BENZ UK LIMITED':   'mercedes',
    'MERCEDES-BENZ VANS UK LTD':  'mercedes',
    'MERCEDES-BENZ':              'mercedes',
    'MERCEDES BENZ':              'mercedes',
    'MERCEDES':                   'mercedes',
    'VW':                         'volkswagen',
    'VOLKSWAGEN':                 'volkswagen',
    'TOYOTA (GB) PLC':            'toyota',
    'TOYOTA GB':                  'toyota',
    'TOYOTA':                     'toyota',
    'HONDA MOTOR CO':             'honda',
    'HONDA (UK)':                 'honda',
    'HONDA':                      'honda',
    'NISSAN MOTOR (GB) LIMITED':  'nissan',
    'Nissan Motor (GB) Limited':  'nissan',
    'NISSAN':                     'nissan',
    'HYUNDAI':                    'hyundai',
    'HYUNDAI MOTOR UK LTD':       'hyundai',
    'KIA':                        'kia',
    'KIA MOTORS (UK) LIMITED':    'kia',
    'FIAT CHRYSLER AUTOMOBILES  UK LTD': 'fiat',
    'FIAT CHRYSLER AUTOMOBILES UK LTD':  'fiat',
    'STELLANTIS UK LIMITED':      'stellantis',
    'VAUXHALL':                   'vauxhall',
    'PEUGEOT':                    'peugeot',
    'CITROEN':                    'citroen',
    'DS AUTOMOBILES':             'ds',
    'FIAT':                       'fiat',
    'ALFA ROMEO':                 'alfa romeo',
    'ALFA ROMEO UK LTD':          'alfa romeo',
    'JEEP UK LTD':                'jeep',
    'JEEP':                       'jeep',
    'LAND ROVER':                 'land rover',
    'JAGUAR LAND ROVER LIMITED':  'jaguar land rover',
    'JAGUAR':                     'jaguar',
    'FORD':                       'ford',
    'BMW':                        'bmw',
    'AUDI':                       'audi',
    'RENAULT':                    'renault',
    'VOLVO CAR':                  'volvo',
    'VOLVO CAR UK LIMITED':       'volvo',
    'MAZDA':                      'mazda',
    'MAZDA MOTORS UK LIMITED':    'mazda',
    'MITSUBISHI':                 'mitsubishi',
    'MITSUBISHI MOTORS UK LTD':   'mitsubishi',
    'SUBARU':                     'subaru',
    'SEAT':                       'seat',
    'SKODA':                      'skoda',
    'SKODA AUTO A.S':             'skoda',
    'LEXUS':                      'lexus',
    'SUZUKI':                     'suzuki',
    'SUZUKI GB':                  'suzuki',
    'DACIA':                      'dacia',
    'TESLA':                      'tesla',
    'PORSCHE':                    'porsche',
    'MASERATI':                   'maserati',
    'BENTLEY':                    'bentley',
    'ROLLS-ROYCE':                'rolls-royce',
    'ROLLS ROYCE':                'rolls-royce',
    'ASTON MARTIN':               'aston martin',
    'FERRARI':                    'ferrari',
    'LAMBORGHINI':                'lamborghini',
    'MCLAREN':                    'mclaren',
    'McLAREN AUTOMOTIVE LIMITED': 'mclaren',
    'GENESIS':                    'genesis',
    'GENESIS MOTOR UK':           'genesis',
    'BYD':                        'byd',
    'MG MOTOR UK LIMITED':        'mg',
    'MG MOTOR':                   'mg',
    'MG ROVER':                   'mg',
    'MG':                         'mg',
    'SMART':                      'smart',
    'Smart UK Automotive Ltd':    'smart',
    'MINI':                       'mini',
    'OPEL':                       'opel',
    'POLESTAR AUTOMOTIVE':        'polestar',
    'Infiniti GB':                'infiniti',
    'INFINITI':                   'infiniti',
    'CUPRA':                      'cupra',
    'Cupra':                      'cupra',
    'SSANGYONG':                  'ssangyong',
    'LOTUS':                      'lotus',
    'ALPINA':                     'alpina',
    'INEOS':                      'ineos',
}

SKIP_RE = re.compile(
    r'motorcycle|motorrad|yamaha|triumph|ducati|kawasaki|harley|'
    r'honda motorcycles|suzuki motorcycles|ktm|'
    r'volvo trucks|volvo bus|scania|man truck|man bus|daf trucks|daf bus|'
    r'renault trucks|iveco|daimler truck|daimler bus|'
    r'isuzu truck|mitsubishi truck|mercedes.benz bus|mercedes benz bus|'
    r'wrightbus|optare|plaxton|alexander dennis|'
    r'polaris|caterpillar|jcb|komatsu|liebherr|'
    r'erwin hymer|swift group|bailey|caravan|motorhome|'
    r'trigano|elddis|hymer',
    re.I
)


def should_skip(raw_make):
    return bool(SKIP_RE.search(raw_make))


def norm_make(raw):
    raw = raw.strip()
    if raw in MAKE_OVERRIDES:
        return MAKE_OVERRIDES[raw]
    upper = raw.upper()
    for k, v in MAKE_OVERRIDES.items():
        if k.upper() == upper:
            return v
    cleaned = re.sub(
        r'\s*(UK LTD|UK LIMITED|LTD|LIMITED|PLC|\(GB\)|MOTOR CO|MOTORS|CARS|VANS|AUTO)\s*$',
        '', raw, flags=re.I
    ).strip()
    for k, v in MAKE_OVERRIDES.items():
        if k.upper() == cleaned.upper():
            return v
    return cleaned.lower() if cleaned else raw.lower()


def norm_model(raw_make, raw_model):
    m = raw_model.strip().lower()
    mk = norm_make(raw_make)
    if m.startswith(mk + ' '):
        m = m[len(mk) + 1:]
    # MG uses concatenated codes: MGZS → zs, MG3 → 3, MG4 → 4, MG5EV → 5ev
    if mk == 'mg' and m.startswith('mg') and not m.startswith('mg '):
        m = m[2:].strip()
    return m.strip()


CAT_RE = {
    'fire':         re.compile(r'\bfire\b|ignit|flammable|burn', re.I),
    'structural':   re.compile(r'brake|suspension|corros|rust|steering|bearing|axle|subframe|shock|spring|chassis|frame', re.I),
    'engine':       re.compile(r'engine|exhaust|fuel|oil\b|coolant|emission|head gasket|timing|turbo|overheating|stall', re.I),
    'electronics':  re.compile(r'\blight\b|lamp|ecu|warning|abs\b|sensor|horn|battery|electrical|wiring|airbag|software', re.I),
    'consumables':  re.compile(r'tyre|tire|wiper|windscreen|mirror|seat belt|seatbelt|bulb', re.I),
}


def categorise(text):
    for cat, pat in CAT_RE.items():
        if pat.search(text):
            return cat
    return 'other'


def parse_date(s):
    try:
        return datetime.strptime(s.strip(), '%d/%m/%Y')
    except Exception:
        return None


def year_range(build_start, build_end, launch_date):
    """
    Return (start_year, end_year) for the build window.
    Falls back to launch_date year ±2 if both build dates absent.
    Returns (None, None) if no date info at all.
    """
    bs = parse_date(build_start)
    be = parse_date(build_end)
    ld = parse_date(launch_date)

    if bs and be:
        return bs.year, be.year
    if bs:
        # No end date — recall covers from build start onward (up to launch + 1 year)
        end = ld.year + 1 if ld else bs.year
        return bs.year, max(bs.year, end)
    if be:
        return max(1990, be.year - 10), be.year
    if ld:
        # No build dates at all: use launch year as a rough indicator
        # (assume vehicles built in the 5 years before launch are affected)
        return ld.year - 5, ld.year
    return None, None


# ── Main ──────────────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--input',  default='/tmp/recalls-csv/RecallsFile.csv')
    parser.add_argument('--output', default='../data/ukRecallData.json')
    parser.add_argument('--generations', default='../../data/carGenerations.json',
                        help='Path to carGenerations.json for launch-year gating')
    args = parser.parse_args()

    input_path = Path(args.input)
    if not input_path.exists():
        print(f'Error: {input_path} not found')
        return

    gen_path = Path(args.generations)
    launch_years = load_launch_years(gen_path)
    print(f'Loaded launch years for {len(launch_years)} models')

    # model_key → year → { recalls_set, vehicles_by_recall, concerns, categories, latest_date }
    # Vehicle counts tracked as a dict keyed by recall_number so the same
    # recall can't be counted twice in a single year if the CSV has duplicate
    # rows (e.g. one recall filed separately against multiple model variants).
    agg = defaultdict(lambda: defaultdict(lambda: {
        'recalls_set':        set(),
        'vehicles_by_recall': {},
        'concerns':           [],
        'categories':         defaultdict(int),
        'latest_dt':          None,
    }))

    total_rows = 0
    skipped = 0

    with open(input_path, newline='', encoding='utf-8-sig', errors='replace') as f:
        reader = csv.DictReader(f)
        for row in reader:
            total_rows += 1
            raw_make  = row.get('Make',  '').strip()
            raw_model = row.get('Model', '').strip()
            recall_num = row.get('Recalls Number', '').strip()
            concern   = row.get('Concern', '').strip()
            defect    = row.get('Defect', '').strip()
            launch_str  = row.get('Launch Date', '').strip()
            build_start = row.get('Build Start', '').strip()
            build_end   = row.get('Build End', '').strip()
            vehicles_str = row.get('Vehicle Numbers', '').strip()

            if not raw_make or not raw_model:
                continue
            if should_skip(raw_make):
                skipped += 1
                continue

            mk = norm_make(raw_make)
            mo = norm_model(raw_make, raw_model)
            key = f'{mk} {mo}'.strip()

            yr_start, yr_end = year_range(build_start, build_end, launch_str)
            if yr_start is None:
                continue

            # Clamp to sensible car years
            yr_start = max(yr_start, 1990)
            yr_end   = min(yr_end,   2026)

            try:
                vehicles = int(vehicles_str.replace(',', ''))
            except (ValueError, AttributeError):
                vehicles = 0

            ld = parse_date(launch_str)
            cat = categorise(defect or concern)

            # Launch-year gate — skip entries before the model existed.
            model_launch = launch_years.get(key)
            cutoff = (model_launch - PRE_LAUNCH_TOLERANCE) if model_launch else None

            for yr in range(yr_start, yr_end + 1):
                if cutoff is not None and yr < cutoff:
                    continue
                b = agg[key][str(yr)]
                if recall_num:
                    b['recalls_set'].add(recall_num)
                    # Dedup by recall_number — same recall's vehicle count
                    # can't contribute twice even if the CSV has it filed
                    # under multiple rows for this model.
                    b['vehicles_by_recall'][recall_num] = vehicles
                if concern:
                    b['concerns'].append(concern)
                b['categories'][cat] += 1
                if ld and (b['latest_dt'] is None or ld > b['latest_dt']):
                    b['latest_dt'] = ld

    print(f'Processed {total_rows} rows, skipped {skipped} non-car rows')
    print(f'Unique models: {len(agg)}')

    # Build output
    out = {}
    for key, years in agg.items():
        year_out = {}
        for yr, b in years.items():
            rc = len(b['recalls_set'])
            if rc == 0:
                continue

            total_cat = sum(b['categories'].values())
            top_cats  = sorted(b['categories'].items(), key=lambda x: -x[1])

            unique_concerns = []
            seen = set()
            for c in b['concerns']:
                c_short = c[:120]
                if c_short not in seen:
                    seen.add(c_short)
                    unique_concerns.append(c_short)
                if len(unique_concerns) >= 3:
                    break

            entry = {
                'recalls':          rc,
                'vehiclesAffected': sum(b['vehicles_by_recall'].values()),
                'latestRecall':     b['latest_dt'].strftime('%Y-%m-%d') if b['latest_dt'] else None,
            }
            if top_cats:
                entry['topCategory'] = top_cats[0][0]
                entry['categoryBreakdown'] = {
                    cat: round(cnt / total_cat * 100, 1)
                    for cat, cnt in top_cats
                }
            if unique_concerns:
                entry['topConcerns'] = unique_concerns

            year_out[yr] = entry

        if year_out:
            out[key] = year_out

    # Stats
    total_entries = sum(len(y) for y in out.values())
    print(f'Output: {len(out)} models, {total_entries} model-year entries')

    # Sample output
    print('\nSample — Toyota Corolla by year:')
    if 'toyota corolla' in out:
        for yr in sorted(out['toyota corolla'])[-6:]:
            e = out['toyota corolla'][yr]
            print(f'  {yr}: {e["recalls"]} recalls, {e["vehiclesAffected"]:,} vehicles, top={e.get("topCategory","?")}')
            if e.get('topConcerns'):
                print(f'       → {e["topConcerns"][0][:80]}')

    print('\nSample — BMW 3 Series by year (recent):')
    if 'bmw 3 series' in out:
        for yr in sorted(out['bmw 3 series'])[-6:]:
            e = out['bmw 3 series'][yr]
            print(f'  {yr}: {e["recalls"]} recalls, {e.get("topCategory","?")}')

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    payload = {
        'generatedAt': datetime.utcnow().isoformat() + 'Z',
        'source':      'DVSA Vehicle Recalls Bulk CSV (check-vehicle-recalls.service.gov.uk)',
        'note':        'Indexed by build year — query with the car\'s manufacture year for relevant recalls only',
        'totalModels': len(out),
        'data': out,
    }

    with open(output_path, 'w') as f:
        json.dump(payload, f, separators=(',', ':'))

    size_kb = output_path.stat().st_size / 1024
    print(f'\nWritten: {output_path} ({size_kb:.0f} KB)')


if __name__ == '__main__':
    main()
