// One-line summary per budget band. Shared by the /budget-recommendations
// React page and its prerendered HTML (scripts/generateRouteHtml.ts).
export const BUDGET_HINTS: Record<string, string> = {
  'Under £2,500': 'Older runabouts where condition and service history matter more than badge.',
  '£2,500 - £5,000': 'Simple petrol hatchbacks and small city cars with sensible repair costs.',
  '£5,000 - £7,500': 'Reliable superminis and compact family cars with usable mileage.',
  '£7,500 - £10,000': 'The sweet spot for many small used cars and older hybrids.',
  '£10,000 - £12,500': 'Newer hatchbacks with better safety tech and lower mileage.',
  '£12,500 - £15,000': 'Family hatchbacks, compact SUVs, and carefully chosen hybrids.',
  '£15,000 - £20,000': 'Strong choice for newer family cars and early used EVs.',
  '£20,000 - £25,000': 'Premium hatchbacks, efficient hybrids, and better-range electric cars.',
  '£25,000 - £30,000': 'Newer SUVs, executive saloons, and high-confidence EV picks.',
  '£30,000 - £40,000': 'Premium used cars where depreciation can work in your favour.',
  '£40,000 - £50,000': 'High-end models where warranty, history, and running costs are critical.',
  '£50,000 - £75,000': 'Luxury and performance cars with heavy depreciation already absorbed.',
  'Over £75,000': 'Specialist territory where inspection, warranty, and provenance come first.',
};
