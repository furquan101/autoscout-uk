import { calculateReliabilityScore } from '../services/reliabilityEngine.js';

const cars = [
  { car: 'Peugeot 208', year: null, faultYear: 2022 },        // ICE — should get faults
  { car: 'Peugeot e-208', year: null, faultYear: 2022 },      // EV — should get 0 ICE faults
  { car: 'Vauxhall Corsa', year: null, faultYear: 2022 },     // ICE — should get faults
  { car: 'Vauxhall Corsa-e', year: null, faultYear: 2022 },   // EV — should get 0 ICE faults
  { car: 'Renault Zoe', year: null, faultYear: 2022 },        // EV — should get battery faults
  { car: 'Volkswagen Golf', year: null, faultYear: 2022 },    // ICE — 0 faults (old years)
];

console.log('=== fuelType filtering test ===');
for (const car of cars) {
  const r = await calculateReliabilityScore(car, null, null);
  const penalty = r.breakdown.knownFaultPenalty;
  const status = (
    car.car === 'Peugeot 208'      ? (penalty < 0 ? 'PASS' : 'FAIL') :
    car.car === 'Peugeot e-208'    ? (penalty === 0 ? 'PASS' : 'FAIL') :
    car.car === 'Vauxhall Corsa'   ? (penalty < 0 ? 'PASS' : 'FAIL') :
    car.car === 'Vauxhall Corsa-e' ? (penalty === 0 ? 'PASS' : 'FAIL') :
    car.car === 'Renault Zoe'      ? (penalty < 0 ? 'PASS' : 'FAIL') :
    car.car === 'Volkswagen Golf'  ? (penalty === 0 ? 'PASS' : 'FAIL') : '?'
  );
  console.log(`${status}  ${car.car}: faults=${penalty}`);
}
