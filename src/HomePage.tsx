import { useState } from 'react';
import { Link } from 'react-router-dom';
import { motPassRate, pounds, searchCars, type Sort } from './cars.ts';

const budgets = [10000, 15000, 20000, 30000, 50000];

export function HomePage() {
  const [query, setQuery] = useState('');
  const [maxPrice, setMaxPrice] = useState(0);
  const [sort, setSort] = useState<Sort>('name');
  const results = searchCars(query, maxPrice, sort);

  return (
    <main>
      <title>AutoScout: compare used cars</title>
      <h1>Compare used cars</h1>
      <form onSubmit={(event) => event.preventDefault()}>
        <label className="search">
          Make or model
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <label>
          Budget
          <select value={maxPrice} onChange={(event) => setMaxPrice(Number(event.target.value))}>
            <option value={0}>Any price</option>
            {budgets.map((budget) => (
              <option key={budget} value={budget}>
                Up to {pounds(budget)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Sort by
          <select value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
            <option value="name">Name</option>
            <option value="price">Lowest price</option>
            <option value="mot">Best MOT pass rate</option>
          </select>
        </label>
      </form>
      <p role="status">{results.length === 1 ? '1 car' : `${results.length} cars`}</p>
      <ul className="cars">
        {results.map((car) => {
          const passRate = motPassRate(car);
          return (
            <li key={car.slug}>
              <Link to={`/cars/${car.slug}`}>
                <strong>
                  {car.make} {car.model}
                </strong>
                <span>{pounds(car.price.median)}</span>
                <small>{passRate === null ? 'No MOT data' : `${passRate.toFixed(0)}% pass MOT`}</small>
              </Link>
            </li>
          );
        })}
      </ul>
    </main>
  );
}
