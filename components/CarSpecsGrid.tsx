import React from 'react';

interface CarSpec {
  label: string;
  value: string;
}

interface Props {
  mileage?: string;
  year?: string;
  historyCheck?: string;
  engine?: string;
  fuelType?: string;
  transmission?: string;
  bodyType?: string;
  doors?: string;
  seats?: string;
}

const CarSpecsGrid: React.FC<Props> = ({
  mileage,
  year,
  historyCheck,
  engine,
  fuelType,
  transmission,
  bodyType,
  doors,
  seats,
}) => {
  const specs: CarSpec[] = [
    ...(mileage ? [{
      label: 'Mileage',
      value: mileage,
    }] : []),
    ...(year ? [{
      label: 'Year',
      value: year,
    }] : []),
    ...(historyCheck ? [{
      label: 'History check',
      value: historyCheck,
    }] : []),
    ...(engine ? [{
      label: 'Engine',
      value: engine,
    }] : []),
    ...(fuelType ? [{
      label: 'Fuel type',
      value: fuelType,
    }] : []),
    ...(transmission ? [{
      label: 'Transmission',
      value: transmission,
    }] : []),
    ...(bodyType ? [{
      label: 'Body Type',
      value: bodyType,
    }] : []),
    ...(doors ? [{
      label: 'Doors',
      value: doors,
    }] : []),
    ...(seats ? [{
      label: 'Seats',
      value: seats,
    }] : []),
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {specs.map((spec, index) => (
        <div key={index} className="flex flex-col gap-1.5">
          <span className="text-xs text-gray-500 font-semibold uppercase tracking-wide">
            {spec.label}
          </span>
          <span className="text-base font-normal text-gray-900 leading-tight">
            {spec.value}
          </span>
        </div>
      ))}
    </div>
  );
};

export default CarSpecsGrid;
