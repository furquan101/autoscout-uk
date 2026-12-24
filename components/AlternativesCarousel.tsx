import React, { useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import CarImage from './CarImage';
import { canonicalizeCarSlug, slugifyCarName, toBaseCarName } from '../utils/carSeo';

interface AlternativesCarouselProps {
  alternatives: string[];
  onCarClick: (carName: string) => void;
}

const AlternativesCarousel: React.FC<AlternativesCarouselProps> = ({ alternatives, onCarClick }) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  
  // Show 3 cards at a time on desktop, adjust for mobile
  const itemsPerView = 3;
  const maxIndex = Math.max(0, alternatives.length - itemsPerView);

  // Reset to start if alternatives change
  useEffect(() => {
    setCurrentIndex(0);
  }, [alternatives]);

  const goToPrevious = () => {
    setCurrentIndex((prev) => Math.max(0, prev - 1));
  };

  const goToNext = () => {
    setCurrentIndex((prev) => Math.min(maxIndex, prev + 1));
  };

  // Get the cars to display
  const visibleCars = alternatives.slice(currentIndex, currentIndex + itemsPerView);
  const hasMore = alternatives.length > itemsPerView;

  if (alternatives.length === 0) {
    return (
      <div className="text-sm text-gray-400 py-4">
        No specific alternatives generated.
      </div>
    );
  }

  return (
    <div className="relative w-full">
      {/* Carousel Container */}
      <div className="flex items-center gap-3 w-full">
        {/* Previous Button */}
        {hasMore && currentIndex > 0 && (
          <button
            onClick={goToPrevious}
            className="shrink-0 w-10 h-10 flex items-center justify-center rounded-full bg-white border border-gray-200 hover:border-gray-300 hover:bg-gray-50 text-gray-600 hover:text-gray-900 transition-all shadow-sm"
            aria-label="Previous alternatives"
          >
            <ChevronLeft size={20} />
          </button>
        )}
        
        {/* Cards Grid */}
        <div className="flex-1 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 w-full">
          {visibleCars.map((car, i) => {
            const canonicalSlug = canonicalizeCarSlug(slugifyCarName(toBaseCarName(car)));
            const className = 'group bg-white border border-gray-200 rounded-[8px] hover:shadow-md transition-all text-left overflow-hidden';
            const content = (
              <>
                {/* Car Image */}
                <div className="relative w-full h-40 overflow-hidden">
                  <CarImage
                    carName={car}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    alt={car}
                    staticImage
                  />
                  <div className="absolute inset-0 bg-[#1c3c95] opacity-0 group-hover:opacity-5 transition-opacity"></div>
                </div>

                {/* Card Content */}
                <div className="p-4">
                  <h4 className="font-semibold text-gray-900 text-base mb-1 group-hover:text-[#1c3c95] transition-colors line-clamp-1">
                    {car}
                  </h4>
                  <p className="text-xs text-gray-500 mb-3">
                    View detailed analysis
                  </p>

                  {/* View Button */}
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[#1c3c95] group-hover:underline">
                      Compare now →
                    </span>
                  </div>
                </div>
              </>
            );

            return canonicalSlug ? (
              <a
                key={`${car}-${currentIndex + i}`}
                href={`/cars/${canonicalSlug}`}
                onClick={(event) => {
                  event.preventDefault();
                  onCarClick(car);
                }}
                className={className}
              >
                {content}
              </a>
            ) : (
              <button
                key={`${car}-${currentIndex + i}`}
                type="button"
                onClick={() => onCarClick(car)}
                className={className}
              >
                {content}
              </button>
            );
          })}
        </div>

        {/* Next Button */}
        {hasMore && currentIndex < maxIndex && (
          <button
            onClick={goToNext}
            className="shrink-0 w-10 h-10 flex items-center justify-center rounded-full bg-white border border-gray-200 hover:border-gray-300 hover:bg-gray-50 text-gray-600 hover:text-gray-900 transition-all shadow-sm"
            aria-label="Next alternatives"
          >
            <ChevronRight size={20} />
          </button>
        )}
      </div>
    </div>
  );
};

export default AlternativesCarousel;
