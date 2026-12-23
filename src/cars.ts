import data from '../data/cars.json' with { type: 'json' };

export type Car = {
  slug: string;
  make: string;
  model: string;
  /** Asking prices in pounds. `low` and `high` are the 25th and 75th percentiles. */
  price: { median: number; low: number; high: number; adverts: number; fromYear: number; toYear: number };
  /** Results by the year the car was first used. Empty when there is no match in the MOT data. */
  mot: { year: number; passRate: number; medianMiles: number }[];
  /** Recalls by build year. Empty when there is no match in the recall data. */
  recalls: { year: number; count: number; latest: string }[];
};

export type Sort = 'name' | 'price' | 'mot';

export const sources = data.sources;
export const cars = data.cars as Car[];

export const findCar = (slug: string | undefined) => cars.find((car) => car.slug === slug);

/** Average MOT pass rate for the same registration years as the price, or null when there is no data. */
export function motPassRate(car: Car): number | null {
  const years = car.mot.filter(({ year }) => year >= car.price.fromYear && year <= car.price.toYear);
  if (!years.length) return null;
  return years.reduce((total, { passRate }) => total + passRate, 0) / years.length;
}

const normalise = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

const byName = (a: Car, b: Car) => `${a.make} ${a.model}`.localeCompare(`${b.make} ${b.model}`, 'en', { numeric: true });

export function searchCars(query: string, maxPrice: number, sort: Sort): Car[] {
  const term = normalise(query);
  const matches = cars.filter(
    (car) => normalise(car.make + car.model).includes(term) && (!maxPrice || car.price.median <= maxPrice),
  );
  return matches.sort((a, b) => {
    if (sort === 'price') return a.price.median - b.price.median || byName(a, b);
    if (sort === 'mot') return (motPassRate(b) ?? -1) - (motPassRate(a) ?? -1) || byName(a, b);
    return byName(a, b);
  });
}

export const pounds = (amount: number) => `£${amount.toLocaleString('en-GB')}`;
