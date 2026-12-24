#!/usr/bin/env python3
"""
processDVSADataV2.py — DVSA MOT Trade API bulk/delta processor
Reads NDJSON .json.gz files (inside .zip) from the trade API download,
aggregates per model/year, and writes motPassRates.json.

Usage:
  python3 processDVSADataV2.py \
    --data-dir ~/Downloads/dvsa-mot-data \
    --output   data/motPassRates.json

No external dependencies required (stdlib only).
"""

import argparse
import gzip
import json
import os
import random
import re
import sys
import zipfile
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from statistics import median

# ── Weighted merge of two model/year entries ──────────────────────────────────

def merge_entry(existing, new_e):
    """Merge two motPassRates entries using totalTests as weights."""
    et = existing.get('totalTests', 0)
    nt = new_e.get('totalTests', 0)
    total = et + nt
    if total == 0:
        return existing

    merged = {
        'passRate':   round((existing['passRate'] * et + new_e['passRate'] * nt) / total, 1),
        'totalTests': total,
        'sampleSize': existing.get('sampleSize', 0) + new_e.get('sampleSize', 0),
    }

    # Advisory rate — weighted average
    if 'advisoryRate' in existing or 'advisoryRate' in new_e:
        merged['advisoryRate'] = round(
            (existing.get('advisoryRate', 0) * et + new_e.get('advisoryRate', 0) * nt) / total, 1)

    # Median mileage — weighted average (approximate but close enough)
    if 'medianMileage' in existing or 'medianMileage' in new_e:
        merged['medianMileage'] = int(
            (existing.get('medianMileage', 0) * et + new_e.get('medianMileage', 0) * nt) / total)

    # Failure breakdown — weight by failed test count
    ef = existing.get('failedTests', round(et * (1 - existing['passRate'] / 100)))
    nf = new_e.get('failedTests',   round(nt * (1 - new_e['passRate']   / 100)))
    total_failed = ef + nf
    if total_failed > 0:
        merged['failedTests'] = total_failed
        ebd = existing.get('failureBreakdown', {})
        nbd = new_e.get('failureBreakdown', {})
        if ebd or nbd:
            cats = set(ebd) | set(nbd)
            merged['failureBreakdown'] = {
                cat: round((ebd.get(cat, 0) * ef + nbd.get(cat, 0) * nf) / total_failed, 1)
                for cat in cats
            }

    return merged

# ── Failure / advisory categorisation ────────────────────────────────────────

RE_STRUCTURAL  = re.compile(r'brake|suspension|corros|rust|steering|bearing|axle|subframe|shock|spring', re.I)
RE_ENGINE      = re.compile(r'engine|exhaust|fuel|oil\b|coolant|emission|head gasket|timing|turbo', re.I)
RE_ELECTRONICS = re.compile(r'\blight\b|lamp|ecu|warning|abs\b|sensor|horn|battery|electrical|wiring', re.I)
RE_CONSUMABLES = re.compile(r'tyre|tire|wiper|windscreen|mirror|seat belt|seatbelt|bulb', re.I)


def categorise(text):
    if not text:
        return None
    if RE_STRUCTURAL.search(text):  return 'structural'
    if RE_ENGINE.search(text):      return 'engine'
    if RE_ELECTRONICS.search(text): return 'electronics'
    if RE_CONSUMABLES.search(text): return 'consumables'
    return None


# ── Make/model normalisation ──────────────────────────────────────────────────

MAKE_NORM = {
    'MERCEDES-BENZ': 'mercedes', 'MERCEDES': 'mercedes',
    'LAND ROVER': 'land rover', 'ALFA ROMEO': 'alfa romeo',
}
MERCEDES_CLASS = {'A': 'a-class', 'B': 'b-class', 'C': 'c-class',
                  'E': 'e-class', 'S': 's-class', 'G': 'g-class'}


def norm_make(raw):
    u = raw.upper().strip()
    return MAKE_NORM.get(u, u.lower())


def norm_model(raw_make, raw_model):
    make_u = raw_make.upper().strip()
    m = raw_model.strip()
    # Strip redundant make prefix (e.g. "FORD FIESTA" → "FIESTA")
    make_prefix = make_u + ' '
    if m.upper().startswith(make_prefix):
        m = m[len(make_prefix):]
    # Mercedes single-letter → class name
    if make_u in ('MERCEDES-BENZ', 'MERCEDES') and m.upper() in MERCEDES_CLASS:
        return MERCEDES_CLASS[m.upper()]
    return m.lower().strip()


def model_key(raw_make, raw_model):
    mk = norm_make(raw_make)
    mo = norm_model(raw_make, raw_model)
    # Land Rover Range Rover variants → keep as "range rover ..."
    if mk == 'land rover' and mo.startswith('range rover'):
        return mo
    if mo.startswith(mk + ' '):
        mo = mo[len(mk) + 1:]
    return f'{mk} {mo}'.strip()


def year_of(record):
    for field in ('firstUsedDate', 'registrationDate', 'manufactureDate'):
        val = record.get(field)
        if val and len(str(val)) >= 4:
            y = str(val)[:4]
            if y.isdigit() and 2000 <= int(y) <= 2026:
                return y
    return None


# ── Per-bucket accumulator ────────────────────────────────────────────────────

MILEAGE_RESERVOIR = 5_000   # max mileage samples per bucket (reservoir sampling)


def new_bucket():
    return {
        'passed': 0,
        'failed': 0,
        'vrm_count': 0,          # unique VRM proxy (we count, not store)
        'total_tests': 0,        # valid (PASSED|FAILED) tests
        'adv_tests': 0,          # tests with ≥1 ADVISORY defect
        'fail_cats': defaultdict(int),   # category → failure-item count
        'fail_items_total': 0,
        'mileages': [],
        '_mileage_n': 0,         # total mileage values seen (for reservoir)
    }


def add_mileage(bucket, miles):
    """Reservoir sampling — keeps MILEAGE_RESERVOIR random samples."""
    bucket['_mileage_n'] += 1
    n = bucket['_mileage_n']
    if n <= MILEAGE_RESERVOIR:
        bucket['mileages'].append(miles)
    else:
        idx = random.randint(0, n - 1)
        if idx < MILEAGE_RESERVOIR:
            bucket['mileages'][idx] = miles


# ── Core record processor ─────────────────────────────────────────────────────

def process_record(record, data):
    make  = record.get('make',  '')
    model = record.get('model', '')
    if not make or not model:
        return

    year = year_of(record)
    if not year:
        return

    key    = model_key(make, model)
    bucket = data[key][year]
    bucket['vrm_count'] += 1

    for test in (record.get('motTests') or []):
        result = test.get('testResult')
        if result not in ('PASSED', 'FAILED'):
            continue

        defects = test.get('defects') or []
        bucket['total_tests'] += 1

        if result == 'PASSED':
            bucket['passed'] += 1
        else:
            bucket['failed'] += 1
            for d in defects:
                if d.get('type') in ('MAJOR', 'DANGEROUS'):
                    cat = categorise(d.get('text', ''))
                    if cat:
                        bucket['fail_cats'][cat] += 1
                        bucket['fail_items_total'] += 1

        # Advisory: any test (pass or fail) with ≥1 ADVISORY item
        if any(d.get('type') == 'ADVISORY' for d in defects):
            bucket['adv_tests'] += 1

        # Mileage (miles only, plausible range)
        odo  = test.get('odometerValue')
        unit = test.get('odometerUnit', '')
        if odo and unit == 'MI':
            try:
                miles = int(odo)
                if 100 < miles < 500_000:
                    add_mileage(bucket, miles)
            except (ValueError, TypeError):
                pass


# ── Build final output ────────────────────────────────────────────────────────

def build_output(data, min_tests):
    out = {}
    skipped = 0
    for key, years in data.items():
        year_out = {}
        for year, b in years.items():
            total = b['passed'] + b['failed']
            if total < min_tests:
                skipped += 1
                continue

            failed = b['failed']
            entry = {
                'passRate':    round(b['passed'] / total * 100, 1),
                'totalTests':  total,
                'failedTests': failed,   # stored so delta merges stay accurate
                'sampleSize':  b['vrm_count'],
            }

            if b['total_tests'] > 0:
                entry['advisoryRate'] = round(b['adv_tests'] / b['total_tests'] * 100, 1)

            if b['mileages']:
                entry['medianMileage'] = int(median(b['mileages']))

            if b['fail_items_total'] > 0:
                entry['failureBreakdown'] = {
                    cat: round(cnt / b['fail_items_total'] * 100, 1)
                    for cat, cnt in b['fail_cats'].items()
                }

            year_out[year] = entry

        if year_out:
            out[key] = year_out

    return out, skipped


# ── Zip / NDJSON streaming ────────────────────────────────────────────────────

def iter_records_from_zip(zip_path, progress_every=50):
    with zipfile.ZipFile(zip_path, 'r') as zf:
        members = sorted(n for n in zf.namelist() if n.endswith('.json.gz'))
        total   = len(members)
        print(f'  {total} .json.gz file(s) inside {os.path.basename(zip_path)}')
        for i, name in enumerate(members, 1):
            if i == 1 or i % progress_every == 0 or i == total:
                print(f'  [{i}/{total}] {name}', flush=True)
            with zf.open(name) as raw:
                with gzip.open(raw, 'rt', encoding='utf-8', errors='replace') as gz:
                    for line in gz:
                        line = line.strip()
                        if line:
                            try:
                                yield json.loads(line)
                            except json.JSONDecodeError:
                                pass


# ── Entry point ───────────────────────────────────────────────────────────────

def main():
    parser = argparse.ArgumentParser(description='DVSA MOT Trade API processor v3')
    parser.add_argument('--data-dir',   help='Directory containing .zip file(s) — scans all zips')
    parser.add_argument('--zips',       nargs='+', help='Explicit zip file path(s) to process')
    parser.add_argument('--output',     default='../data/motPassRates.json')
    parser.add_argument('--merge-into', help='Existing motPassRates.json to merge delta results into')
    parser.add_argument('--min-tests',  type=int, default=100,
                        help='Minimum valid tests to include a model/year (default 100)')
    args = parser.parse_args()

    if not args.data_dir and not args.zips:
        print('Error: provide --data-dir or --zips')
        sys.exit(1)

    if args.zips:
        zip_files = [Path(z) for z in args.zips]
        missing = [z for z in zip_files if not z.exists()]
        if missing:
            print(f'Error: zip file(s) not found: {missing}')
            sys.exit(1)
    else:
        data_dir = Path(args.data_dir)
        if not data_dir.exists():
            print(f'Error: {data_dir} not found')
            sys.exit(1)
        zip_files = sorted(data_dir.glob('*.zip'))
        if not zip_files:
            print(f'No .zip files found in {data_dir}')
            sys.exit(1)

    print(f'Found {len(zip_files)} zip file(s)')

    # Nested dict: model_key → year → bucket
    data = defaultdict(lambda: defaultdict(new_bucket))

    total_vehicles = 0
    for zp in zip_files:
        print(f'\nProcessing: {zp.name}')
        for record in iter_records_from_zip(zp):
            process_record(record, data)
            total_vehicles += 1
            if total_vehicles % 1_000_000 == 0:
                print(f'  {total_vehicles:,} vehicles processed so far...', flush=True)

    print(f'\nTotal vehicles processed: {total_vehicles:,}')
    print('Building output...')

    out_data, skipped = build_output(data, args.min_tests)

    total_entries   = sum(len(y) for y in out_data.values())
    with_mileage    = sum(1 for y in out_data.values() for e in y.values() if 'medianMileage'    in e)
    with_advisory   = sum(1 for y in out_data.values() for e in y.values() if 'advisoryRate'     in e)
    with_breakdown  = sum(1 for y in out_data.values() for e in y.values() if 'failureBreakdown' in e)

    print(f'Models: {len(out_data):,}  |  Year-entries: {total_entries:,}  |  Skipped: {skipped:,}')
    print(f'Enrichment — mileage: {with_mileage}  advisory: {with_advisory}  breakdown: {with_breakdown}')

    # ── Merge into existing data if requested ─────────────────────────────────
    if args.merge_into:
        merge_path = Path(args.merge_into)
        if not merge_path.exists():
            print(f'Warning: --merge-into path not found ({merge_path}), writing fresh output')
        else:
            print(f'\nMerging into: {merge_path}')
            with open(merge_path) as f:
                existing_payload = json.load(f)
            existing_data = existing_payload.get('data', {})

            merged_count = 0
            added_count  = 0
            for model_key, years in out_data.items():
                if model_key not in existing_data:
                    existing_data[model_key] = years
                    added_count += len(years)
                else:
                    for year, new_entry in years.items():
                        if year not in existing_data[model_key]:
                            existing_data[model_key][year] = new_entry
                            added_count += 1
                        else:
                            existing_data[model_key][year] = merge_entry(
                                existing_data[model_key][year], new_entry)
                            merged_count += 1

            print(f'Merged {merged_count} entries, added {added_count} new entries')
            out_data = existing_data
            total_vehicles += existing_payload.get('totalVehiclesProcessed', 0)

    output_path = Path(args.output)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    payload = {
        'generatedAt':            datetime.now(timezone.utc).isoformat(),
        'source':                 'DVSA MOT History Trade API',
        'processorVersion':       'v3',
        'totalVehiclesProcessed': total_vehicles,
        'minimumTestsRequired':   args.min_tests,
        'data': out_data,
    }

    with open(output_path, 'w') as f:
        json.dump(payload, f, separators=(',', ':'))

    size_mb = output_path.stat().st_size / 1024 / 1024
    print(f'\nWritten: {output_path} ({size_mb:.1f} MB)')

    # Show a few sample entries
    for key in list(out_data)[:3]:
        latest_year = sorted(out_data[key])[-1]
        e = out_data[key][latest_year]
        extras = []
        if 'medianMileage'    in e: extras.append(f"mi={e['medianMileage']:,}")
        if 'advisoryRate'     in e: extras.append(f"adv={e['advisoryRate']}%")
        if 'failureBreakdown' in e: extras.append(f"fail={e['failureBreakdown']}")
        print(f'  {key} ({latest_year}): {e["passRate"]}% pass | {" | ".join(extras) or "no enrichment"}')


if __name__ == '__main__':
    main()
