import { Link, useParams } from 'react-router-dom';
import { findCar, pounds, sources } from './cars.ts';

const formatDate = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Date(date).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });

export function CarPage() {
  const car = findCar(useParams().slug);
  if (!car) {
    return (
      <main>
        <h1>Car not found</h1>
        <Link to="/">See all cars</Link>
      </main>
    );
  }

  const name = `${car.make} ${car.model}`;
  const { price } = car;
  return (
    <main>
      <title>{`${name} | AutoScout`}</title>
      <Link to="/">All cars</Link>
      <h1>{name}</h1>

      <section>
        <h2>Typical asking price</h2>
        <p className="price">{pounds(price.median)}</p>
        <p>
          Half of the adverts were between {pounds(price.low)} and {pounds(price.high)}.
        </p>
        <small>
          {price.adverts} dealer adverts for {price.fromYear} to {price.toYear} cars with 20,000 to 60,000 miles, collected in{' '}
          {formatDate(sources.prices.collected, { month: 'long', year: 'numeric' })}.
        </small>
      </section>

      <section>
        <h2>MOT pass rate by year</h2>
        {car.mot.length ? (
          <table>
            <thead>
              <tr>
                <th>Year</th>
                <th>Pass rate</th>
                <th>Typical mileage</th>
              </tr>
            </thead>
            <tbody>
              {car.mot.toReversed().map((row) => (
                <tr key={row.year}>
                  <td>{row.year}</td>
                  <td>
                    <meter min={0} max={100} value={row.passRate} aria-hidden="true" /> {row.passRate}%
                  </td>
                  <td>{row.medianMiles.toLocaleString('en-GB')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>No MOT data for this model.</p>
        )}
      </section>

      <section>
        <h2>Recalls by build year</h2>
        {car.recalls.length ? (
          <table>
            <thead>
              <tr>
                <th>Year</th>
                <th>Recalls</th>
                <th>Latest</th>
              </tr>
            </thead>
            <tbody>
              {car.recalls.toReversed().map((row) => (
                <tr key={row.year}>
                  <td>{row.year}</td>
                  <td>{row.count}</td>
                  <td>{formatDate(row.latest, { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>No recall data for this model. That does not mean it has never been recalled.</p>
        )}
        <a href="https://www.gov.uk/check-vehicle-recall">Check a car for recalls on GOV.UK</a>
      </section>
    </main>
  );
}
