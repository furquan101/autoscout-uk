#!/usr/bin/env python3
"""
addMissingCars.py — appends major missing cars to cars.csv
Run: python3 scripts/addMissingCars.py
"""
import csv

CSV_PATH = 'scripts/service-data/cars.csv'
FIELDNAMES = ['make','model','fuel','template','interval_miles','interval_months',
              'timing_system','belt_miles','belt_years','notes']

NEW_CARS = [
    # ── Tesla ────────────────────────────────────────────────────────────────
    {"make":"Tesla","model":"Model 3","fuel":"electric","template":"ev",
     "interval_miles":0,"interval_months":12,"timing_system":"none",
     "belt_miles":"","belt_years":"",
     "notes":"No engine oil or belt to worry about. The main things to check annually are: "
             "tyre condition and rotation (every 6,250 miles — Teslas wear tyres fast due to the weight), "
             "brake fluid (replace every 2 years), and cabin air filter (every 2 years). "
             "The A/C desiccant bag needs replacing every 6 years. "
             "Battery degradation on early Model 3s (pre-2021) can be above average — "
             "always ask for a battery health report before buying."},
    {"make":"Tesla","model":"Model Y","fuel":"electric","template":"ev",
     "interval_miles":0,"interval_months":12,"timing_system":"none",
     "belt_miles":"","belt_years":"",
     "notes":"No engine oil or belt. Annual checks cover tyres, brake fluid (every 2 years), "
             "cabin filter, and battery health. Model Y tyres wear quickly — budget for replacement "
             "every 15,000–20,000 miles on average. Brake pads last a long time thanks to regenerative braking. "
             "Early build quality issues (panel gaps, water ingress around the tailgate) were common on "
             "2020–2022 examples — inspect carefully before buying."},
    {"make":"Tesla","model":"Model S","fuel":"electric","template":"ev",
     "interval_miles":0,"interval_months":12,"timing_system":"none",
     "belt_miles":"","belt_years":"",
     "notes":"Annual inspection from a Tesla Service Centre. Battery coolant should be changed every 4 years. "
             "Older Model S (pre-2016) had documented drive unit bearing failures — always check Tesla service "
             "history before buying. The 12V auxiliary battery can fail without warning; newer models use a "
             "more reliable lithium 12V. Tyre rotation every 6,250 miles is important on this heavier car."},
    {"make":"Tesla","model":"Model X","fuel":"electric","template":"ev",
     "interval_miles":0,"interval_months":12,"timing_system":"none",
     "belt_miles":"","belt_years":"",
     "notes":"The most complex Tesla — Falcon Wing doors need regular checking, as door seals and actuators "
             "can develop issues on used examples. Battery coolant every 4 years. Tyre rotation every 6,250 miles "
             "is essential. As a larger, heavier car, tyre wear is higher than on Model 3 or Y. "
             "Always verify any outstanding recalls with Tesla before buying."},

    # ── Polestar ─────────────────────────────────────────────────────────────
    {"make":"Polestar","model":"2","fuel":"electric","template":"ev",
     "interval_miles":20000,"interval_months":24,"timing_system":"none",
     "belt_miles":"","belt_years":"",
     "notes":"No engine oil or belt — fully electric. Polestar follows a 2-year/20,000-mile service schedule. "
             "Brake fluid every 2 years. First-generation cars (2020–2022) had some software-related range "
             "discrepancies — ask for charging history on early examples. "
             "Battery warranted for 8 years/100,000 miles. Brake pads typically last twice as long as on a petrol car."},
    {"make":"Polestar","model":"4","fuel":"electric","template":"ev",
     "interval_miles":20000,"interval_months":24,"timing_system":"none",
     "belt_miles":"","belt_years":"",
     "notes":"No engine oil or belt. 2-year/20,000-mile full service. Brake fluid every 2 years. "
             "Newer model (2024+) with limited used market so far. Battery warranted for 8 years/100,000 miles. "
             "Tyre wear is above average due to the performance output and weight of this larger SUV coupe."},

    # ── Suzuki ───────────────────────────────────────────────────────────────
    {"make":"Suzuki","model":"Swift","fuel":"petrol","template":"petrol_chain_12k",
     "interval_miles":12500,"interval_months":12,"timing_system":"chain",
     "belt_miles":"","belt_years":"",
     "notes":"Simple, reliable petrol engine with a timing chain — no belt to worry about. "
             "The CVT automatic gearbox (if fitted) needs fluid changes every 30,000 miles — "
             "this is commonly missed on used examples. Suzuki has a strong reliability record; "
             "just keep to the annual service schedule."},
    {"make":"Suzuki","model":"Vitara","fuel":"petrol","template":"petrol_chain_12k",
     "interval_miles":12500,"interval_months":12,"timing_system":"chain",
     "belt_miles":"","belt_years":"",
     "notes":"1.4 Boosterjet engine: reliable timing chain. Mild hybrid versions (MHEV) need both the "
             "petrol and 48V systems checked at each service. CVT automatic gearbox fluid should be "
             "changed every 30,000 miles — often overlooked. 4WD transfer case fluid at 60,000 miles "
             "on ALLGRIP variants. Generally very reliable."},
    {"make":"Suzuki","model":"Jimny","fuel":"petrol","template":"petrol_chain_12k",
     "interval_miles":12500,"interval_months":12,"timing_system":"chain",
     "belt_miles":"","belt_years":"",
     "notes":"Current generation (2018+) uses a 1.5-litre chain engine — no belt to worry about. "
             "The Jimny is often bought for light off-road use; check the underside for damage if "
             "the car has been used off-road. Gearbox and transfer case fluid should be changed at "
             "60,000 miles. Simple mechanical layout — can be serviced by most independent garages."},
    {"make":"Suzuki","model":"S-Cross","fuel":"petrol","template":"petrol_chain_12k",
     "interval_miles":12500,"interval_months":12,"timing_system":"chain",
     "belt_miles":"","belt_years":"",
     "notes":"1.4 Boosterjet chain engine. MHEV (mild hybrid) models have a 48V starter-generator — "
             "both systems need checking at service. CVT gearbox fluid at 30,000 miles is worth "
             "verifying on automatics. 4WD transfer box fluid on ALLGRIP variants. "
             "No major known failure points; reliability is good."},

    # ── Mitsubishi ───────────────────────────────────────────────────────────
    {"make":"Mitsubishi","model":"Outlander PHEV","fuel":"petrol","template":"petrol_chain_12k",
     "interval_miles":12500,"interval_months":12,"timing_system":"chain",
     "belt_miles":"","belt_years":"",
     "notes":"Both the petrol engine and the electric motor systems need servicing — don't let either be skipped. "
             "Keep the battery charged regularly; long periods without charging can degrade the pack. "
             "The battery was updated in 2019: older cars have a smaller battery with less electric range. "
             "Brake pads last a long time due to regenerative braking. Known wear points on high-mileage "
             "examples: drive shaft gaiters and rear electric motor bearings."},
    {"make":"Mitsubishi","model":"Eclipse Cross PHEV","fuel":"petrol","template":"petrol_chain_12k",
     "interval_miles":12500,"interval_months":12,"timing_system":"chain",
     "belt_miles":"","belt_years":"",
     "notes":"Twin-motor PHEV setup: petrol engine plus two electric motors — both systems need checking at "
             "each service. Keep the battery regularly charged for the best efficiency and to avoid running "
             "purely on petrol. Brake pads last longer than on a pure petrol car. Newer model with fewer "
             "very high-mileage examples on the market yet."},

    # ── Hyundai Kona ─────────────────────────────────────────────────────────
    {"make":"Hyundai","model":"Kona","fuel":"petrol","template":"petrol_chain_20k",
     "interval_miles":20000,"interval_months":12,"timing_system":"chain",
     "belt_miles":"","belt_years":"",
     "notes":"1.0 T-GDi: check service history carefully — early engines had direct injection carbon "
             "build-up on inlet valves, causing rough running at idle. The fix is a carbon clean (£150–£300). "
             "1.6 T-GDi (higher-power variants) is more robust. Both use a chain. "
             "MHEV (mild hybrid) models also have a 48V system to check at service."},
    {"make":"Hyundai","model":"Kona EV","fuel":"electric","template":"ev",
     "interval_miles":20000,"interval_months":12,"timing_system":"none",
     "belt_miles":"","belt_years":"",
     "notes":"The first-generation Kona EV (2018–2021) had a battery recall for potential fire risk — "
             "always verify with the VIN that the recall work was completed before buying. "
             "Second-generation (2023+) is much improved with a longer range. "
             "Brake pads last a long time thanks to regenerative braking. Tyre rotation every 7,500 miles."},

    # ── Kia EV9 ──────────────────────────────────────────────────────────────
    {"make":"Kia","model":"EV9","fuel":"electric","template":"ev",
     "interval_miles":20000,"interval_months":12,"timing_system":"none",
     "belt_miles":"","belt_years":"",
     "notes":"Large 7-seat fully electric SUV. Heavy vehicle — budget for tyre replacement more "
             "frequently than on a smaller EV. Annual service includes battery health check, "
             "brake fluid every 2 years, and cabin air filter. Kia offers a 7-year/100,000-mile "
             "warranty including the battery. Brake pads typically last twice as long as on a petrol SUV."},

    # ── Toyota bZ4X ──────────────────────────────────────────────────────────
    {"make":"Toyota","model":"bZ4X","fuel":"electric","template":"ev",
     "interval_miles":0,"interval_months":12,"timing_system":"none",
     "belt_miles":"","belt_years":"",
     "notes":"Toyota's full EV — annual service with no engine oil changes. There was a wheel bolt recall "
             "on some 2022 models; verify it was addressed before buying. Battery is covered by a "
             "10-year/150,000-mile capacity warranty (Toyota guarantees 70% retention). "
             "Low running costs and strong build quality typical of Toyota."},

    # ── BMW 2 Series / i3 / i5 ───────────────────────────────────────────────
    {"make":"BMW","model":"2 Series","fuel":"petrol","template":"petrol_chain_12k",
     "interval_miles":18000,"interval_months":24,"timing_system":"chain",
     "belt_miles":"","belt_years":"",
     "notes":"G42 Coupe and F44 Gran Coupe — all current 2 Series use chain engines. BMW's Condition Based "
             "Service can stretch intervals to 18,000 miles, but independent specialists strongly recommend "
             "annual oil changes. No timing belt concerns on any current 2 Series."},
    {"make":"BMW","model":"i3","fuel":"electric","template":"ev",
     "interval_miles":0,"interval_months":24,"timing_system":"none",
     "belt_miles":"","belt_years":"",
     "notes":"BMW i3 (2013–2022, now discontinued but still common). Battery degradation can be significant "
             "on high-mileage examples — always ask for a battery state-of-health report before buying. "
             "Range extender (REx) versions also need the petrol system checked. The i3 is lightweight and "
             "carbon-fibre-bodied — avoid examples with unrepaired bodywork or accident damage."},
    {"make":"BMW","model":"i5","fuel":"electric","template":"ev",
     "interval_miles":0,"interval_months":24,"timing_system":"none",
     "belt_miles":"","belt_years":"",
     "notes":"BMW's executive EV saloon. No engine oil or belt. 2-year service intervals. "
             "Brake fluid every 2 years. Advanced driver assistance systems need calibration after "
             "any windscreen replacement. Tyre wear is above average due to performance output and weight."},

    # ── Audi Q7 / Q8 / A7 / e-tron GT ───────────────────────────────────────
    {"make":"Audi","model":"Q7","fuel":"diesel","template":"diesel_chain",
     "interval_miles":9300,"interval_months":12,"timing_system":"chain",
     "belt_miles":"","belt_years":"",
     "notes":"3.0 TDI diesel: timing chain — no belt to worry about. At high mileage the 3.0 TDI has "
             "documented injector failures — ask about injector history on cars over 100,000 miles. "
             "Air suspension is standard on most UK Q7s — compressor failures are common and can cost "
             "£500–£1,500 to repair. S-Tronic gearbox fluid at 38,000 miles."},
    {"make":"Audi","model":"Q8","fuel":"petrol","template":"petrol_chain_10k",
     "interval_miles":9300,"interval_months":12,"timing_system":"chain",
     "belt_miles":"","belt_years":"",
     "notes":"All petrol and diesel engines use a chain. Air suspension is standard — check compressor "
             "condition before buying. S-Tronic gearbox fluid at 38,000 miles. PHEV versions "
             "need both systems checked. The SQ8 and RS Q8 are more expensive to maintain and insure."},
    {"make":"Audi","model":"A7","fuel":"petrol","template":"petrol_chain_10k",
     "interval_miles":9300,"interval_months":12,"timing_system":"chain",
     "belt_miles":"","belt_years":"",
     "notes":"Uses the same drivetrain as the A6 — all chain engines. S-Tronic gearbox fluid at "
             "38,000 miles. MHEV variants need the 48V system checked. Quattro models: check rear "
             "differential fluid at each major service. A reliable executive car when serviced correctly."},
    {"make":"Audi","model":"e-tron GT","fuel":"electric","template":"ev",
     "interval_miles":0,"interval_months":24,"timing_system":"none",
     "belt_miles":"","belt_years":"",
     "notes":"High-performance EV with no engine oil or belt. 2-year service intervals. "
             "Brake fluid every 2 years. Tyre wear is very high — budget for premium tyres frequently. "
             "Ask for a battery health report before buying. The two-speed rear transmission is unique — "
             "worth listening for gearbox noise on a test drive."},

    # ── Volkswagen Touareg / Caddy / ID.Buzz ─────────────────────────────────
    {"make":"Volkswagen","model":"Touareg","fuel":"diesel","template":"diesel_chain",
     "interval_miles":10000,"interval_months":12,"timing_system":"chain",
     "belt_miles":"","belt_years":"",
     "notes":"3.0 TDI V6: timing chain — reliable when serviced correctly. At high mileage, injector "
             "condition matters — check for rough running or excess smoke. Air suspension is standard — "
             "compressor and ride-height sensor failures are a known cost on older examples. "
             "4WD transfer case fluid at 60,000 miles. Full service history is important."},
    {"make":"Volkswagen","model":"Caddy","fuel":"petrol","template":"petrol_belt_10k",
     "interval_miles":10000,"interval_months":12,"timing_system":"belt",
     "belt_miles":140000,"belt_years":"",
     "notes":"1.5 TSI petrol uses a timing belt from the EA211 family — same belt as the Golf and Polo. "
             "Check belt history carefully, especially if the car has been used commercially. "
             "DSG gearbox fluid at 40,000 miles if automatic. Verify service continuity on high-mileage examples."},
    {"make":"Volkswagen","model":"Caddy","fuel":"diesel","template":"diesel_belt",
     "interval_miles":10000,"interval_months":12,"timing_system":"belt",
     "belt_miles":140000,"belt_years":"",
     "notes":"2.0 TDI: timing belt. Belt history is the main thing to verify — particularly on commercial "
             "examples where service may have been stretched. DSG gearbox fluid at 40,000 miles if automatic. "
             "DPF can block on cars used mainly for short journeys."},
    {"make":"Volkswagen","model":"ID.Buzz","fuel":"electric","template":"ev",
     "interval_miles":0,"interval_months":24,"timing_system":"none",
     "belt_miles":"","belt_years":"",
     "notes":"Fully electric MPV — no engine oil or belt. 2-year service intervals. Brake fluid every 2 years. "
             "Tyres wear faster than on a smaller EV due to the weight. The 12V auxiliary battery is worth "
             "monitoring — failure prevents the car starting. Battery warranted for 8 years/160,000km."},

    # ── Renault Scenic E-Tech / Megane E-Tech / Austral ──────────────────────
    {"make":"Renault","model":"Scenic E-Tech","fuel":"electric","template":"ev",
     "interval_miles":18000,"interval_months":12,"timing_system":"none",
     "belt_miles":"","belt_years":"",
     "notes":"No engine oil or belt — fully electric Scenic (2023+). Annual service: brake fluid every "
             "2 years, cabin filter, and battery health check. Battery covered by an 8-year/100,000-mile "
             "warranty. Very low service costs compared to a petrol car."},
    {"make":"Renault","model":"Megane E-Tech","fuel":"electric","template":"ev",
     "interval_miles":18000,"interval_months":12,"timing_system":"none",
     "belt_miles":"","belt_years":"",
     "notes":"No engine oil or belt — fully electric. Annual service: brake fluid every 2 years, cabin filter, "
             "and battery health check. Battery covered by 8-year/100,000-mile warranty. Good range for the "
             "class. Ask for a battery health report on higher-mileage examples before buying."},
    {"make":"Renault","model":"Austral","fuel":"petrol","template":"petrol_chain_10k",
     "interval_miles":18000,"interval_months":12,"timing_system":"chain",
     "belt_miles":"","belt_years":"",
     "notes":"1.2 TCe and E-Tech hybrid (200hp) versions — both use chain-driven engines. "
             "Long 18,000-mile service intervals but annual oil changes are strongly recommended regardless. "
             "The E-Tech full hybrid uses a unique multimode gearbox with no conventional gearbox fluid — "
             "lower overall service costs. Keep to the annual schedule even on low-mileage cars."},

    # ── Ford Ranger ──────────────────────────────────────────────────────────
    {"make":"Ford","model":"Ranger","fuel":"diesel","template":"diesel_chain",
     "interval_miles":12500,"interval_months":12,"timing_system":"chain",
     "belt_miles":"","belt_years":"",
     "notes":"2.0 EcoBlue diesel: timing chain — no belt to worry about. DPF can block on trucks used "
             "mainly for short journeys — a regular 30+ minute motorway run keeps it clear. "
             "Transfer case fluid at 60,000 miles. Commercial use is common — verify full service history "
             "and check for signs of heavy load carrying."},

    # ── Mercedes S-Class / GLS / EQE / EQS ──────────────────────────────────
    {"make":"Mercedes","model":"S-Class","fuel":"petrol","template":"petrol_chain_12k",
     "interval_miles":15500,"interval_months":12,"timing_system":"chain",
     "belt_miles":"","belt_years":"",
     "notes":"All current S-Class engines use a chain. This is a complex car — always verify a complete "
             "Mercedes-Benz service history. Air suspension is standard: check all four corners for level "
             "and smooth operation. Rear-wheel steering (on W223 models) needs annual calibration. "
             "Maintenance costs at an independent garage are significant."},
    {"make":"Mercedes","model":"GLS","fuel":"diesel","template":"diesel_chain",
     "interval_miles":15500,"interval_months":12,"timing_system":"chain",
     "belt_miles":"","belt_years":"",
     "notes":"400d diesel: chain engine, generally reliable but EGR and injector faults appear at high "
             "mileage. 450 petrol/MHEV: also chain. Air suspension is standard — compressor failures are "
             "a known cost on older examples. Full Mercedes service history matters here — avoid cars with gaps."},
    {"make":"Mercedes","model":"EQE","fuel":"electric","template":"ev",
     "interval_miles":0,"interval_months":24,"timing_system":"none",
     "belt_miles":"","belt_years":"",
     "notes":"No engine oil or belt. 2-year service intervals. Battery coolant should be checked every "
             "4 years. Brake fluid every 2 years. Early software issues affected some cars — check for "
             "outstanding updates. Good battery range for the class. Verify battery health before buying."},
    {"make":"Mercedes","model":"EQS","fuel":"electric","template":"ev",
     "interval_miles":0,"interval_months":24,"timing_system":"none",
     "belt_miles":"","belt_years":"",
     "notes":"Flagship EV — no engine oil or belt. Service every 2 years. Battery coolant flush every "
             "4 years. The optional Hyperscreen is complex; verify all zones function on a test drive. "
             "Brake fluid every 2 years. Tyre wear is high on performance variants."},

    # ── Citroen e-C3 ─────────────────────────────────────────────────────────
    {"make":"Citroen","model":"e-C3","fuel":"electric","template":"ev",
     "interval_miles":0,"interval_months":12,"timing_system":"none",
     "belt_miles":"","belt_years":"",
     "notes":"Affordable entry-level EV (2024+). No engine oil or belt. Annual service: cabin filter, "
             "tyre check, brake fluid every 2 years. Small battery (44kWh) — verify the real-world range "
             "meets your daily needs before buying. Very low service costs."},

    # ── Land Rover Range Rover Sport / Range Rover ───────────────────────────
    {"make":"Land Rover","model":"Range Rover Sport","fuel":"petrol","template":"petrol_chain_12k",
     "interval_miles":21000,"interval_months":24,"timing_system":"chain",
     "belt_miles":"","belt_years":"",
     "notes":"L461 (2022+): 3.0 straight-6 petrol and diesel, both chain. P460e PHEV is very common "
             "in this generation. Annual oil changes are recommended despite the extended service indicator. "
             "Air suspension: rear height sensor failures are common — check for warning lights. "
             "4WD transfer box fluid at 60,000 miles. Full Land Rover service history is essential."},
    {"make":"Land Rover","model":"Range Rover","fuel":"petrol","template":"petrol_chain_12k",
     "interval_miles":21000,"interval_months":24,"timing_system":"chain",
     "belt_miles":"","belt_years":"",
     "notes":"L460 (2022+): 3.0 straight-6 engines (chain), P510e PHEV, and P530 V8 "
             "(BMW-sourced 4.4 twin-turbo, also chain). The V8 is more reliable than the diesel for "
             "long-term ownership. Air suspension: failures can cost £1,000–£3,000+. "
             "Full Land Rover service history is non-negotiable. Annual oil changes essential."},

    # ── Smart #1 / #3 ────────────────────────────────────────────────────────
    {"make":"Smart","model":"#1","fuel":"electric","template":"ev",
     "interval_miles":0,"interval_months":12,"timing_system":"none",
     "belt_miles":"","belt_years":"",
     "notes":"No engine oil or belt — fully electric. Annual service. Smart is now a Mercedes-Geely joint "
             "venture. Brake fluid every 2 years. Battery warranted for 8 years/100,000 miles. "
             "Smart's dealer network is limited in the UK — verify local service availability before buying."},
    {"make":"Smart","model":"#3","fuel":"electric","template":"ev",
     "interval_miles":0,"interval_months":12,"timing_system":"none",
     "belt_miles":"","belt_years":"",
     "notes":"No engine oil or belt. Annual service similar to the Smart #1. Brake fluid every 2 years. "
             "Same Mercedes-Geely platform. Battery warranted for 8 years/100,000 miles. "
             "Check local Smart dealer availability for servicing."},

    # ── Honda e:Ny1 ──────────────────────────────────────────────────────────
    {"make":"Honda","model":"e:Ny1","fuel":"electric","template":"ev",
     "interval_miles":0,"interval_months":12,"timing_system":"none",
     "belt_miles":"","belt_years":"",
     "notes":"Honda's mass-market EV (2023+). No engine oil or belt. Annual service: brake fluid every "
             "2 years, cabin filter, tyre rotation. Battery health checked at each service. "
             "Real-world range is around 200 miles — verify this meets your daily usage before buying. "
             "Honda's reliability reputation extends to this model."},

    # ── Volvo V90 / S90 ──────────────────────────────────────────────────────
    {"make":"Volvo","model":"V90","fuel":"petrol","template":"petrol_chain_12k",
     "interval_miles":18000,"interval_months":12,"timing_system":"chain",
     "belt_miles":"","belt_years":"",
     "notes":"2.0 B4/B5/B6 mild hybrid engines all use a timing chain — no belt concern. "
             "Identical service requirements to the XC60 and XC90. D4/D5 diesels also use a chain. "
             "Geartronic automatic gearbox fluid should be changed at 60,000 miles."},
    {"make":"Volvo","model":"S90","fuel":"petrol","template":"petrol_chain_12k",
     "interval_miles":18000,"interval_months":12,"timing_system":"chain",
     "belt_miles":"","belt_years":"",
     "notes":"Same powertrain family as the XC60/XC90/V90 — chain engines only. Air suspension on "
             "Inscription/Plus variants needs annual checking. Geartronic gearbox fluid at 60,000 miles. "
             "Recharge PHEV versions need both the petrol engine and electric systems checked."},

    # ── CUPRA Tavascan ───────────────────────────────────────────────────────
    {"make":"CUPRA","model":"Tavascan","fuel":"electric","template":"ev",
     "interval_miles":0,"interval_months":24,"timing_system":"none",
     "belt_miles":"","belt_years":"",
     "notes":"No engine oil or belt — fully electric CUPRA SUV. 2-year service intervals. "
             "Brake fluid every 2 years. Tyre wear is above average due to performance output. "
             "Battery warranted for 8 years/160,000km. Based on the VW MEB platform — "
             "shares service infrastructure with VW and Skoda EVs."},

    # ── Mazda CX-60 / CX-80 ──────────────────────────────────────────────────
    {"make":"Mazda","model":"CX-60","fuel":"petrol","template":"petrol_chain_12k",
     "interval_miles":12500,"interval_months":12,"timing_system":"chain",
     "belt_miles":"","belt_years":"",
     "notes":"Mazda's new inline-6 petrol and PHEV platform. Chain-driven engines throughout. "
             "PHEV versions need both the petrol engine and electric systems checked at service. "
             "The inline-6 petrol has been well-received for reliability — no known major issues yet. "
             "Keep to the 12,500-mile schedule and use the correct Mazda-approved oil spec."},
]

def main():
    with open(CSV_PATH, 'a', newline='', encoding='utf-8') as f:
        writer = csv.DictWriter(f, fieldnames=FIELDNAMES, extrasaction='ignore')
        for row in NEW_CARS:
            writer.writerow(row)
    print(f"✓ Added {len(NEW_CARS)} new cars to {CSV_PATH}")

if __name__ == '__main__':
    main()
