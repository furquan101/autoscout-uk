/**
 * Markdown content for the static pages (guides + FAQ).
 *
 * The FAQ is imported directly from pages/BuyingCarFAQ.tsx so the live site and
 * the AI-crawler markdown never drift. The guides are summarised from their
 * JSX source — their pages run to ~3,300 lines of JSX + styling, so keeping a
 * hand-authored summary here is cheaper than ripping the rendered DOM and
 * stripping nav/footer chrome. Update these alongside any material edits to
 * the guide pages.
 */

import { faqData } from '../pages/BuyingCarFAQ';

const BASE_URL = process.env.BASE_URL || 'https://autoscout.fyi';

const buildFaqMarkdown = (): string => {
  const lines: string[] = [];
  lines.push('# Used car buying FAQ — AutoScout');
  lines.push('');
  lines.push("Answers to the questions buyers most commonly ask before picking up a used car in the UK. Written for anyone buying their first used car or returning after a long gap.");
  lines.push('');
  lines.push(`Live version: ${BASE_URL}/faq`);
  lines.push('');
  faqData.forEach(({ question, answer }) => {
    lines.push(`## ${question}`);
    lines.push('');
    lines.push(answer);
    lines.push('');
  });
  return lines.join('\n');
};

export const FAQ_CONTENT = buildFaqMarkdown();

export const GUIDE_CONTENT: Record<string, string> = {
  'reliability-data': `# Reliability data — how AutoScout scores UK used cars

Live version: ${BASE_URL}/guides/reliability-data

AutoScout's reliability scores come from 33 million DVSA MOT tests — the complete UK MOT dataset from 2005 onward, released annually by the Department for Transport. For every model and generation we analyse:

- **First-test pass rate**: how often a car of that model, at its first MOT, passes without advisories. A strong proxy for build quality in the first three years of ownership.
- **Three-year-test pass rate**: how the car holds up once out of warranty. This is where mass-market cars separate from premium ones.
- **Fail reasons**: the most common reasons tests are failed, normalised by mileage band. Reveals the expensive faults that tend to arrive at 50,000–80,000 miles.
- **Advisory rate**: even a passed MOT can flag advisories (brakes, tyres, corrosion, suspension). We count these because they predict the next year's repair bill.

## What "Good / Fair / Poor" means

- **Good** — first-test pass rate above the segment average, three-year pass rate still competitive, no clustered fail reasons above the expected baseline.
- **Fair** — roughly in line with the segment average. Reliable enough for most buyers, but shop on service history and condition.
- **Poor** — measurably below the segment average, usually because of one or two recurring faults (wet belt, DPF blockage, EGR failure, turbo, electrics). We flag the specific fault on each car's page.

## Why MOT data beats surveys

Owner-satisfaction surveys (JD Power, Which?) rely on self-reported memory and small samples — a few thousand responses per brand. The MOT dataset is the entire UK fleet: around 40 million annual tests, with binary pass/fail and a free-text failure reason for every failed item. That makes it resistant to recall bias and skew from enthusiast owners.

## Combining reliability with depreciation

A cheap unreliable car often costs more over three years than a reliable one a few thousand pounds dearer. Each car report combines the reliability score with a depreciation forecast and typical repair costs for the common faults, producing a single "total cost to own" view.

Data sources: DVSA MOT history (gov.uk), AutoTrader UK pricing, CAP / Glass's Guide depreciation logic, manufacturer recall data.
`,

  'check-paperwork': `# How to check the paperwork before you buy a used car

Live version: ${BASE_URL}/guides/check-paperwork

The five documents that matter most when buying a used car in the UK, and the red flags that should make you walk away.

## V5C (logbook)

The single most important document.

- The seller's name and address on the V5C should match the ID they show you. If they don't, ask why. A recently moved owner is fine if they can explain; a "selling on behalf of a friend" story is a classic clone warning.
- The 11-digit V5C reference number lets you tax the car on gov.uk — get the seller to let you verify this before handing over money.
- Missing V5C? Walk away. Applying for a duplicate takes weeks and a missing V5C is a staple of stolen cars and finance-fraud cases.

## MOT certificates and MOT history

- Check gov.uk/check-mot-history for free — you'll see every test, mileage at the time of test, advisories, and any failures.
- Look for mileage that jumps backwards or sits still for years — a red flag for clocking.
- Recurring advisories on the same item (brakes, suspension, corrosion) usually means it was never fixed.

## Service history

- Full franchised history is best for cars under six years old. A mix of franchised and independent is normal after that.
- Stamps in a service book must match the dates in any invoices. Invoices alone without stamps are still evidence — stamps alone aren't.
- A cambelt / wet belt change on the correct schedule is the single highest-value service record for a modern small engine.

## HPI / finance / write-off check

- £20 for HPI, Experian Car History or the RAC check. It shows whether the car is stolen, has outstanding finance, is a Category A/B/S/N write-off, or has a mileage anomaly.
- Around 1 in 3 UK used cars has something flagged. Don't skip it, even if the dealer has shown you their own check.

## Tax, insurance, and handover

- You must tax the car before driving it away. Use the V5C reference on gov.uk/vehicle-tax.
- Insurance needs to be in place before you move the car — even on a dealer's forecourt. Driving uninsured is six points and a £300+ fine, on top of whatever the other driver's insurer hits you with.

## When to walk away

- V5C with "on behalf of" a family member or friend.
- A price significantly below market value for a car in apparently good condition.
- Seller refuses to let you run a history check or take the car to an independent garage.
- VIN on the car (windscreen, door post, engine bay) doesn't match the V5C.

If any of these apply, politely thank them for their time and leave. A good used car is worth waiting for.
`,

  'daylight-inspection': `# Daylight inspection — what to check on a used car in natural light

Live version: ${BASE_URL}/guides/daylight-inspection

Never inspect a used car under forecourt lights at night. Showroom lighting hides swirl marks, bad paintwork, filler, and rust. Everything you see on a cloudy day is what a buyer of that car sees two years from now. Visit the dealer on a dry daylight appointment.

## Paintwork

- Stand at each corner and sight down the side — ripples, waves, or a mismatched sheen means the panel has been repainted or filled after an accident.
- Mismatched orange peel texture between panels is a giveaway for body repairs.
- Check panel gaps — consistent on all four corners? Anywhere they're tight or wide suggests the shell was distorted and re-squared.

## Under the car (phone torch + mirror)

- Look under the engine for wet or crusty oil — a small weep is common, a pool is not.
- Brake discs should have a mirror finish in the pad track and a thin rust band at the edge. Deep grooves mean pads past their prime.
- Check the inside of the wheel arches for rust bubbles around the seam welds — expensive when they spread.
- Sills and jacking points — poke gently. Any crunch means structural rust.

## Under the bonnet

- Check the oil dipstick. Amber and clean = recent service. Black and sooty = overdue. Frothy or beige = head gasket (walk away).
- Coolant reservoir should be the right colour (pink, blue or green — matching the cap) and between min/max when cold.
- Battery terminals should be clean, not powdery. Green/white crust means a slow leak.
- Look for recent part replacements — new hoses, new parts in an otherwise weathered engine bay can mean recent trouble.

## Tyres

- All four tyres should be the same make and model. Mismatched pairs are a bargaining chip: matching quality tyres cost £400–£600 a set.
- Tread wear should be even across the width. Cupping, uneven wear, or a feathered edge means suspension trouble.
- Date codes on the sidewall (the 4-digit DOT code) — tyres over six years old perish even with tread left.

## Interior

- Sit in the driver's seat and check wear on the bolster, steering wheel rim, and pedal rubbers. Heavy wear on a "low-mileage" car is a clocking red flag.
- Work every switch: windows, mirrors, heated seats, air con (cold in under a minute = good), DAB radio, reversing camera.
- Warning lights — start the car, nothing should stay lit. An ABS or engine light that "comes on intermittently" is usually a fault waiting to become expensive.

## Test drive

- Drive for at least 20 minutes, including a motorway stretch.
- Brakes: pedal firm, no pulling to one side, no grinding or vibration.
- Steering: centred, no wandering, returns to straight after a bend.
- Gearbox: smooth through every gear. Manuals — no baulking into 2nd. Autos — no jerky changes or flared revs.
- Listen with the radio off.

If anything feels wrong, trust that feeling.
`,

  'mileage': `# Mileage on a used car — what's normal, what's a red flag

Live version: ${BASE_URL}/guides/mileage

The UK average is about 7,000 miles a year. That single number anchors everything on this page.

## The 7,000-mile benchmark

Rough rule for what's "normal":

- 1-year-old: 7,000–10,000 miles
- 3-year-old: 20,000–30,000 miles
- 5-year-old: 35,000–45,000 miles
- 8-year-old: 55,000–70,000 miles
- 10-year-old: 70,000–90,000 miles

A car at or below the average for its age isn't automatically better. What matters is how the miles were used and how the car was looked after.

## Why high mileage is often misunderstood

Motorway miles are easy miles. A five-year-old with 80,000 motorway miles can be in better mechanical shape than a three-year-old on 25,000 short urban runs — cold-start wear, DPF blockages, and short-trip corrosion hit city cars harder than fleet cars on the M6.

High-mileage cars with full service history, even tyres, and no advisories at MOT are often the best-value buy in a segment. Low mileage is only a bonus when everything else checks out.

## Low mileage can be a red flag

- A car that's done less than 4,000 miles a year has probably sat on short trips. Check the exhaust for condensation, the battery for sulfation, and the DPF history on a diesel.
- "Low mileage, garage-kept, one-lady-owner" is sometimes true, often a cover story for a car that was rarely serviced because it was rarely driven.
- Very low recorded mileage on an older car is also the classic clocking profile.

## Electric cars — mileage doesn't matter, battery does

Modern EV traction batteries are warrantied for 100,000 miles or 8 years — higher mileage isn't the issue buyers fear it is. What matters is battery state of health (SoH):

- 90%+ SoH — basically as-new.
- 85–90% — normal for a 3–5 year old EV.
- Below 80% — range will be noticeably shorter, resale value hit.

Ask the dealer for a battery health certificate or take the car to a specialist for a SoH test before buying. Independent testers in the UK charge £50–£150 and produce a report in an hour.

## Clocking

Clocking — winding the odometer back — is still common, especially on high-value SUVs and vans. UK estimates put 1 in 14 used cars as clocked.

How to spot it:

- MOT history at gov.uk/check-mot-history shows recorded mileage at every test. Any step back, or a long flat period on an otherwise daily-driver car, is a warning.
- Wear on the driver's seat bolster, steering wheel rim, gear lever, and pedal rubbers should match the mileage.
- Service stamps and invoices both record mileage — they should be consistent and rising.
- A professional history check (HPI, RAC) will flag mileage anomalies.

If the paperwork and the car don't agree, walk away.

Sources: DVSA MOT history, Department for Transport annual mileage statistics.
`,

  'service-history': `# Service history — why it's the single most important paperwork

Live version: ${BASE_URL}/guides/service-history

A car's service history tells you more than any photo, spec sheet, or conversation with the seller. It's the evidence that the previous owner spent money keeping the car healthy instead of running it into the ground.

## What "full service history" actually means

- Every manufacturer-specified service completed on schedule — every 12 months or set mileage, whichever comes first.
- Each service stamped in the service book, or logged in the dealer's electronic service record, or supported by dated invoices listing mileage and parts.
- The right oil grade used every time (listed on the invoice).
- Cambelt or wet belt replaced at or before the manufacturer's interval — usually 60,000–80,000 miles or 4–5 years.

Partial or gap-filled service history is fine on a cheap older car. On anything priced above £10k, expect full history and discount the price if it's not there.

## Green flags

- Invoices from a franchised main dealer or respected independent, with the car's reg number on them.
- Consistent mileage progression across stamps and invoices.
- Evidence of scheduled work: cambelt, brake fluid, coolant, DSG oil, spark plugs, air filters.
- Recent MOT with no or very few advisories.

## Red flags

- A cluster of stamps on the same day or week — "service history refreshed before sale" by a dealer who bought a neglected car.
- Gap of 2+ years with no service record.
- Cambelt interval exceeded with no replacement on record.
- Service book doesn't match the dealer's online service record (many brands publish history in the manufacturer's app).

## Why missing history matters

Skipped services show up later as expensive repairs:

- **Engine problems**: sludge from skipped oil changes wrecks bearings, turbos, and variable-valve systems. A fresh engine on a modern petrol is £4,000–£8,000.
- **Timing belt failure**: a snapped belt on an interference engine bends valves. £1,500–£3,500 in the best case, a new engine in the worst.
- **Gearbox issues**: DSG and other wet-clutch gearboxes need their oil and filter changed at specified intervals. Miss it and you're looking at £2,000+ for a rebuild.
- **Cooling system**: old coolant becomes acidic, eats water pumps and head gaskets. £1,500–£3,000 to fix.

## What to do if service history is missing

1. Drop the price. A car with no history is worth 15–25% less than the same car with full history.
2. Get a pre-purchase inspection at an independent specialist (RAC, AA, or a marque specialist). £180–£250 and well spent.
3. Plan to pay for a full service immediately: oil, filters, brake fluid, coolant, plus cambelt or DSG oil if due. Budget £500–£1,200.
4. If the car is a modern turbocharged engine (VW EA211 1.0/1.4 TSI, Ford 1.0 EcoBoost, PSA 1.2 PureTech), no service history is a hard no. The wet-belt failure mode on these engines is too expensive to take a chance on.

Service history is the cheapest insurance in the used car market. Buyers who demand it pay less over three years than buyers who don't.
`,

  'chinese-electric-cars': `# Chinese electric cars on the UK market — buyer's guide

Live version: ${BASE_URL}/guides/chinese-electric-cars

Chinese-brand EVs have gone from curiosity to mainstream on UK driveways inside five years. BYD, MG (SAIC), Polestar, GWM Ora, Omoda, Jaecoo, BYD Seal, XPeng, Nio, Zeekr and Leapmotor all sell in the UK in 2026, and the value proposition is unambiguous: longer warranties, newer battery chemistry (LFP), and sticker prices 15–30% below comparable European-brand EVs.

## Who the main brands are

- **BYD** — World's biggest EV maker. Atto 3, Seal, Dolphin, Seal U all strong sellers. Builds its own batteries (Blade LFP) and motors.
- **MG (SAIC)** — British heritage, Chinese ownership since 2007. MG4, MG5, ZS EV dominate on price.
- **Polestar** — Geely-owned (China + Sweden). Premium positioning, built in China.
- **GWM / Ora** — Great Wall Motor. Funky Cat / Ora 03 and 07.
- **Omoda / Jaecoo** — Chery sub-brands. E5 and similar.
- **XPeng, Nio, Zeekr, Leapmotor** — Premium/luxury, newer to the UK.

## Why the pricing is better

- Vertical integration: BYD and SAIC make batteries, motors and electronics in-house. Not paying a margin to Bosch and CATL.
- Lower manufacturing cost base and mature Chinese EV supply chain.
- Targeted EU/UK strategy: discounts on top of list price are common from franchised dealers in 2026.

## LFP vs NMC — the battery chemistry question

Most Chinese EVs use **LFP** (lithium iron phosphate) chemistry. Advantages:

- Longer cycle life — typically 3,000–5,000 full charge cycles before 80% SoH, vs 1,500–2,500 for NMC.
- Safer thermal behaviour — much lower fire risk.
- Happy to charge to 100% daily without degradation.

Disadvantages:

- Lower energy density — heavier for the same range.
- Cold-weather range penalty is worse than NMC. A heat pump (check the spec) makes a huge difference at sub-zero.

For a used buyer, LFP is a strong plus: the car will hold battery health longer and charging habits don't matter as much.

## Warranty — the standout advantage

Most Chinese EVs come with a **7-year or 8-year full-vehicle warranty** new, plus the 8-year/100,000-mile battery warranty that's standard across the industry. This transfers to subsequent owners, so a 3-year-old used MG4 or BYD Seal still has 4–5 years of warranty left — significantly better than a used Tesla, VW ID., Kia or Hyundai of the same age.

## What to check when buying used

1. Battery state of health (SoH) — as per the mileage guide. Most brands can pull this in their app; independent testers charge £50–£150.
2. Software update history — EV infotainment ages fast. Confirm the car is on the latest firmware.
3. Heat pump fitted — check the brochure for that trim year. Without one, winter range is 20–30% down.
4. Sat nav / maps — some Chinese EVs need a subscription for over-the-air map updates after year 3.
5. Warranty transfer — confirm with the brand's UK arm that the warranty moved over properly.
6. Parts availability — BYD, MG and Polestar have mature UK parts networks. Newer brands (XPeng, Nio, Zeekr, Leapmotor) are still building theirs — factor in longer repair lead times.

## Tariffs and residual values

The EU introduced provisional countervailing tariffs on Chinese EVs in late 2024. The UK has so far not matched them. New-car prices in the UK have been unaffected, and used values have held up well — the value proposition is still dominant.

That said: residual values for newer brands with smaller UK parking fleets are thinner. Stick with BYD, MG or Polestar for the safest 3-year resale.
`,
};
