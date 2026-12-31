# AutoScout design

How AutoScout looks, moves and sounds. Read it before you change anything people can see or read.

AutoScout helps someone decide whether a used car is worth buying. They're often on a phone, sometimes standing next to the car, and about to spend a lot of money. So the design has one job: give a clear answer they can trust.

## Principles

1. **Verdict first.** Show the answer, then the reason, then the detail. "Avoid this one unless it's very cheap" comes before the fault list.
2. **The car is the picture.** Photos bring the colour. Everything round them is white, grey and one blue.
3. **One main button.** Each page or window has one solid blue button. Everything else is quieter.
4. **Show where a number comes from.** A price, pass rate or rating sits next to its source or date. Never make a figure look more certain than it is.
5. **Even and aligned.** Matching things have matching gaps, and their edges line up.
6. **Plain English.** If a line needs explaining, rewrite it.

## Colour

### Blue

Use the names from `tailwind.config.js`. Older code has the hex value typed in. Swap it for the name when you're already changing that line.

| Name | Value | Use for |
| --- | --- | --- |
| `brand` | `#1c3c95` | Main button, links, chosen tab, key figures, the logo |
| `brand-hover` | `#162f76` | The main button under the cursor |
| `brand-mid` | `#60a5fa` | The middle of the price bar |
| `brand-soft` | `#bfdbfe` | The low end of the price bar |
| `blue-50` | Tailwind | Background of a chosen row or a tip |

A second blue, `#1836b2`, is in some older forms. Don't use it for anything new.

### Greys

| Name | Use for |
| --- | --- |
| `white` | Cards, and the page on most screens |
| `gray-50` | Every other section on the homepage, and small stat boxes |
| `#F2F4F6` | The page behind the cards on a car's page |
| `gray-100` | Card edges and lines inside a card |
| `gray-200` | Edges of inputs and other controls |
| `gray-900` | Headings, names and prices |
| `gray-700` | Reading text |
| `gray-500` | Supporting text. The lightest grey for words |
| `gray-400` | Icons and lines only. At 2.5:1 on white, it's too faint for words |

### Colours with a meaning

Use these only for what they mean, on a pale background with a dark word. Always put a word with the colour, so it isn't the only clue.

| Colour | Means | For example |
| --- | --- | --- |
| Green: `green-50`, `green-700` | Good for the buyer | An above-average MOT pass rate |
| Amber: `amber-50`, `amber-700` | Look closer | "Show what went wrong" |
| Red: `red-50`, `red-600` | Stop, or something broke | A safety recall, an error |

AutoScout has a light theme only.

## Type

The font list is in `index.css`: Google Sans, then Roboto, then the device's own font.

| What | Classes | Size |
| --- | --- | --- |
| Homepage heading | `text-4xl md:text-5xl font-bold tracking-tight` | 36 to 48px |
| Page or section heading | `text-3xl font-bold` | 30px |
| Guide heading | `text-2xl font-bold` | 24px |
| Card group heading, such as "What you'd expect to pay" | `text-xl font-bold` | 20px |
| Car name on its page | `text-xl lg:text-2xl font-normal`, with the trim in bold | 20 to 24px |
| Car name on a card | `text-base font-bold` | 16px |
| Reading text | `text-base leading-relaxed` | 16px |
| Supporting text | `text-sm` | 14px |
| Labels and tags | `text-xs font-medium` | 12px |

- New text is never smaller than 12px. Older cards go down to 10px. Bring those up when you change them.
- Capitals are for short labels above a figure, such as BEST YEAR. Add `tracking-wide`. Never use them for a sentence.
- Homepage section headings are centred. Everything inside a card is left-aligned.

## Space and layout

- Content is at most `max-w-[1280px]`, with `px-6` each side. A car's page goes to `max-w-[1600px]`. Reading pages stop at `max-w-[800px]`.
- Homepage sections have `py-12`, and switch between white and `gray-50`.
- Cards have `p-4` in a row of cars and `p-5` on a car's page. Gaps between cards are `gap-4` in rows and `gap-3` on a car's page.
- A row of cars scrolls sideways, and the next card is cut off so people can see there's more. On a computer it also has round arrow buttons.
- On a phone, everything is one column and the main button is full width.

## Shape and depth

| Part | Corner | Depth |
| --- | --- | --- |
| Card, button, input | `rounded-lg` (8px) | `border-gray-100`, or `shadow-sm` on a grey page |
| Tag | `rounded` (4px) | None |
| Pill or round button | `rounded-full` | `shadow-md` only if it floats |
| Window or phone sheet | `rounded-2xl` | `shadow-xl` |
| Homepage picture | `rounded-[24px]` | `shadow-xl` |

`rounded-[8px]` is the same as `rounded-lg`. Use `rounded-lg`. A card has an edge or a shadow, not both.

## Parts

Use one of these before you make a new one.

| Part | File | Notes |
| --- | --- | --- |
| Header, footer | `components/SiteHeader.tsx`, `SiteFooter.tsx` | On every page except the homepage and a car's page, which have their own headers |
| Logo | `components/BrandLogo.tsx` | Never redraw it. Use `tone="inverse"` on a photo or on blue |
| Car photo | `components/CarImage.tsx` | Handles loading and missing photos. Always 16:10 on a card |
| Fold-out section | `components/Accordion.tsx` | One question or heading each |
| Price bar | `pages/CarPage.tsx` | Pale to dark blue, with the price above its arrow |
| Value over time | `components/DepreciationChart.tsx` | One line, drawn in once |
| Icons | `lucide-react` | 14 to 20px, in the colour of the words beside them |

### Buttons

| Style | Classes | Use for |
| --- | --- | --- |
| Main | `bg-brand text-white hover:bg-brand-hover rounded-lg px-6 py-2.5 font-medium transition-colors` | The one thing to do here |
| On blue | `bg-white text-brand rounded-lg px-6 py-3 font-semibold` | The main button on a blue band |
| Quiet | `border border-gray-200 text-gray-700 hover:bg-gray-50 rounded-lg px-4 py-2` | Anything else |
| Link | `text-brand hover:underline` | Going to another page |

- When a button can't be used yet, make it `bg-gray-200 text-gray-500` and say what's missing.
- On a phone, buttons and links people tap are at least 44px high.
- Show keyboard focus with `focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2`. Never take the outline away without putting this back.

### A car card

From top to bottom: photo, name, generation and year, a line, a two-line summary, one tag, then the price. The whole card is one link. Under the cursor, the shadow grows and the photo zooms to 105%. The card itself doesn't move.

## Movement

- Things arrive with `ease-out-quint` and settle softly. A card fades in and rises 16px over 400ms, 60ms after the one before.
- Colours change over 150ms, windows and sheets open over 300ms, and a photo zooms over 500ms.
- Name what moves, such as `transition-colors`. Don't use `transition-all`.
- Nothing bounces, flashes or loops, apart from a loading state.
- `index.css` turns movement off for people who've asked for less. Check the page still makes sense without it.

## Words

Write like a friend who knows cars: direct, honest and on the buyer's side.

- **Say it straight.** "Right model. Right year. Right price." Short sentences, everyday words, UK English.
- **Give a view, then the proof.** "Good for the money. 87.4% pass their MOT, against 71% for all cars."
- **Name the risk and what it costs.** "Gearbox faults can turn a cheap car expensive", not "transmission issues reported".
- **Never invent.** If we don't know, say so. An estimate is called an estimate, and an old price has its date.
- **Don't scare people or sell to them.** No exclamation marks, no "amazing deal", no jokes about money.
- **Explain car terms once:** wet belt, DPF, V5C, HPI check.
- **Buttons say what happens:** "Get the verdict", "Search a car". Never "Submit".

| Thing | Write | Not |
| --- | --- | --- |
| Price | £10,625 | £10625.00 |
| Price range | £9,031 to £13,281 | £9k-13k |
| Mileage | 30,000 to 50,000 miles, or 30k–50k mi where space is tight | 30000mi |
| Percentage | 87.4% | 87.42% |
| Registration | EF71 PHY | ef71phy |
| Date | 5 April 2026, or April 2026 | 05/04/26 |

Use the same word every time: **MOT pass rate**, **known faults**, **recall**, **asking price** (never "value" for an advert's price), **trim**, **best year**.

## Check your work

1. Run `npm run design:check` with the app open. It takes pictures at 375px and 1440px and measures what it can.
2. Look at every picture. Is it clear what the page is for? Is there one main button? Is anything cut off, touching or uneven?
3. Try a long name (Mercedes-Benz GLC Coupé), a car with no photo, and a car with no price.
4. Use it with only a keyboard.

## Changing this guide

If a rule doesn't fit what you're making, say so and suggest a change here in the same pull request. Don't quietly break it.
