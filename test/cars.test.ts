import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cars, findCar, motPassRate, searchCars } from '../src/cars.ts';

test('every car has a unique slug and a sensible price range', () => {
  assert.equal(new Set(cars.map((car) => car.slug)).size, cars.length);
  for (const { slug, price } of cars) {
    assert.ok(price.low > 0 && price.low <= price.median && price.median <= price.high, slug);
  }
});

test('search ignores case, spaces and punctuation', () => {
  assert.deepEqual(searchCars('ID3', 0, 'name').map((car) => car.slug), ['volkswagen-id-3']);
  assert.ok(searchCars('ford FIESTA', 0, 'name').some((car) => car.slug === 'ford-fiesta'));
  assert.deepEqual(searchCars('zzzz', 0, 'name'), []);
});

test('budget and price sorting work together', () => {
  const prices = searchCars('', 10000, 'price').map((car) => car.price.median);
  assert.ok(prices.length > 0 && prices.every((price) => price <= 10000));
  assert.deepEqual(prices, prices.toSorted((a, b) => a - b));
});

test('cars without MOT data sort last and have no pass rate', () => {
  const last = searchCars('', 0, 'mot').at(-1)!;
  assert.equal(motPassRate(last), null);
  assert.ok(motPassRate(findCar('ford-fiesta')!)! > 80);
});
