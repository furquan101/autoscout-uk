# Parkers Fault Gap Audit

Generated: 2026-04-16T13:36:53.184Z
Cars processed: 100

---

## Summary

| Status | Count |
|--------|-------|
| GAP — Parkers has faults missing from knownFaults.json | 25 |
| PARTIAL — some Parkers faults uncovered | 1 |
| COVERED — all Parkers faults already in knownFaults.json | 69 |
| NO PARKERS DATA — no Redis entry | 5 |
| REDIS ERROR | 0 |

---

## Ford Fiesta
**Parkers faults:** ["Clutch wear and failure Clutch wear is not unknown in Fiestas"]
**knownFaults.json match:** PARTIAL (existing entry: Wet Belt Failure (Fiesta, Focus, Puma); EGR Valve, DPF and Injector Failures (Transit, Transit Connect, Transit Custom); 1.0 EcoBoost Coolant Loss and Cylinder Head Failure (Fiesta))
**Candidate to add:** PARTIAL
**Partially covered faults:**
- `Clutch wear and failure Clutch wear is not unknown in Fiestas` (uncovered topics: gearbox, wear)

## Vauxhall Corsa
**Parkers faults:** ["Electrics and gadgets","Listen for rattling timing chains","Clutch wear and gearbox issues"]
**knownFaults.json match:** PARTIAL (existing entry: Wet Belt Failure (Corsa, Crossland); Easytronic automated manual gearbox failures (Corsa, Astra, Meriva); Front Suspension and Throttle Body Failures (Vectra, Signum, Zafira); Injector Seizure and Turbo Failures (Vivaro); 1.4 Turbo Timing Chain Stretch and Oil Consumption (Corsa))
**Candidate to add:** NO (fully covered)

## Volkswagen Golf
**Parkers faults:** ["Knocking front suspension","Timing chain rattles (tsi engines)","Clutch and transmission"]
**knownFaults.json match:** PARTIAL (existing entry: DSG Transmission Mechatronic Failure (Golf); Timing Chain Tensioner Failure (Golf, Passat, Tiguan, Touran); DSG/Automatic Gearbox and Injector Failures (Transporter, Caravelle, Multivan))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `Knocking front suspension` [topics: suspension]

## Ford Focus
**Parkers faults:** ["Electrics Some models can show signs of a charging issue"]
**knownFaults.json match:** PARTIAL (existing entry: Wet Belt Failure (Fiesta, Focus, Puma); Dual Clutch Transmission Issues (Focus III Powershift); EGR Valve, DPF and Injector Failures (Transit, Transit Connect, Transit Custom); 1.0 EcoBoost Coolant Loss and Head Gasket Failure (Focus))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `Electrics Some models can show signs of a charging issue` [topics: electrical]

## Nissan Qashqai
**Parkers faults:** ["Poorly spaced manual gearbox"]
**knownFaults.json match:** PARTIAL (existing entry: CVT Transmission Issues (Qashqai); CVT Transmission Failures (Micra, Note, Juke, Qashqai))
**Candidate to add:** NO (fully covered)

## Mercedes A-Class
**Parkers faults:** ["Diesel particulate filter and AdBlue"]
**knownFaults.json match:** PARTIAL (existing entry: Dual Clutch Transmission Issues (A-Class W176); AdBlue System and 7-Speed Automatic Gearbox Failures (C-Class, E-Class, ML, GL, GLC))
**Candidate to add:** NO (fully covered)

## BMW 3 Series
**Parkers faults:** (none — 12 editorial strings filtered out)
**knownFaults.json entries:** 4
**Candidate to add:** NO

## Ford Puma
**Parkers faults:** ["The automatic gearbox saps some of the fun","Harsh, unforgiving suspension"]
**knownFaults.json match:** PARTIAL (existing entry: Wet Belt Failure (Fiesta, Focus, Puma); EGR Valve, DPF and Injector Failures (Transit, Transit Connect, Transit Custom))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `The automatic gearbox saps some of the fun` [topics: gearbox]
- `Harsh, unforgiving suspension` [topics: suspension]

## Volkswagen Polo
**Parkers faults:** ["Diesel particulate filters","Timing chain issues on 1.2 TSI","Slow electric windows","GTI high oil consumption"]
**knownFaults.json match:** PARTIAL (existing entry: DSG Transmission Issues (Polo); Timing Chain Tensioner Failure (Golf, Passat, Tiguan, Touran); DSG/Automatic Gearbox and Injector Failures (Transporter, Caravelle, Multivan))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `Slow electric windows` [topics: electrical]
- `GTI high oil consumption` [topics: oil]

## Toyota Yaris
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 3
**Candidate to add:** NO

## Audi A3
**Parkers faults:** ["Excellent electric driving range for a PHEV"]
**knownFaults.json match:** PARTIAL (existing entry: Excessive Oil Consumption and Turbo Failures (Q5, Q7, A6, A7); Timing Chain, Oil Consumption and S-Tronic Failures (A4, A5, A6, Q5))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `Excellent electric driving range for a PHEV` [topics: electrical]

## BMW 1 Series
**Parkers faults:** ["Suspension is too firm"]
**knownFaults.json match:** PARTIAL (existing entry: Timing Chain Failure (1 Series, 3 Series, 5 Series, X1, X3); Timing Chain Issues (1 Series, 2 Series, 3 Series, 4 Series); Timing Chain and VANOS Failures (316, 318, 320, 325, 330, X3, X5); N20 2.0 Petrol Timing Chain Guide Failure (1 Series))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `Suspension is too firm` [topics: suspension]

## Mercedes C-Class
**Parkers faults:** ["Suspension problems","Automatic gearboxes"]
**knownFaults.json match:** PARTIAL (existing entry: Rust on Subframe (C-Class W205); AdBlue System and 7-Speed Automatic Gearbox Failures (C-Class, E-Class, ML, GL, GLC))
**Candidate to add:** NO (fully covered)

## Vauxhall Astra
**Parkers faults:** (none — 1 editorial strings filtered out)
**knownFaults.json entries:** 5
**Candidate to add:** NO

## Mini Hatch
**Parkers faults:** (no Parkers data in Redis)
**knownFaults.json entries:** 2
**Candidate to add:** UNKNOWN (no Parkers data)

## Toyota Corolla
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 3
**Candidate to add:** NO

## Hyundai Tucson
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 2
**Candidate to add:** NO

## Kia Sportage
**Parkers faults:** ["Front suspension","Six-speed automatic gearbox","Wear and tear"]
**knownFaults.json match:** PARTIAL (existing entry: Engine Fires (Recall) (Sportage); Engine Seizure and Timing Chain Issues (Sportage, Sorento, Ceed, Proceed))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `Front suspension` [topics: suspension]
- `Six-speed automatic gearbox` [topics: gearbox]
- `Wear and tear` [topics: wear]

## Volkswagen Tiguan
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 3
**Candidate to add:** NO

## Audi Q3
**Parkers faults:** (none — 12 editorial strings filtered out)
**knownFaults.json entries:** 2
**Candidate to add:** NO

## Ford Kuga
**Parkers faults:** (none — 12 editorial strings filtered out)
**knownFaults.json entries:** 3
**Candidate to add:** NO

## BMW 5 Series
**Parkers faults:** ["Thirsty when the battery runs out"]
**knownFaults.json match:** PARTIAL (existing entry: Timing Chain Failure (1 Series, 3 Series, 5 Series, X1, X3); Timing Chain Issues (1 Series, 2 Series, 3 Series, 4 Series); Timing Chain and VANOS Failures (316, 318, 320, 325, 330, X3, X5))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `Thirsty when the battery runs out` [topics: electrical]

## Mercedes GLC
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 1
**Candidate to add:** NO

## Audi A4
**Parkers faults:** ["Very firm suspension"]
**knownFaults.json match:** PARTIAL (existing entry: S tronic Transmission Issues (A4); Excessive Oil Consumption and Turbo Failures (Q5, Q7, A6, A7); Timing Chain, Oil Consumption and S-Tronic Failures (A4, A5, A6, Q5))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `Very firm suspension` [topics: suspension]

## Volkswagen T-Roc
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 2
**Candidate to add:** NO

## Nissan Juke
**Parkers faults:** ["Wear, and tears","Nissan Juke Mk1 manual gearbox","Nissan Juke 1.6-litre turbo (1.6 DIG-T or Nismo)","Suspension components","Nissan Juke Mk1 rust"]
**knownFaults.json match:** PARTIAL (existing entry: CVT Transmission Issues (Juke); CVT Transmission Failures (Micra, Note, Juke, Qashqai))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `Wear, and tears` [topics: wear]
- `Nissan Juke 1.6-litre turbo (1.6 DIG-T or Nismo)` [topics: turbo]
- `Suspension components` [topics: suspension]
- `Nissan Juke Mk1 rust` [topics: rust]

## Peugeot 208
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 3
**Candidate to add:** NO

## Skoda Octavia
**Parkers faults:** ["Dsg auto checks","Timing belts"]
**knownFaults.json match:** PARTIAL (existing entry: DSG Transmission Issues (Octavia III DSG); DSG Dual-Clutch and 1.2 TSI Chain Failures (Superb, Octavia, Yeti, Fabia))
**Candidate to add:** NO (fully covered)

## Honda Civic
**Parkers faults:** ["Marvelous suspension"]
**knownFaults.json match:** PARTIAL (existing entry: Diesel Engine Fuel Dilution (Civic); Petrol Engine Oil Dilution (1.0 VTEC Turbo) (Civic))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `Marvelous suspension` [topics: suspension]

## Toyota RAV4
**Parkers faults:** ["Six-speed manual gearbox","Bodywork and rust"]
**knownFaults.json match:** PARTIAL (existing entry: Diesel Particulate Filter Issues (Auris, Avensis, RAV4, Verso); VVT-i Pulley Rattles (Aygo, Yaris); Injector and Turbocharger Failures (Land Cruiser, Hilux))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `Six-speed manual gearbox` [topics: gearbox]
- `Bodywork and rust` [topics: rust]

## Vauxhall Mokka
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 5
**Candidate to add:** NO

## BMW X1
**Parkers faults:** (none — 12 editorial strings filtered out)
**knownFaults.json entries:** 3
**Candidate to add:** NO

## Mercedes GLA
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 1
**Candidate to add:** NO

## Audi Q5
**Parkers faults:** ["Excellent ride… on optional air suspension","We haven’t tested normal suspension versions"]
**knownFaults.json match:** PARTIAL (existing entry: Excessive Oil Consumption and Turbo Failures (Q5, Q7, A6, A7); Oil Consumption and Turbo Failures (Q5 (8R)); Timing Chain, Oil Consumption and S-Tronic Failures (A4, A5, A6, Q5))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `Excellent ride… on optional air suspension` [topics: suspension]
- `We haven’t tested normal suspension versions` [topics: suspension]

## Land Rover Discovery Sport
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 4
**Candidate to add:** NO

## Range Rover Evoque
**Parkers faults:** (no Parkers data in Redis)
**knownFaults.json entries:** 2
**Candidate to add:** UNKNOWN (no Parkers data)

## Volkswagen Passat
**Parkers faults:** ["Manual gearboxes, petrol and diesel models","Automatic gearboxes: Volkswagen DSG","Passat Mk7 steering and suspension"]
**knownFaults.json match:** PARTIAL (existing entry: DSG Transmission Issues (Passat); Timing Chain Tensioner Failure (Golf, Passat, Tiguan, Touran); DSG/Automatic Gearbox and Injector Failures (Transporter, Caravelle, Multivan))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `Passat Mk7 steering and suspension` [topics: suspension]

## SEAT Leon
**Parkers faults:** ["Dsg servicing","Different suspension"]
**knownFaults.json match:** PARTIAL (existing entry: DSG Transmission Issues (Leon); Carbon Buildup and Timing Chain Issues (Leon, Ateca))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `Different suspension` [topics: suspension]

## Hyundai Kona
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 2
**Candidate to add:** NO

## Kia Niro
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 1
**Candidate to add:** NO

## Suzuki Swift
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 0
**Candidate to add:** NO

## Toyota C-HR
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 4
**Candidate to add:** NO

## Peugeot 3008
**Parkers faults:** ["Dim-witted automatic gearbox"]
**knownFaults.json match:** PARTIAL (existing entry: Wet Belt Failure and Oil Consumption (208, 2008, 308, 3008, 5008); Diesel Particulate Filter Issues (3008); Electrical System and Gearbox Failures (307, 407, 607, 807))
**Candidate to add:** NO (fully covered)

## Renault Clio
**Parkers faults:** ["Suspension wear","Timing chain maintenance","Electrical issues","Gearbox fault","Clogged DPF"]
**knownFaults.json match:** PARTIAL (existing entry: EDC Dual Clutch Transmission Issues (Clio IV EDC); Electrical Faults and ECU Failures (Clio, Megane, Scenic, Laguna, Kangoo); Key Card and Window Regulator Failures (Megane, Scenic, Laguna, Espace); Timing Chain Stretch and Oil Consumption (Clio, Megane, Zoe))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `Suspension wear` [topics: suspension, wear]
- `Clogged DPF` [topics: dpf]

## Citroen C3
**Parkers faults:** ["Jerky auto gearbox"]
**knownFaults.json match:** PARTIAL (existing entry: Wet Belt Failure (C3, C3 Aircross, C4, C5 Aircross, Berlingo); Injector Seizure and Particle Filter Failures (Dispatch, Jumpy, Relay); PureTech 1.2 Petrol Wet Belt Failure (C3 Aircross))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `Jerky auto gearbox` [topics: gearbox]

## Dacia Sandero
**Parkers faults:** (none — 12 editorial strings filtered out)
**knownFaults.json entries:** 0
**Candidate to add:** NO

## Fiat 500
**Parkers faults:** ["Easy-to-use electric roof"]
**knownFaults.json match:** PARTIAL (existing entry: Dualogic Gearbox Failures (500); Injector Seizure and Rust (Ducato))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `Easy-to-use electric roof` [topics: electrical]

## Mazda CX-5
**Parkers faults:** (no Parkers data in Redis)
**knownFaults.json entries:** 2
**Candidate to add:** UNKNOWN (no Parkers data)

## Honda CR-V
**Parkers faults:** (none — 12 editorial strings filtered out)
**knownFaults.json entries:** 1
**Candidate to add:** NO

## Nissan X-Trail
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 2
**Candidate to add:** NO

## Volvo XC40
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 0
**Candidate to add:** NO

## BMW X3
**Parkers faults:** ["Plug-in hybrid electric range could be longer"]
**knownFaults.json match:** PARTIAL (existing entry: Timing Chain Failure (1 Series, 3 Series, 5 Series, X1, X3); Timing Chain Issues (1 Series, 2 Series, 3 Series, 4 Series); Timing Chain and VANOS Failures (316, 318, 320, 325, 330, X3, X5))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `Plug-in hybrid electric range could be longer` [topics: electrical]

## Mercedes GLE
**Parkers faults:** ["Air suspension unsettles ride"]
**knownFaults.json match:** PARTIAL (existing entry: AdBlue System and 7-Speed Automatic Gearbox Failures (C-Class, E-Class, ML, GL, GLC))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `Air suspension unsettles ride` [topics: suspension]

## Audi Q7
**Parkers faults:** (none — 12 editorial strings filtered out)
**knownFaults.json entries:** 2
**Candidate to add:** NO

## Range Rover Sport
**Parkers faults:** (no Parkers data in Redis)
**knownFaults.json entries:** 2
**Candidate to add:** UNKNOWN (no Parkers data)

## Jaguar F-Pace
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 1
**Candidate to add:** NO

## Tesla Model 3
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 1
**Candidate to add:** NO

## Tesla Model Y
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 0
**Candidate to add:** NO

## Hyundai IONIQ 5
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 1
**Candidate to add:** NO

## Kia EV6
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 2
**Candidate to add:** NO

## BMW X5
**Parkers faults:** (none — 12 editorial strings filtered out)
**knownFaults.json entries:** 5
**Candidate to add:** NO

## Mercedes E-Class
**Parkers faults:** ["Most have uncomfortable lowered suspension"]
**knownFaults.json match:** PARTIAL (existing entry: AdBlue System Faults (E-Class W213 Diesel); AdBlue System and 7-Speed Automatic Gearbox Failures (C-Class, E-Class, ML, GL, GLC))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `Most have uncomfortable lowered suspension` [topics: suspension]

## Audi A6
**Parkers faults:** ["Good electric range and potential for low running costs","Firm ride on sports suspension"]
**knownFaults.json match:** PARTIAL (existing entry: Excessive Oil Consumption and Turbo Failures (Q5, Q7, A6, A7); Timing Chain, Oil Consumption and S-Tronic Failures (A4, A5, A6, Q5))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `Good electric range and potential for low running costs` [topics: electrical]
- `Firm ride on sports suspension` [topics: suspension]

## Volkswagen Touareg
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 2
**Candidate to add:** NO

## Land Rover Defender
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 2
**Candidate to add:** NO

## Range Rover
**Parkers faults:** (no Parkers data in Redis)
**knownFaults.json entries:** 2
**Candidate to add:** UNKNOWN (no Parkers data)

## Jaguar E-Pace
**Parkers faults:** (none — 4 editorial strings filtered out)
**knownFaults.json entries:** 0
**Candidate to add:** NO

## Porsche Macan
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 0
**Candidate to add:** NO

## Porsche Cayenne
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 1
**Candidate to add:** NO

## Volvo XC60
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 1
**Candidate to add:** NO

## Volvo XC90
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 0
**Candidate to add:** NO

## Lexus NX
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 0
**Candidate to add:** NO

## Lexus RX
**Parkers faults:** ["Poor suspension control"]
**knownFaults.json match:** PARTIAL (existing entry: Rear Suspension Arm Bush Failures (RX300, RX400h, RX450h))
**Candidate to add:** NO (fully covered)

## Mazda 3
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 0
**Candidate to add:** NO

## Mazda CX-30
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 0
**Candidate to add:** NO

## Honda Jazz
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 1
**Candidate to add:** NO

## Honda HR-V
**Parkers faults:** (none — 12 editorial strings filtered out)
**knownFaults.json entries:** 0
**Candidate to add:** NO

## Toyota Prius
**Parkers faults:** ["OIL CONSUMPTION Some owners treat these cars like a pure EV"]
**knownFaults.json match:** PARTIAL (existing entry: Diesel Particulate Filter Issues (Auris, Avensis, RAV4, Verso); VVT-i Pulley Rattles (Aygo, Yaris); Injector and Turbocharger Failures (Land Cruiser, Hilux))
**Candidate to add:** NO (fully covered)

## Hyundai i30
**Parkers faults:** (none — 4 editorial strings filtered out)
**knownFaults.json entries:** 1
**Candidate to add:** NO

## Kia Ceed
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 1
**Candidate to add:** NO

## Peugeot 2008
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 3
**Candidate to add:** NO

## Renault Captur
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 4
**Candidate to add:** NO

## Citroen C3 Aircross
**Parkers faults:** ["Jerky auto gearbox"]
**knownFaults.json match:** PARTIAL (existing entry: Wet Belt Failure (C3, C3 Aircross, C4, C5 Aircross, Berlingo); Injector Seizure and Particle Filter Failures (Dispatch, Jumpy, Relay); PureTech 1.2 Petrol Wet Belt Failure (C3 Aircross))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `Jerky auto gearbox` [topics: gearbox]

## Dacia Duster
**Parkers faults:** (none — 12 editorial strings filtered out)
**knownFaults.json entries:** 1
**Candidate to add:** NO

## SEAT Ateca
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 1
**Candidate to add:** NO

## Skoda Kamiq
**Parkers faults:** ["DSG transmission could be slicker"]
**knownFaults.json match:** PARTIAL (existing entry: DSG Dual-Clutch and 1.2 TSI Chain Failures (Superb, Octavia, Yeti, Fabia))
**Candidate to add:** NO (fully covered)

## Skoda Karoq
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 1
**Candidate to add:** NO

## Skoda Kodiaq
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 1
**Candidate to add:** NO

## MG ZS
**Parkers faults:** ["Firm suspension"]
**knownFaults.json match:** PARTIAL (existing entry: Software Bugs and Recalls (ZS EV))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `Firm suspension` [topics: suspension]

## MG HS
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 0
**Candidate to add:** NO

## MG MG4
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 1
**Candidate to add:** NO

## Cupra Formentor
**Parkers faults:** (none — 6 editorial strings filtered out)
**knownFaults.json entries:** 0
**Candidate to add:** NO

## Cupra Born
**Parkers faults:** (none — 11 editorial strings filtered out)
**knownFaults.json entries:** 0
**Candidate to add:** NO

## Volkswagen ID.3
**Parkers faults:** ["Big battery models are pricey"]
**knownFaults.json match:** PARTIAL (existing entry: Timing Chain Tensioner Failure (Golf, Passat, Tiguan, Touran); DSG/Automatic Gearbox and Injector Failures (Transporter, Caravelle, Multivan))
**Candidate to add:** YES
**Gap faults (not in knownFaults.json):**
- `Big battery models are pricey` [topics: electrical]

## Volkswagen ID.4
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 3
**Candidate to add:** NO

## Nissan Leaf
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 2
**Candidate to add:** NO

## Nissan Ariya
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 1
**Candidate to add:** NO

## Polestar 2
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 0
**Candidate to add:** NO

## Mercedes EQA
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 1
**Candidate to add:** NO

## Mercedes EQB
**Parkers faults:** (none — 3 editorial strings filtered out)
**knownFaults.json entries:** 1
**Candidate to add:** NO
