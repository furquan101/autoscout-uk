#!/usr/bin/env python3
"""
processEEAData.py
=================
Standalone utility to download and refresh WLTP data from the EEA
CO2 Monitoring database and update backend/data/wltpData.json.

NOT required at runtime — run manually to refresh the dataset:
    python3 backend/scripts/processEEAData.py

Data source:
  EEA CO2 Monitoring of CO2 Emissions from Passenger Cars
  https://www.eea.europa.eu/data-and-maps/data/co2-cars-emission-20

The EEA publishes an annual CSV (~200 MB) with type-approval data
for all new cars registered in EU/UK. This script filters for the
top UK models and extracts WLTP combined fuel consumption (L/100km)
and CO2 (g/km), converts to UK MPG, then writes wltpData.json.

Requirements:
    pip install requests pandas
"""

import json
import os
import sys
from pathlib import Path
from datetime import date

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------
SCRIPT_DIR = Path(__file__).resolve().parent
BACKEND_DIR = SCRIPT_DIR.parent
OUTPUT_PATH = BACKEND_DIR / "data" / "wltpData.json"

# ---------------------------------------------------------------------------
# UK top models to extract (make, model) pairs — must match EEA "Mk" field
# ---------------------------------------------------------------------------
TARGET_MODELS = [
    ("FORD", "FIESTA"),
    ("FORD", "FOCUS"),
    ("FORD", "PUMA"),
    ("FORD", "KUGA"),
    ("VAUXHALL", "CORSA"),
    ("VAUXHALL", "ASTRA"),
    ("VOLKSWAGEN", "GOLF"),
    ("VOLKSWAGEN", "POLO"),
    ("VOLKSWAGEN", "TIGUAN"),
    ("VOLKSWAGEN", "T-ROC"),
    ("TOYOTA", "YARIS"),
    ("TOYOTA", "COROLLA"),
    ("TOYOTA", "RAV 4"),
    ("TOYOTA", "C-HR"),
    ("NISSAN", "JUKE"),
    ("NISSAN", "QASHQAI"),
    ("HYUNDAI", "TUCSON"),
    ("HYUNDAI", "I10"),
    ("HYUNDAI", "I20"),
    ("KIA", "SPORTAGE"),
    ("KIA", "NIRO"),
    ("KIA", "CEED"),
    ("BMW", "1 SERIES"),
    ("BMW", "3 SERIES"),
    ("BMW", "5 SERIES"),
    ("AUDI", "A3"),
    ("AUDI", "A4"),
    ("AUDI", "Q3"),
    ("MERCEDES-BENZ", "A-CLASS"),
    ("MERCEDES-BENZ", "C-CLASS"),
    ("SEAT", "IBIZA"),
    ("SEAT", "ARONA"),
    ("SKODA", "FABIA"),
    ("SKODA", "OCTAVIA"),
    ("PEUGEOT", "208"),
    ("PEUGEOT", "2008"),
    ("RENAULT", "CLIO"),
    ("RENAULT", "CAPTUR"),
    ("HONDA", "CIVIC"),
    ("HONDA", "JAZZ"),
    ("DACIA", "SANDERO"),
    ("VOLVO", "XC40"),
    ("SUZUKI", "SWIFT"),
    ("MINI", "HATCH"),
]

# L/100km to UK MPG conversion
LITERS_PER_100KM_TO_UK_MPG = 282.481

# EEA latest dataset URL (update year as needed)
EEA_DATASET_URL = (
    "https://www.eea.europa.eu/data-and-maps/data/co2-cars-emission-20/"
    "co2-cars-emissions-2023/co2-cars-emissions-2023.csv/at_download/file"
)


def l100km_to_ukmpg(l100km: float) -> float:
    """Convert L/100km to UK MPG, rounded to 1 decimal place."""
    if not l100km or l100km <= 0:
        return 0.0
    return round(LITERS_PER_100KM_TO_UK_MPG / l100km, 1)


def download_eea_csv(url: str, dest: Path) -> bool:
    """Download EEA CSV to a local file. Returns True on success."""
    try:
        import requests
        print(f"Downloading EEA dataset from:\n  {url}")
        print("  (this may take a few minutes — file is ~200 MB)")
        r = requests.get(url, stream=True, timeout=300)
        r.raise_for_status()
        with open(dest, "wb") as f:
            for chunk in r.iter_content(chunk_size=1024 * 1024):
                f.write(chunk)
        print(f"  Saved to {dest}")
        return True
    except Exception as e:
        print(f"ERROR: Download failed: {e}", file=sys.stderr)
        return False


def process_csv(csv_path: Path) -> dict:
    """
    Read the EEA CSV and extract per-model WLTP aggregates for target models.
    Returns a dict keyed by "Make Model" with aggregated stats.
    """
    try:
        import pandas as pd
    except ImportError:
        print("ERROR: pandas not installed. Run: pip install requests pandas", file=sys.stderr)
        sys.exit(1)

    print(f"Reading CSV: {csv_path} ...")
    # EEA columns vary by year — try common names
    df = pd.read_csv(csv_path, low_memory=False, encoding="latin-1")
    print(f"  Loaded {len(df):,} rows, columns: {list(df.columns[:10])} ...")

    # Normalise column names
    df.columns = [c.strip().lower().replace(" ", "_") for c in df.columns]

    # Try to find relevant columns
    make_col = next((c for c in df.columns if "make" in c or "mh" in c), None)
    model_col = next((c for c in df.columns if c in ("mk", "model", "commercial_name")), None)
    co2_col = next((c for c in df.columns if "co2" in c and "wltp" in c), None) or \
              next((c for c in df.columns if "co2" in c), None)
    fuel_col = next((c for c in df.columns if "fuel" in c or "ft" in c), None)
    fc_col = next((c for c in df.columns if ("fuel_consumption" in c or "ewltp" in c) and "combined" in c), None) or \
             next((c for c in df.columns if "ewltp" in c), None)

    if not all([make_col, model_col, co2_col]):
        print(f"WARNING: Could not identify required columns. Found: {list(df.columns)}", file=sys.stderr)
        return {}

    results = {}
    for make, model in TARGET_MODELS:
        mask = (
            df[make_col].str.upper().str.strip() == make
        ) & (
            df[model_col].str.upper().str.strip() == model
        )
        subset = df[mask].copy()
        if subset.empty:
            print(f"  No data found for {make} {model}")
            continue

        # Convert CO2 to numeric
        subset[co2_col] = pd.to_numeric(subset[co2_col], errors="coerce")
        median_co2 = subset[co2_col].median()

        wltp_mpg = 0.0
        if fc_col:
            subset[fc_col] = pd.to_numeric(subset[fc_col], errors="coerce")
            median_fc = subset[fc_col].median()
            wltp_mpg = l100km_to_ukmpg(median_fc)

        fuel_type = "petrol"
        if fuel_col:
            top_fuel = subset[fuel_col].mode()
            if not top_fuel.empty:
                fuel_type = str(top_fuel.iloc[0]).lower()

        key = f"{make.title()} {model.title()}"
        results[key] = {
            "defaultWltpMPG": wltp_mpg,
            "defaultCo2Gkm": round(float(median_co2)) if not pd.isna(median_co2) else 0,
            "defaultFuelType": fuel_type,
            "variants": [],
            "_eea_rows": int(mask.sum()),
        }
        print(f"  {key}: {wltp_mpg} mpg, {results[key]['defaultCo2Gkm']} g/km CO2 ({mask.sum()} rows)")

    return results


def merge_with_existing(new_data: dict, existing_path: Path) -> dict:
    """
    Merge new EEA aggregates into the existing wltpData.json.
    Preserves hand-curated variant arrays from the existing file.
    Only updates defaultWltpMPG and defaultCo2Gkm for matched models.
    """
    existing = {}
    if existing_path.exists():
        with open(existing_path) as f:
            existing = json.load(f)

    models = existing.get("models", {})
    updated = 0
    for eea_key, eea_data in new_data.items():
        # Find matching key (case-insensitive)
        match = next(
            (k for k in models if k.lower() == eea_key.lower()), None
        )
        if match:
            old_mpg = models[match].get("defaultWltpMPG")
            models[match]["defaultWltpMPG"] = eea_data["defaultWltpMPG"]
            models[match]["defaultCo2Gkm"] = eea_data["defaultCo2Gkm"]
            print(f"  Updated {match}: MPG {old_mpg} → {eea_data['defaultWltpMPG']}")
            updated += 1
        else:
            # New model not in existing data — add it
            models[eea_key] = {
                "defaultWltpMPG": eea_data["defaultWltpMPG"],
                "defaultCo2Gkm": eea_data["defaultCo2Gkm"],
                "defaultFuelType": eea_data["defaultFuelType"],
                "variants": [],
            }
            print(f"  Added new model: {eea_key}")
            updated += 1

    existing["models"] = models
    existing["metadata"] = {
        "source": "EEA CO2 Monitoring + UK Type Approval Data",
        "lastUpdated": str(date.today()),
        "totalModels": len(models),
        "notes": "WLTP combined figures (UK market). MPG in UK mpg. CO2 in g/km.",
    }

    print(f"\n  {updated} model(s) updated/added. Total: {len(models)} models.")
    return existing


def main():
    import tempfile

    print("=" * 60)
    print("EEA WLTP Data Processor")
    print("=" * 60)

    # Download EEA dataset to a temp file
    with tempfile.NamedTemporaryFile(suffix=".csv", delete=False) as tmp:
        tmp_path = Path(tmp.name)

    success = download_eea_csv(EEA_DATASET_URL, tmp_path)
    if not success:
        print("\nFalling back to manual update — edit wltpData.json directly.")
        sys.exit(1)

    # Process CSV
    print("\nProcessing EEA data...")
    new_data = process_csv(tmp_path)

    if not new_data:
        print("No data extracted — exiting without changes.")
        tmp_path.unlink(missing_ok=True)
        sys.exit(1)

    # Merge into existing JSON
    print(f"\nMerging into {OUTPUT_PATH} ...")
    merged = merge_with_existing(new_data, OUTPUT_PATH)

    # Write output
    with open(OUTPUT_PATH, "w", encoding="utf-8") as f:
        json.dump(merged, f, indent=2)
    print(f"\n✅ Written to {OUTPUT_PATH}")

    # Cleanup
    tmp_path.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
