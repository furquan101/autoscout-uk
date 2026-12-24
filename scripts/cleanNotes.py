#!/usr/bin/env python3
"""
cleanNotes.py — rewrites CSV notes to plain-English, buyer-useful callouts.
Rule: DON'T repeat the service interval or timing system (already shown in the UI).
      DO include: known issues, hidden costs, gearbox fluid needs, hybrid quirks, what to check when buying.
Run: python3 scripts/cleanNotes.py
"""
import csv, re

OVERRIDES = {
    # ── VW Group ─────────────────────────────────────────────────────────────
    ("Volkswagen", "Golf", "petrol"):
        "Always check the belt has been changed and is stamped in the service book — it's the most expensive thing to miss. "
        "If the car has a DSG automatic gearbox, the fluid should be changed every 40,000 miles. This is frequently skipped by previous owners, so ask to see proof.",
    ("Volkswagen", "Golf", "diesel"):
        "Verify the timing belt has been done and recorded — on a diesel Golf, skipping it can destroy the engine. "
        "DSG automatic gearbox fluid is due at 40,000 miles and is commonly missed. Check both when buying.",
    ("Volkswagen", "Polo", "petrol"):
        "The belt history is the main thing to check. If the car was set up on Longlife servicing it may have gone up to 18,500 miles between oil changes — "
        "fine if done with the right oil, but worth verifying. The GTI uses a chain and doesn't have this concern.",
    ("Volkswagen", "Up!", "petrol"):
        "The 2023 guidance revised the belt interval to 150,000 miles. On older cars, many owners and garages still followed the old 60,000-mile advice — "
        "so check what was actually done. Any gap in the history is a red flag on this engine.",
    ("Volkswagen", "T-Cross", "petrol"):
        "Belt history is the main thing to check before buying. The car doesn't have a DSG option on most trims, so no gearbox fluid concern.",
    ("Volkswagen", "T-Roc", "petrol"):
        "Check the belt history carefully — especially if the car is post-2023, when VW extended the interval. "
        "The R uses a chain so no belt worry there. DSG gearbox fluid should have been changed at 40,000 miles.",
    ("Volkswagen", "Tiguan", "petrol"):
        "The 2.0-litre TSI uses a chain, so no belt to worry about. The 1.5 TSI uses a belt — check the history. "
        "If the car has a DSG gearbox, make sure the fluid has been changed at 40,000 miles — it's often neglected.",
    ("Volkswagen", "Tiguan", "diesel"):
        "Many used Tiguans were serviced under the old 60,000-mile belt guidance and may be overdue even if it appears to be 'in date'. "
        "Always ask when the belt was last done and who did it. DSG fluid at 40,000 miles is also commonly overlooked.",
    ("Volkswagen", "Passat", "petrol"):
        "DSG automatic gearbox fluid should have been changed at 40,000 miles — this is frequently skipped on high-mileage Passats. "
        "The 2.0 petrol TSI uses a chain, so no belt concern on that variant.",
    ("Volkswagen", "Passat", "diesel"):
        "High-mileage Passats are very common — often ex-company cars. Always verify the full service history and check the DSG gearbox fluid has been changed. "
        "Belt failure on a diesel is catastrophic, so if history is missing, budget to replace it immediately.",
    ("Volkswagen", "Arteon", "petrol"):
        "DSG gearbox fluid at 40,000 miles is worth verifying on this model. The 2.0 280ps petrol uses a chain, so no belt concern on that version.",
    ("Volkswagen", "ID.3", "electric"):
        "The main ongoing cost is tyres — EVs are heavier and wear them faster. The 12V auxiliary battery is a known weak point; "
        "if it fails, the car won't start at all. Budget for brake fluid at every other service (every 2 years).",
    ("Volkswagen", "ID.4", "electric"):
        "Tyres wear notably faster than on a petrol car due to the weight. The 12V auxiliary battery can fail and strand you — "
        "worth checking at every service. Battery coolant should be inspected at the 2-year service.",
    ("Volkswagen", "ID.5", "electric"):
        "Same ownership costs as the ID.4. Tyres are the main running expense. Keep the 12V battery healthy and brake fluid up to date.",
    ("Volkswagen", "ID.7", "electric"):
        "As a larger, heavier car, tyre wear is higher than average. Annual tyre and brake checks are recommended in addition to the 2-year service.",

    # ── Audi ──────────────────────────────────────────────────────────────────
    ("Audi", "A1", "petrol"):
        "Check the belt has been changed according to the service schedule — especially on earlier A1 models where advice varied. "
        "The S-Tronic dual-clutch gearbox (if fitted) needs fluid at around 38,000 miles.",
    ("Audi", "A3", "petrol"):
        "The S-Tronic dual-clutch gearbox needs fluid at around 38,000 miles — often skipped, so check the history. "
        "S3 and RS3 use a chain and don't have the belt concern.",
    ("Audi", "A3", "diesel"):
        "Verify the belt has been done — it's the most critical item to check on a used diesel A3. "
        "S-Tronic gearbox fluid is due at 38,000 miles and is commonly missed.",
    ("Audi", "A4", "petrol"):
        "The 1.4 uses a belt; the 2.0 uses a chain — make sure you know which engine is in the car before buying. "
        "S-Tronic gearbox fluid should have been done at 38,000 miles.",
    ("Audi", "A4", "diesel"):
        "Always check the belt has been replaced and recorded — it's safety-critical. "
        "S-Tronic gearbox fluid at 38,000 miles is frequently missed on used examples.",
    ("Audi", "A5", "petrol"):
        "All A5 B9 petrol engines use a chain — no belt to worry about. "
        "S-Tronic gearbox fluid at 38,000 miles is the main service item to verify.",
    ("Audi", "A6", "petrol"):
        "Chain-driven engines mean no timing belt to worry about. "
        "S-Tronic fluid at 38,000 miles is worth checking on automatics.",
    ("Audi", "A6", "diesel"):
        "Make sure you know whether the car has the 4-cylinder or V6 diesel — they have different timing systems. "
        "The 2.0 four-cylinder has a belt; the 3.0 V6 has a chain.",
    ("Audi", "Q2", "petrol"):
        "Belt history is the main thing to verify. The 2.0 petrol uses a chain so no belt concern there.",
    ("Audi", "Q3", "petrol"):
        "The 1.5 petrol (the most common Q3 in the UK) uses a belt — check it's been done. The 2.0 petrol uses a chain.",
    ("Audi", "Q5", "petrol"):
        "Chain engines across all Q5 petrol variants — no belt to worry about. "
        "S-Tronic gearbox fluid at 38,000 miles is the main item to check.",
    ("Audi", "Q5", "diesel"):
        "Belt history is the key thing to verify on a diesel Q5. S-Tronic gearbox fluid at 38,000 miles is often overlooked.",
    ("Audi", "Q4 e-tron", "electric"):
        "No engine oil or belt. Tyres wear faster due to the weight — budget for more frequent replacements. "
        "The 12V auxiliary battery is worth checking; failure prevents the car starting.",
    ("Audi", "e-tron", "electric"):
        "Tyres are the main running cost — expect to replace them more often than on a petrol. "
        "Battery coolant should be changed every 4 years (budget around £300–£500 for this).",

    # ── Skoda ─────────────────────────────────────────────────────────────────
    ("Skoda", "Fabia", "petrol"):
        "Belt history is the main thing to check. The Fabia is generally well-maintained by owners, but gaps in the service record still happen.",
    ("Skoda", "Scala", "petrol"):
        "Timing belt history is worth verifying — especially if the car has covered high mileage.",
    ("Skoda", "Octavia", "petrol"):
        "The Octavia is often used as a taxi or high-mileage work car — always check the full service history carefully. "
        "DSG gearbox fluid at 40,000 miles is frequently missed. The RS uses a chain, so no belt concern there.",
    ("Skoda", "Octavia", "diesel"):
        "Very high mileage examples are common — used as taxis and fleet cars. Belt history is the most important thing to check. "
        "If it's missing, budget to replace the belt immediately regardless of mileage.",
    ("Skoda", "Superb", "petrol"):
        "The 2.0 280ps uses a chain — no belt concern. DSG gearbox fluid at 40,000 miles is worth checking on automatics.",
    ("Skoda", "Karoq", "petrol"):
        "Belt history and DSG gearbox fluid (at 40,000 miles) are the two things to verify on a used Karoq.",
    ("Skoda", "Kodiaq", "petrol"):
        "The 2.0 TSI uses a chain. Most Kodiaqs on UK roads are diesel — belt history is critical on those. "
        "Always confirm which engine the car has before buying.",
    ("Skoda", "Enyaq", "electric"):
        "No engine oil or belt. Tyres wear faster than average due to weight. "
        "The battery is under an 8-year warranty, but it's worth asking for a battery health report before buying.",

    # ── SEAT / CUPRA ──────────────────────────────────────────────────────────
    ("SEAT", "Ibiza", "petrol"):
        "SEAT quotes the most generous belt interval in the VW Group, but the physical belt is the same as on a VW or Skoda. "
        "Many specialists treat it as 140,000 miles to be safe — it's worth asking when the belt was last done.",
    ("SEAT", "Leon", "petrol"):
        "The Cupra and FR+ use a chain — no belt concern. The mild-hybrid uses a belt engine. "
        "Check the service history carefully if buying a high-mileage example.",
    ("SEAT", "Arona", "petrol"):
        "Check the belt history. SEAT's interval is the longest in the group, but having documentation that it's been done is reassuring.",
    ("SEAT", "Ateca", "petrol"):
        "Most Atecas on UK roads are diesel — belt history is the most important thing to check on those. "
        "The 2.0 petrol uses a chain.",
    ("CUPRA", "Born", "electric"):
        "No engine oil or belt. Tyres wear faster than on a petrol car. Brake fluid every 2 years.",
    ("CUPRA", "Formentor", "petrol"):
        "The top 310ps version uses a chain — no belt concern. Lower-power versions use a belt. "
        "DSG gearbox fluid at 40,000 miles is worth verifying.",
    ("CUPRA", "Leon", "petrol"):
        "High-performance versions use a chain. DSG gearbox fluid at 40,000 miles is the main item to check on the automatic.",

    # ── BMW ───────────────────────────────────────────────────────────────────
    ("BMW", "1 Series", "petrol"):
        "BMW's Condition Based Service can stretch oil changes — but independent specialists recommend annual changes regardless, "
        "especially on cars used for short journeys. Never let it go beyond 18,000 miles or 2 years.",
    ("BMW", "1 Series", "diesel"):
        "Pre-2015 diesel 1 Series have a rear-mounted timing chain with a known failure history — total engine loss is possible. "
        "Any example over 60,000 miles needs the chain inspected before buying. Annual oil changes are strongly recommended.",
    ("BMW", "2 Series Active Tourer", "petrol"):
        "BMW's adaptive service is fine for normal use, but annual oil changes are wise if the car does a lot of town driving. Max 18,000 miles or 2 years.",
    ("BMW", "2 Series Active Tourer", "diesel"):
        "Diesel versions share the same rear-of-engine chain design as the 1 and 3 Series diesels, with the same known failure risk. "
        "Always inspect the chain on any example over 60,000 miles.",
    ("BMW", "3 Series", "petrol"):
        "2012–2016 F30 models have a documented timing chain problem — the plastic guides can fail and the repair costs £2,000–£4,000+. "
        "Budget for a precautionary chain replacement at 60,000–80,000 miles on these. 2019+ G20 models are improved but still worth monitoring. "
        "Annual oil changes are strongly recommended by independent specialists.",
    ("BMW", "3 Series", "diesel"):
        "This is the most important thing to know before buying: pre-2019 diesel 3 Series have a rear timing chain that can fail catastrophically, "
        "writing off the engine. Any diesel 3 Series over 60,000 miles needs the chain inspected. "
        "Annual oil changes are essential — never stretch the service interval on these.",
    ("BMW", "4 Series", "petrol"):
        "F32 coupes from 2012–2015 share the chain guide issue with the F30 3 Series. 2020+ G22 models are better. "
        "Annual oil changes are recommended regardless of the service indicator.",
    ("BMW", "5 Series", "petrol"):
        "High-mileage ex-fleet 5 Series are common — always check the full service history is present and correct. "
        "Annual oil changes are strongly recommended even if the CBS indicator hasn't triggered.",
    ("BMW", "5 Series", "diesel"):
        "The 520d F10 in particular has one of the best-documented engine failure records in the UK — rear timing chain failure can happen without warning. "
        "Have the chain inspected on any example over 60,000 miles. Annual oil changes are non-negotiable on these.",
    ("BMW", "X1", "petrol"):
        "BMW's adaptive service is reasonable, but annual oil changes are wise for peace of mind. Max 18,000 miles or 2 years.",
    ("BMW", "X1", "diesel"):
        "The diesel uses a rear-of-engine chain — the same design seen in other BMW diesels. "
        "Annual oil changes and a chain inspection on examples over 80,000 miles are recommended.",
    ("BMW", "X2", "petrol"):
        "Annual oil changes are recommended alongside BMW's normal adaptive service intervals.",
    ("BMW", "X3", "petrol"):
        "Single-row chain can start to wear — worth inspecting from 60,000 miles. Annual oil changes recommended.",
    ("BMW", "X5", "petrol"):
        "PHEV versions also need an annual high-voltage battery check on top of the standard service. "
        "Annual oil changes are recommended regardless of the CBS indicator.",
    ("BMW", "i4", "electric"):
        "No engine oil or belt. The battery coolant needs changing every 4 years — budget around £300–£500 for this. "
        "Brake fluid is mandatory every 2 years regardless of mileage.",
    ("BMW", "iX1", "electric"):
        "No engine oil or belt. Brake fluid is required every 2 years. Annual tyre checks are recommended given the extra weight.",
    ("BMW", "iX3", "electric"):
        "No engine oil or belt. Service every 2 years. Software updates are applied during service visits.",

    # ── MINI ──────────────────────────────────────────────────────────────────
    ("MINI", "Hatch", "petrol"):
        "The accessory drive belt (not the timing chain) is replaced at 40,000–50,000 miles — this is sometimes confused with a 'timing belt' by garages, so check what exactly was done. "
        "The chain itself is a lifetime item. Annual oil changes are recommended for urban-use cars.",
    ("MINI", "Convertible", "petrol"):
        "Same engine as the Hatch — accessory belt at 40,000–50,000 miles, chain is lifetime. The roof mechanism is checked at full services.",
    ("MINI", "Clubman", "petrol"):
        "Diesel versions share the same rear chain design as BMW diesels — same risk applies. "
        "Annual oil changes are recommended on all MINI engines.",
    ("MINI", "Countryman", "petrol"):
        "Annual oil changes are recommended. Diesel variants have the BMW rear chain design — inspect on examples over 80,000 miles.",
    ("MINI", "Electric", "electric"):
        "No engine oil or belt. Tyres are the main ongoing cost. Brake fluid every 2 years.",

    # ── Toyota / Lexus ────────────────────────────────────────────────────────
    ("Toyota", "Aygo X", "petrol"):
        "A simple, reliable engine — there's very little to go wrong here. "
        "Services alternate between a shorter minor check and a fuller visit each year, so costs vary slightly year to year.",
    ("Toyota", "Yaris", "petrol"):
        "All UK Yaris models are hybrid, so services alternate between a shorter minor service one year and a fuller one the next — costs vary. "
        "Every visit includes a Hybrid Health Check. Brake pads typically last two to three times longer than on a standard petrol, "
        "because the motor does most of the braking at lower speeds.",
    ("Toyota", "Yaris Cross", "petrol"):
        "All UK models are hybrid. Services alternate between a smaller and a fuller check each year. "
        "Brake pads last much longer than usual thanks to regenerative braking — you may not need new pads for the life of the car.",
    ("Toyota", "Corolla", "petrol"):
        "All UK Corollas are hybrid. Services alternate between a minor and a full visit each year. "
        "Brake pads typically last much longer than on a standard petrol.",
    ("Toyota", "C-HR", "petrol"):
        "All UK C-HR models are hybrid. Every service includes a Hybrid Health Check alongside the standard items. "
        "Brake pads wear slowly thanks to regenerative braking.",
    ("Toyota", "RAV4", "petrol"):
        "All UK RAV4 models are hybrid. PHEV versions need an annual high-voltage battery check on top of the standard service — ask your dealer about this cost. "
        "Brake pads last well due to the hybrid system.",
    ("Toyota", "Prius", "petrol"):
        "The hybrid battery is covered by Toyota's warranty up to 100,000 miles or 10 years. "
        "Brake pads last exceptionally long — sometimes for the life of the car. "
        "Services alternate between a minor and a full check each year.",
    ("Toyota", "Land Cruiser", "diesel"):
        "Toyota intentionally specifies a shorter service interval for this diesel engine — don't extend it. "
        "Confirm the exact schedule with your Toyota dealer as it can vary by variant and year.",
    ("Lexus", "UX", "petrol"):
        "Hybrid engine with no belt to replace. Brake pads last much longer than normal due to regenerative braking. "
        "The UX 300e (fully electric) needs annual brake fluid and cabin filter checks.",
    ("Lexus", "NX", "petrol"):
        "PHEV versions need an annual high-voltage battery check alongside the standard service. "
        "Brake pads last well on all hybrid NX variants.",
    ("Lexus", "IS", "petrol"):
        "Reliable hybrid powertrain — no timing belt to worry about. "
        "Chain is considered a lifetime item by Lexus.",
    ("Lexus", "RX", "petrol"):
        "Reliable hybrid drivetrain. Brake pads last much longer than usual. "
        "PHEV versions need a high-voltage battery inspection at each service.",

    # ── Ford ──────────────────────────────────────────────────────────────────
    ("Ford", "Fiesta", "petrol"):
        "On pre-2018 1.0-litre EcoBoost models, the timing belt runs in engine oil — if it fails, it destroys the engine. "
        "Specialists strongly recommend replacing it by 60,000 miles, even if Ford's official figure is higher. "
        "Short trips accelerate degradation. Always replace the tensioner and water pump at the same time. "
        "2018+ Fiestas use a chain and don't have this problem.",
    ("Ford", "Focus", "petrol"):
        "Pre-2018 1.0 EcoBoost models have the same oil-bathed belt issue as the Fiesta — replace by 60,000 miles. "
        "2018+ Focus models use a chain. Diesel models have a conventional dry belt due at around 100,000 miles.",
    ("Ford", "Puma", "petrol"):
        "The 2019+ Puma uses a revised engine with a timing chain — no wet belt concern. "
        "A minor oil pump belt is present but rarely causes issues at normal mileages.",
    ("Ford", "Kuga", "petrol"):
        "1.5 and 2.5 PHEV engines use a chain — no belt to worry about. "
        "PHEV versions need both the petrol engine and electric systems checked at each service.",
    ("Ford", "Mustang Mach-E", "electric"):
        "No engine oil or belt. Software updates are delivered over-the-air. "
        "Tyres wear faster than average due to the car's weight — budget for more frequent replacements.",
    ("Ford", "EcoSport", "petrol"):
        "Pre-2018 1.0 EcoBoost models have the same oil-bathed belt problem as the Fiesta. "
        "Replace by 60,000 miles or 6 years. The EcoSport is discontinued, so parts availability may tighten.",

    # ── Vauxhall ──────────────────────────────────────────────────────────────
    ("Vauxhall", "Corsa", "petrol"):
        "The 1.2 petrol has a well-documented timing belt failure issue — a UK safety recall was issued. "
        "If the belt breaks, it will destroy the engine. Never skip oil changes, as degraded oil accelerates belt wear. "
        "Ask whether the belt has been replaced, and check the recall has been actioned (free at any Vauxhall dealer).",
    ("Vauxhall", "Corsa-e", "electric"):
        "No engine oil or belt. Brake fluid every 2 years. Tyres wear slightly faster than on a petrol Corsa.",
    ("Vauxhall", "Astra", "petrol"):
        "2022+ Astra L models use an updated chain-drive engine — a significant improvement over earlier Vauxhalls. "
        "No timing belt concern on these cars.",
    ("Vauxhall", "Crossland", "petrol"):
        "The 1.2 petrol uses the same oil-bathed belt as the Peugeot 208 and Citroen C3 — a known failure issue with a UK recall. "
        "Check the recall has been completed and ask whether the belt has been changed. Diesel versions use a conventional dry belt.",
    ("Vauxhall", "Grandland", "petrol"):
        "The 1.2 petrol has the same oil-bathed belt issue as the Crossland — check recall history and belt replacement. "
        "PHEV versions need both the petrol engine and electric battery systems checked at each service.",
    ("Vauxhall", "Mokka", "petrol"):
        "The 1.2 petrol Mokka B shares the same oil-bathed belt problem found in several PSA/Stellantis engines — a UK recall was issued. "
        "Check the recall has been done and ask about belt replacement history.",
    ("Vauxhall", "Mokka-e", "electric"):
        "No engine oil or belt. Brake fluid every 2 years. Annual battery health check recommended.",

    # ── Hyundai ───────────────────────────────────────────────────────────────
    ("Hyundai", "i10", "petrol"):
        "Very simple and reliable engine. No known service issues — just keep oil changes and filters up to date.",
    ("Hyundai", "i20", "petrol"):
        "Reliable, low-maintenance engine. Keep to the service schedule and there's very little to go wrong.",
    ("Hyundai", "i20N", "petrol"):
        "As a performance model, brake fluid condition is more important — check it at every service, not just every two years.",
    ("Hyundai", "i30", "petrol"):
        "Generally reliable across all variants. The N version should have brake fluid checked at every service due to performance use.",
    ("Hyundai", "i30N", "petrol"):
        "Performance use means brakes work harder. Brake fluid should be checked and likely replaced at every service — not just on the standard 2-year cycle.",
    ("Hyundai", "Tucson", "petrol"):
        "PHEV versions need the high-voltage battery system checked alongside the standard service — ask your dealer about this cost. "
        "Cabin filter is due every 15,000 miles or 12 months — slightly more frequently than some rivals.",
    ("Hyundai", "Santa Fe", "petrol"):
        "Reliable hybrid and diesel engines. Keep to the 10,000-mile service schedule and there's little to worry about.",
    ("Hyundai", "Ioniq 5", "electric"):
        "The battery coolant needs changing around 4 years in — budget around £500 for this. "
        "No engine oil or timing belt. Tyres wear faster than average due to the car's weight.",
    ("Hyundai", "Ioniq 6", "electric"):
        "Budget for battery coolant at 4 years (around £500) and brake fluid every 2 years. "
        "Tyres wear faster due to the car's weight and the instant torque from the motors.",

    # ── Kia ───────────────────────────────────────────────────────────────────
    ("Kia", "Picanto", "petrol"):
        "Very simple engine with few known issues. Just keep to the service schedule and it should be very reliable.",
    ("Kia", "Stonic", "petrol"):
        "Reliable and low-maintenance. No known engine issues — keep oil changes up to date.",
    ("Kia", "Rio", "petrol"):
        "Simple and reliable. No known timing or service issues — keep to the schedule.",
    ("Kia", "Ceed", "petrol"):
        "Reliable across all variants. The 1.6 diesel also uses a chain, which is unusual — no belt to worry about.",
    ("Kia", "Sportage", "petrol"):
        "2022+ NQ5 Sportages changed to a 10,000-mile service interval — if you're buying an older QL-generation car, the interval was 20,000 miles. "
        "PHEV versions need both systems checked at each service.",
    ("Kia", "Sorento", "petrol"):
        "Petrol hybrid and PHEV versions need both the engine and electric systems checked. "
        "Diesel Sorentos run a longer 20,000-mile interval — make sure you're comparing like for like when checking history.",
    ("Kia", "EV6", "electric"):
        "Budget for battery coolant at 4 years and brake fluid every 2 years. "
        "Tyres wear faster than average due to the instant torque and the car's weight. "
        "An optional annual health check at 10,000 miles is available but not compulsory.",
    ("Kia", "EV3", "electric"):
        "No engine oil or belt. Annual battery health check recommended. Service every 20,000 miles or 2 years.",
    ("Kia", "Niro", "petrol"):
        "Hybrid and PHEV versions run a 10,000-mile service cycle. PHEV owners should also get the electric battery system checked at each service.",
    ("Kia", "Niro EV", "electric"):
        "No engine oil or belt. Budget for brake fluid every 2 years and battery health checks. Service every 20,000 miles or 2 years.",

    # ── Honda ─────────────────────────────────────────────────────────────────
    ("Honda", "Jazz", "petrol"):
        "All UK Jazz models are hybrid. The chain is designed to last the life of the engine — no replacement interval. "
        "Brake pads last longer than on a standard petrol because the motor slows the car in normal driving.",
    ("Honda", "Civic", "petrol"):
        "Very reliable engines. The chain is a lifetime item. Keep to the 12,500-mile schedule and there's very little to go wrong.",
    ("Honda", "HR-V", "petrol"):
        "All UK HR-V models are hybrid. The CVT automatic has a fluid inspection due at the second-year service — worth checking.",
    ("Honda", "CR-V", "petrol"):
        "PHEV versions need a high-voltage battery system check at each service — ask your dealer for the cost. "
        "Chain driven, so no timing belt to worry about.",
    ("Honda", "ZR-V", "petrol"):
        "All UK ZR-V models are hybrid. Reliable drivetrain with no known service issues.",
    ("Honda", "e", "electric"):
        "No engine oil or belt. Brake fluid every 2 years. The Honda e is discontinued, so genuine parts may become harder to source.",

    # ── Nissan ────────────────────────────────────────────────────────────────
    ("Nissan", "Micra", "petrol"):
        "Simple and reliable. The 9,000-mile interval is shorter than most rivals — stick to it and keep the oil fresh.",
    ("Nissan", "Juke", "petrol"):
        "Current F16 Juke uses a chain — reliable and no belt to worry about. "
        "Older F15 generation had a belt-driven engine; check which generation you're looking at.",
    ("Nissan", "Qashqai", "petrol"):
        "The 18,000-mile interval is long — use the correct oil grade and never go beyond 12 months between changes regardless of mileage. "
        "The e-POWER hybrid version has the petrol engine acting as a generator, so oil quality is especially important.",
    ("Nissan", "X-Trail", "petrol"):
        "The variable-compression engine is technically advanced and needs the correct oil spec — never substitute. "
        "The 9,300-mile interval is intentionally short for this engine, so don't stretch it.",
    ("Nissan", "Leaf", "electric"):
        "Check the battery capacity before buying — early 24 kWh models can have lost significant range. "
        "The dealer can show a 12-bar battery health reading on the dashboard. "
        "Services alternate between a cheaper minor and a pricier major visit each year.",
    ("Nissan", "Ariya", "electric"):
        "No engine oil or belt. Battery is covered by an 8-year/100,000-mile warranty. "
        "Budget for brake fluid every 2 years.",

    # ── Mercedes-Benz ─────────────────────────────────────────────────────────
    ("Mercedes-Benz", "A-Class", "petrol"):
        "Mercedes alternates between a Service A and Service B on each visit — Service B is more comprehensive and costs more. "
        "All engines use a chain. Spark plugs and air filter are due around 46,000 miles — worth checking on higher-mileage cars.",
    ("Mercedes-Benz", "B-Class", "petrol"):
        "Service A and B alternating schedule — Service B is more thorough and pricier. Chain engines across the range.",
    ("Mercedes-Benz", "C-Class", "petrol"):
        "Mercedes alternates Service A and Service B. Brake fluid is required every 2 years regardless of mileage or the service indicator.",
    ("Mercedes-Benz", "C-Class", "diesel"):
        "Service A and B alternating. Annual oil changes are recommended by many specialists even if the indicator hasn't triggered. "
        "Brake fluid every 2 years.",
    ("Mercedes-Benz", "E-Class", "petrol"):
        "High-mileage ex-company E-Class cars are common. Service A and B alternating — always verify the full history. "
        "Brake fluid every 2 years.",
    ("Mercedes-Benz", "GLA", "petrol"):
        "Service A and B alternating. All engines use a chain — no belt to worry about.",
    ("Mercedes-Benz", "GLB", "petrol"):
        "Service A and B alternating. Chain engines across the range.",
    ("Mercedes-Benz", "GLC", "petrol"):
        "PHEV versions need a high-voltage battery check on top of the standard Service A/B. Brake fluid every 2 years.",
    ("Mercedes-Benz", "EQA", "electric"):
        "No engine oil or belt. Service every 25,000 miles or 2 years. Brake fluid every 2 years.",
    ("Mercedes-Benz", "EQB", "electric"):
        "No engine oil or belt. Service every 25,000 miles or 2 years.",
    ("Mercedes-Benz", "EQC", "electric"):
        "No engine oil or belt. Battery coolant change is due every 4 years — budget around £400.",

    # ── Renault / Dacia ───────────────────────────────────────────────────────
    ("Renault", "Clio", "petrol"):
        "The 18,000-mile interval is longer than most small cars — use the correct oil spec and don't let it go beyond 12 months.",
    ("Renault", "Clio", "diesel"):
        "Keep to the 18,000-mile schedule. Diesel Clios are relatively rare — verify service history carefully.",
    ("Renault", "Captur", "petrol"):
        "Long 18,000-mile interval means oil quality matters more than most. Use the correct specification and never skip a year.",
    ("Renault", "Megane", "petrol"):
        "Long service intervals — always use the correct oil grade. EDC dual-clutch gearbox fluid should be checked at around 40,000 miles.",
    ("Renault", "Zoe", "electric"):
        "No engine oil or belt. Most Zoes were sold with a battery lease — check whether the battery is owned or leased, "
        "as this affects running costs significantly. Brake fluid every 2 years.",
    ("Renault", "Arkana", "petrol"):
        "Hybrid engine. 18,000-mile interval — use the correct oil grade and don't skip annual changes.",
    ("Dacia", "Sandero", "petrol"):
        "Very simple, low-cost car to service. 18,000-mile intervals — use the correct oil and the Sandero is one of the cheapest cars to keep on the road.",
    ("Dacia", "Duster", "petrol"):
        "Simple and affordable to service. 4WD variants should have the transfer box and diff fluid checked at each major service.",
    ("Dacia", "Spring", "electric"):
        "No engine oil or belt. One of the cheapest EVs to service. Annual check covers brake fluid, cabin filter and tyre condition.",
    ("Dacia", "Jogger", "petrol"):
        "Simple and affordable to run. 18,000-mile intervals. LPG version (if fitted) needs its own fuel system service.",

    # ── Peugeot / Citroen / DS ────────────────────────────────────────────────
    ("Peugeot", "208", "petrol"):
        "The 1.2 petrol has a well-documented timing belt failure issue. The belt runs in engine oil and can shed rubber particles that block the oil pump, "
        "causing engine failure. A UK safety recall was issued. Always check the recall has been actioned and ask whether the belt has been replaced. "
        "Never skip oil changes on this engine.",
    ("Peugeot", "2008", "petrol"):
        "The 1.2 petrol uses the same oil-bathed belt as the 208 — the same known failure risk applies. "
        "Check recall history and belt replacement before buying.",
    ("Peugeot", "308", "petrol"):
        "The 1.2 petrol uses an oil-bathed belt — replace by 60,000 miles or 5 years. "
        "Check the recall has been done. Later 308 III models may have an updated engine — verify with your dealer.",
    ("Peugeot", "3008", "petrol"):
        "1.2 petrol models have the oil-bathed belt issue — check recall and replacement history. "
        "PHEV versions need both the petrol and electric systems checked at each service.",
    ("Peugeot", "5008", "petrol"):
        "1.2/1.6 petrols use an oil-bathed belt — replace by 60,000 miles or 5 years. Check recall and belt history.",
    ("Citroen", "C3", "petrol"):
        "The 1.2 petrol has the same oil-bathed belt problem as the Peugeot 208 and Vauxhall Corsa — UK recall was issued. "
        "Check it's been actioned. Oil changes are especially important on this engine.",
    ("Citroen", "C4", "petrol"):
        "1.2 petrol uses an oil-bathed belt — replace by 60,000 miles or 5 years, and check recall history. "
        "The ë-C4 (electric version) has no belt and needs a 2-yearly EV service.",
    ("Citroen", "C5 Aircross", "petrol"):
        "The 1.2 petrol uses an oil-bathed belt — check recall history and ask about belt replacement. "
        "PHEV versions need both systems checked.",
    ("DS", "DS3 Crossback", "petrol"):
        "The 1.2 petrol uses the same oil-bathed belt as the Peugeot 208 and Citroen C3. "
        "Check the recall has been done and that the belt has been replaced.",
    ("DS", "DS4", "petrol"):
        "The 1.2 and 1.6 petrols use oil-bathed belts — the same issue found across the PSA/Stellantis range. "
        "Replace by 60,000 miles or 5 years.",

    # ── Mazda ─────────────────────────────────────────────────────────────────
    ("Mazda", "2", "petrol"):
        "Simple, reliable engine. Very little to go wrong — just keep oil changes up to date.",
    ("Mazda", "3", "petrol"):
        "Reliable chain-driven engines across the range. No known timing issues. The SKYACTIV-X mild hybrid needs the correct oil spec.",
    ("Mazda", "6", "petrol"):
        "Reliable engine. Keep to the 12,500-mile schedule and there's very little to worry about.",
    ("Mazda", "CX-3", "petrol"):
        "Simple and reliable. No known service concerns beyond keeping to the schedule.",
    ("Mazda", "CX-5", "petrol"):
        "Very reliable across all variants. Diesel versions should have the DPF checked on high-mileage examples.",
    ("Mazda", "CX-30", "petrol"):
        "Reliable engine. The mild-hybrid system requires no additional servicing.",
    ("Mazda", "MX-30", "electric"):
        "No engine oil or belt. Small battery (35 kWh) means real-world range is limited — check battery health before buying.",

    # ── Volvo ─────────────────────────────────────────────────────────────────
    ("Volvo", "XC40", "petrol"):
        "Chain-driven engine — nothing major to worry about on the timing side. "
        "PHEV versions need a high-voltage battery check at each service.",
    ("Volvo", "XC40", "electric"):
        "No engine oil or belt. Tyres wear faster than average due to the weight. Brake fluid every 2 years.",
    ("Volvo", "XC60", "petrol"):
        "PHEV variants are common — they need both the petrol engine and the electric battery system checked at each service, "
        "which adds to the cost. Brake fluid every 2 years regardless of mileage.",
    ("Volvo", "XC90", "petrol"):
        "PHEV versions need both systems checked at each service. Brake fluid every 2 years. "
        "High-mileage ex-fleet XC90s are common — always verify the full service history.",
    ("Volvo", "V40", "petrol"):
        "Chain-driven engine. Keep to the service schedule — not much else to watch out for on this model.",
    ("Volvo", "V60", "petrol"):
        "PHEV variants need both the engine and electric systems checked. Brake fluid every 2 years.",
    ("Volvo", "S60", "petrol"):
        "PHEV versions need both systems checked. Brake fluid every 2 years.",
    ("Volvo", "C40 Recharge", "electric"):
        "No engine oil or belt. Tyres wear faster than average. Brake fluid every 2 years.",
    ("Volvo", "EX30", "electric"):
        "No engine oil or belt. Compact and relatively light for an EV, so tyre wear is better than most. Brake fluid every 2 years.",

    # ── Others ────────────────────────────────────────────────────────────────
    ("Jeep", "Renegade", "petrol"):
        "The 1.0 and 1.3 petrols use a chain — no belt to worry about. The 1.6 diesel has a conventional dry belt.",
    ("Jeep", "Compass", "petrol"):
        "Petrol engines use a chain. The 1.6 diesel has a conventional belt — check the history.",
    ("Jeep", "Avenger", "petrol"):
        "The 1.2 petrol uses the same oil-bathed belt found in Peugeot and Citroen models — the same failure risk applies. "
        "Replace by 60,000 miles or 5 years.",
    ("MG", "3", "petrol"):
        "Simple and affordable to service. No known timing or service issues.",
    ("MG", "ZS", "petrol"):
        "Reliable engine. Keep to the 15,000-mile schedule. The PHEV version needs both systems checked.",
    ("MG", "ZS EV", "electric"):
        "No engine oil or belt. Battery warranty is worth checking. Tyre wear is slightly above average.",
    ("MG", "HS", "petrol"):
        "PHEV versions need both the petrol and electric systems checked at each service.",
    ("MG", "4", "electric"):
        "No engine oil or belt. Check battery health before buying — the MG4 has been through a fast depreciation cycle and many are young enough to still be under warranty.",
    ("BYD", "Atto 3", "electric"):
        "No engine oil or belt. Battery warranty should be checked. Service every 20,000 miles or 2 years.",
    ("BYD", "Seal", "electric"):
        "No engine oil or belt. Service every 20,000 miles or 2 years. Tyres wear faster due to the car's performance and weight.",
    ("Subaru", "Forester", "petrol"):
        "Subaru's 'boxer' horizontally-opposed engine uses a chain on current models. Unique engine layout means servicing should be done by specialists familiar with Subaru engines.",
    ("Subaru", "Outback", "petrol"):
        "Same boxer engine as the Forester. Reliable when serviced correctly — use a Subaru specialist if possible.",
    ("Subaru", "XV", "petrol"):
        "Chain-driven boxer engine. Reliable — keep to the 12,000-mile schedule.",
    ("Porsche", "Cayenne", "petrol"):
        "PHEV versions need the high-voltage battery system checked alongside the standard service. "
        "Brake fluid every 2 years. High-mileage examples often come from fleets — verify full Porsche service history.",
    ("Porsche", "Macan", "petrol"):
        "Porsche maintenance can be expensive — always use a Porsche Centre or Porsche-approved specialist. "
        "No belt to worry about on current engines.",

    # ── Tesla ─────────────────────────────────────────────────────────────────
    ("Tesla", "Model 3", "electric"):
        "No engine oil or belt to worry about. The main things to check annually are: "
        "tyre condition and rotation (every 6,250 miles — Teslas wear tyres fast due to the weight), "
        "brake fluid (replace every 2 years), and cabin air filter (every 2 years). "
        "The A/C desiccant bag needs replacing every 6 years. "
        "Battery degradation on early Model 3s (pre-2021) can be above average — "
        "always ask for a battery health report before buying.",
    ("Tesla", "Model Y", "electric"):
        "No engine oil or belt. Annual checks cover tyres, brake fluid (every 2 years), "
        "cabin filter, and battery health. Model Y tyres wear quickly — budget for replacement "
        "every 15,000–20,000 miles on average. Brake pads last a long time thanks to regenerative braking. "
        "Early build quality issues (panel gaps, water ingress around the tailgate) were common on "
        "2020–2022 examples — inspect carefully before buying.",
    ("Tesla", "Model S", "electric"):
        "Annual inspection from a Tesla Service Centre. Battery coolant should be changed every 4 years. "
        "Older Model S (pre-2016) had documented drive unit bearing failures — always check Tesla service "
        "history before buying. The 12V auxiliary battery can fail without warning; newer models use a "
        "more reliable lithium 12V. Tyre rotation every 6,250 miles is important on this heavier car.",
    ("Tesla", "Model X", "electric"):
        "The most complex Tesla — Falcon Wing doors need regular checking, as door seals and actuators "
        "can develop issues on used examples. Battery coolant every 4 years. Tyre rotation every 6,250 miles "
        "is essential. As a larger, heavier car, tyre wear is higher than on Model 3 or Y. "
        "Always verify any outstanding recalls with Tesla before buying.",

    # ── Polestar ──────────────────────────────────────────────────────────────
    ("Polestar", "2", "electric"):
        "No engine oil or belt — fully electric. Polestar follows a 2-year/20,000-mile service schedule. "
        "Brake fluid every 2 years. First-generation cars (2020–2022) had some software-related range "
        "discrepancies — ask for charging history on early examples. "
        "Battery warranted for 8 years/100,000 miles. Brake pads typically last twice as long as on a petrol car.",
    ("Polestar", "4", "electric"):
        "No engine oil or belt. 2-year/20,000-mile full service. Brake fluid every 2 years. "
        "Newer model (2024+) with limited used market so far. Battery warranted for 8 years/100,000 miles. "
        "Tyre wear is above average due to the performance output and weight of this larger SUV coupe.",

    # ── Suzuki ────────────────────────────────────────────────────────────────
    ("Suzuki", "Swift", "petrol"):
        "Simple, reliable petrol engine with a timing chain — no belt to worry about. "
        "The CVT automatic gearbox (if fitted) needs fluid changes every 30,000 miles — "
        "this is commonly missed on used examples. Suzuki has a strong reliability record; "
        "just keep to the annual service schedule.",
    ("Suzuki", "Vitara", "petrol"):
        "1.4 Boosterjet engine: reliable timing chain. Mild hybrid versions (MHEV) need both the "
        "petrol and 48V systems checked at each service. CVT automatic gearbox fluid should be "
        "changed every 30,000 miles — often overlooked. 4WD transfer case fluid at 60,000 miles "
        "on ALLGRIP variants. Generally very reliable.",
    ("Suzuki", "Jimny", "petrol"):
        "Current generation (2018+) uses a 1.5-litre chain engine — no belt to worry about. "
        "The Jimny is often bought for light off-road use; check the underside for damage if "
        "the car has been used off-road. Gearbox and transfer case fluid should be changed at "
        "60,000 miles. Simple mechanical layout — can be serviced by most independent garages.",
    ("Suzuki", "S-Cross", "petrol"):
        "1.4 Boosterjet chain engine. MHEV (mild hybrid) models have a 48V starter-generator — "
        "both systems need checking at service. CVT gearbox fluid at 30,000 miles is worth "
        "verifying on automatics. 4WD transfer box fluid on ALLGRIP variants. "
        "No major known failure points; reliability is good.",

    # ── Mitsubishi ────────────────────────────────────────────────────────────
    ("Mitsubishi", "Outlander PHEV", "petrol"):
        "Both the petrol engine and the electric motor systems need servicing — don't let either be skipped. "
        "Keep the battery charged regularly; long periods without charging can degrade the pack. "
        "The battery was updated in 2019: older cars have a smaller battery with less electric range. "
        "Brake pads last a long time due to regenerative braking. Known wear points on high-mileage "
        "examples: drive shaft gaiters and rear electric motor bearings.",
    ("Mitsubishi", "Eclipse Cross PHEV", "petrol"):
        "Twin-motor PHEV setup: petrol engine plus two electric motors — both systems need checking at "
        "each service. Keep the battery regularly charged for the best efficiency and to avoid running "
        "purely on petrol. Brake pads last longer than on a pure petrol car. Newer model with fewer "
        "very high-mileage examples on the market yet.",

    # ── Hyundai Kona ──────────────────────────────────────────────────────────
    ("Hyundai", "Kona", "petrol"):
        "1.0 T-GDi: check service history carefully — early engines had direct injection carbon "
        "build-up on inlet valves, causing rough running at idle. The fix is a carbon clean (£150–£300). "
        "1.6 T-GDi (higher-power variants) is more robust. Both use a chain. "
        "MHEV (mild hybrid) models also have a 48V system to check at service.",
    ("Hyundai", "Kona EV", "electric"):
        "The first-generation Kona EV (2018–2021) had a battery recall for potential fire risk — "
        "always verify with the VIN that the recall work was completed before buying. "
        "Second-generation (2023+) is much improved with a longer range. "
        "Brake pads last a long time thanks to regenerative braking. Tyre rotation every 7,500 miles.",

    # ── Kia EV9 ───────────────────────────────────────────────────────────────
    ("Kia", "EV9", "electric"):
        "Large 7-seat fully electric SUV. Heavy vehicle — budget for tyre replacement more "
        "frequently than on a smaller EV. Annual service includes battery health check, "
        "brake fluid every 2 years, and cabin air filter. Kia offers a 7-year/100,000-mile "
        "warranty including the battery. Brake pads typically last twice as long as on a petrol SUV.",

    # ── Toyota bZ4X ───────────────────────────────────────────────────────────
    ("Toyota", "bZ4X", "electric"):
        "Toyota's full EV — annual service with no engine oil changes. There was a wheel bolt recall "
        "on some 2022 models; verify it was addressed before buying. Battery is covered by a "
        "10-year/150,000-mile capacity warranty. "
        "Low running costs and strong build quality typical of Toyota.",

    # ── BMW ───────────────────────────────────────────────────────────────────
    ("BMW", "2 Series", "petrol"):
        "G42 Coupe and F44 Gran Coupe — all current 2 Series use chain engines. BMW's Condition Based "
        "Service can stretch intervals to 18,000 miles, but independent specialists strongly recommend "
        "annual oil changes. No timing belt concerns on any current 2 Series.",
    ("BMW", "i3", "electric"):
        "BMW i3 (2013–2022, now discontinued but still common). Battery degradation can be significant "
        "on high-mileage examples — always ask for a battery state-of-health report before buying. "
        "Range extender (REx) versions also need the petrol system checked. The i3 is lightweight and "
        "carbon-fibre-bodied — avoid examples with unrepaired bodywork or accident damage.",
    ("BMW", "i5", "electric"):
        "BMW's executive EV saloon. No engine oil or belt. 2-year service intervals. "
        "Brake fluid every 2 years. Advanced driver assistance systems need calibration after "
        "any windscreen replacement. Tyre wear is above average due to performance output and weight.",

    # ── Audi additions ────────────────────────────────────────────────────────
    ("Audi", "Q7", "diesel"):
        "3.0 TDI diesel: timing chain — no belt to worry about. At high mileage the 3.0 TDI has "
        "documented injector failures — ask about injector history on cars over 100,000 miles. "
        "Air suspension is standard on most UK Q7s — compressor failures are common and can cost "
        "£500–£1,500 to repair. S-Tronic gearbox fluid at 38,000 miles.",
    ("Audi", "Q8", "petrol"):
        "All petrol and diesel engines use a chain. Air suspension is standard — check compressor "
        "condition before buying. S-Tronic gearbox fluid at 38,000 miles. PHEV versions "
        "need both systems checked. The SQ8 and RS Q8 are more expensive to maintain and insure.",
    ("Audi", "A7", "petrol"):
        "Uses the same drivetrain as the A6 — all chain engines. S-Tronic gearbox fluid at "
        "38,000 miles. MHEV variants need the 48V system checked. Quattro models: check rear "
        "differential fluid at each major service. A reliable executive car when serviced correctly.",
    ("Audi", "e-tron GT", "electric"):
        "High-performance EV with no engine oil or belt. 2-year service intervals. "
        "Brake fluid every 2 years. Tyre wear is very high — budget for premium tyres frequently. "
        "Ask for a battery health report before buying. The two-speed rear transmission is unique — "
        "worth listening for gearbox noise on a test drive.",

    # ── VW additions ──────────────────────────────────────────────────────────
    ("Volkswagen", "Touareg", "diesel"):
        "3.0 TDI V6: timing chain — reliable when serviced correctly. At high mileage, injector "
        "condition matters — check for rough running or excess smoke. Air suspension is standard — "
        "compressor and ride-height sensor failures are a known cost on older examples. "
        "4WD transfer case fluid at 60,000 miles. Full service history is important.",
    ("Volkswagen", "Caddy", "petrol"):
        "1.5 TSI petrol uses a timing belt from the EA211 family — same belt as the Golf and Polo. "
        "Check belt history carefully, especially if the car has been used commercially. "
        "DSG gearbox fluid at 40,000 miles if automatic. Verify service continuity on high-mileage examples.",
    ("Volkswagen", "Caddy", "diesel"):
        "2.0 TDI: timing belt. Belt history is the main thing to verify — particularly on commercial "
        "examples where service may have been stretched. DSG gearbox fluid at 40,000 miles if automatic. "
        "DPF can block on cars used mainly for short journeys.",
    ("Volkswagen", "ID.Buzz", "electric"):
        "Fully electric MPV — no engine oil or belt. 2-year service intervals. Brake fluid every 2 years. "
        "Tyres wear faster than on a smaller EV due to the weight. The 12V auxiliary battery is worth "
        "monitoring — failure prevents the car starting. Battery warranted for 8 years/160,000km.",

    # ── Renault additions ─────────────────────────────────────────────────────
    ("Renault", "Scenic E-Tech", "electric"):
        "No engine oil or belt — fully electric Scenic (2023+). Annual service: brake fluid every "
        "2 years, cabin filter, and battery health check. Battery covered by an 8-year/100,000-mile "
        "warranty. Very low service costs compared to a petrol car.",
    ("Renault", "Megane E-Tech", "electric"):
        "No engine oil or belt — fully electric. Annual service: brake fluid every 2 years, cabin filter, "
        "and battery health check. Battery covered by 8-year/100,000-mile warranty. Good range for the "
        "class. Ask for a battery health report on higher-mileage examples before buying.",
    ("Renault", "Austral", "petrol"):
        "1.2 TCe and E-Tech hybrid (200hp) versions — both use chain-driven engines. "
        "Long 18,000-mile service intervals but annual oil changes are strongly recommended regardless. "
        "The E-Tech full hybrid uses a unique multimode gearbox with no conventional gearbox fluid — "
        "lower overall service costs. Keep to the annual schedule even on low-mileage cars.",

    # ── Ford Ranger ───────────────────────────────────────────────────────────
    ("Ford", "Ranger", "diesel"):
        "2.0 EcoBlue diesel: timing chain — no belt to worry about. DPF can block on trucks used "
        "mainly for short journeys — a regular 30+ minute motorway run keeps it clear. "
        "Transfer case fluid at 60,000 miles. Commercial use is common — verify full service history "
        "and check for signs of heavy load carrying.",

    # ── Mercedes additions ────────────────────────────────────────────────────
    ("Mercedes", "S-Class", "petrol"):
        "All current S-Class engines use a chain. This is a complex car — always verify a complete "
        "Mercedes-Benz service history. Air suspension is standard: check all four corners for level "
        "and smooth operation. Rear-wheel steering (on W223 models) needs annual calibration. "
        "Maintenance costs at an independent garage are significant.",
    ("Mercedes", "GLS", "diesel"):
        "400d diesel: chain engine, generally reliable but EGR and injector faults appear at high "
        "mileage. 450 petrol/MHEV: also chain. Air suspension is standard — compressor failures are "
        "a known cost on older examples. Full Mercedes service history matters here — avoid cars with gaps.",
    ("Mercedes", "EQE", "electric"):
        "No engine oil or belt. 2-year service intervals. Battery coolant should be checked every "
        "4 years. Brake fluid every 2 years. Early software issues affected some cars — check for "
        "outstanding updates. Good battery range for the class. Verify battery health before buying.",
    ("Mercedes", "EQS", "electric"):
        "Flagship EV — no engine oil or belt. Service every 2 years. Battery coolant flush every "
        "4 years. The optional Hyperscreen is complex; verify all zones function on a test drive. "
        "Brake fluid every 2 years. Tyre wear is high on performance variants.",

    # ── Citroen e-C3 ──────────────────────────────────────────────────────────
    ("Citroen", "e-C3", "electric"):
        "Affordable entry-level EV (2024+). No engine oil or belt. Annual service: cabin filter, "
        "tyre check, brake fluid every 2 years. Small battery (44kWh) — verify the real-world range "
        "meets your daily needs before buying. Very low service costs.",

    # ── Land Rover additions ───────────────────────────────────────────────────
    ("Land Rover", "Range Rover Sport", "petrol"):
        "L461 (2022+): 3.0 straight-6 petrol and diesel, both chain. P460e PHEV is very common "
        "in this generation. Annual oil changes are recommended despite the extended service indicator. "
        "Air suspension: rear height sensor failures are common — check for warning lights. "
        "4WD transfer box fluid at 60,000 miles. Full Land Rover service history is essential.",
    ("Land Rover", "Range Rover", "petrol"):
        "L460 (2022+): 3.0 straight-6 engines (chain), P510e PHEV, and P530 V8 "
        "(BMW-sourced 4.4 twin-turbo, also chain). The V8 is more reliable than the diesel for "
        "long-term ownership. Air suspension: failures can cost £1,000–£3,000+. "
        "Full Land Rover service history is non-negotiable. Annual oil changes essential.",

    # ── Smart ─────────────────────────────────────────────────────────────────
    ("Smart", "#1", "electric"):
        "No engine oil or belt — fully electric. Annual service. Smart is now a Mercedes-Geely joint "
        "venture. Brake fluid every 2 years. Battery warranted for 8 years/100,000 miles. "
        "Smart's dealer network is limited in the UK — verify local service availability before buying.",
    ("Smart", "#3", "electric"):
        "No engine oil or belt. Annual service similar to the Smart #1. Brake fluid every 2 years. "
        "Same Mercedes-Geely platform. Battery warranted for 8 years/100,000 miles. "
        "Check local Smart dealer availability for servicing.",

    # ── Honda e:Ny1 ───────────────────────────────────────────────────────────
    ("Honda", "e:Ny1", "electric"):
        "Honda's mass-market EV (2023+). No engine oil or belt. Annual service: brake fluid every "
        "2 years, cabin filter, tyre rotation. Battery health checked at each service. "
        "Real-world range is around 200 miles — verify this meets your daily usage before buying. "
        "Honda's reliability reputation extends to this model.",

    # ── Volvo additions ───────────────────────────────────────────────────────
    ("Volvo", "V90", "petrol"):
        "2.0 B4/B5/B6 mild hybrid engines all use a timing chain — no belt concern. "
        "Identical service requirements to the XC60 and XC90. D4/D5 diesels also use a chain. "
        "Geartronic automatic gearbox fluid should be changed at 60,000 miles.",
    ("Volvo", "S90", "petrol"):
        "Same powertrain family as the XC60/XC90/V90 — chain engines only. Air suspension on "
        "Inscription/Plus variants needs annual checking. Geartronic gearbox fluid at 60,000 miles. "
        "Recharge PHEV versions need both the petrol engine and electric systems checked.",

    # ── CUPRA Tavascan ────────────────────────────────────────────────────────
    ("CUPRA", "Tavascan", "electric"):
        "No engine oil or belt — fully electric CUPRA SUV. 2-year service intervals. "
        "Brake fluid every 2 years. Tyre wear is above average due to performance output. "
        "Battery warranted for 8 years/160,000km. Based on the VW MEB platform — "
        "shares service infrastructure with VW and Skoda EVs.",

    # ── Mazda CX-60 ───────────────────────────────────────────────────────────
    ("Mazda", "CX-60", "petrol"):
        "Mazda's new inline-6 petrol and PHEV platform. Chain-driven engines throughout. "
        "PHEV versions need both the petrol engine and electric systems checked at service. "
        "The inline-6 petrol has been well-received for reliability — no known major issues yet. "
        "Keep to the 12,500-mile schedule and use the correct Mazda-approved oil spec.",
}


def regex_clean(note):
    """Fallback cleaner for notes not in OVERRIDES — strips the worst technical jargon."""
    # Strip parenthetical engine codes
    note = re.sub(r'\s*\([A-Z0-9][A-Za-z0-9\-/]{2,12}(?:/[A-Za-z0-9\-]+)*\)', '', note)
    # Strip "Make UK confirmed/revised/stated"
    note = re.sub(
        r'\b(?:Toyota|Volkswagen|VW|Ford|BMW|Honda|Vauxhall|Peugeot|Hyundai|Kia|Nissan|'
        r'Renault|Dacia|Mazda|Volvo|Mercedes|Audi|Skoda|SEAT|CUPRA|Lexus|Genesis|'
        r'Mitsubishi|Subaru|Jeep|MG|BYD|Porsche|DS|Citroen|ORA|Lynk|Fiat|Alfa|'
        r'Land Rover|Range Rover|Jaguar)\s+UK\s+\w+\.?', '', note, flags=re.IGNORECASE)
    # Strip "timing chain/belt confirmed"
    note = re.sub(r'\btiming (?:chain|belt)\s+confirmed\.?\s*', '', note, flags=re.IGNORECASE)
    # Clean up leftover dashes/spaces
    note = re.sub(r'\s*—\s*—\s*', ' — ', note)
    note = re.sub(r'^[—.\s]+', '', note)
    note = re.sub(r'\s{2,}', ' ', note)
    return note.strip()


def process_csv(path):
    with open(path, newline='', encoding='utf-8') as f:
        reader = csv.DictReader(f)
        fieldnames = reader.fieldnames
        rows = list(reader)

    changed = 0
    for row in rows:
        make  = row.get('make', '').strip()
        model = row.get('model', '').strip()
        fuel  = row.get('fuel', '').strip()
        orig  = row.get('notes', '').strip()

        key = (make, model, fuel)
        if key in OVERRIDES:
            new_note = OVERRIDES[key]
        elif orig:
            new_note = regex_clean(orig)
        else:
            new_note = ''

        if new_note != orig:
            row['notes'] = new_note
            changed += 1

    with open(path, 'w', newline='', encoding='utf-8') as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)

    print(f'✓ {changed} notes updated → {path}')


if __name__ == '__main__':
    process_csv('scripts/service-data/cars.csv')
