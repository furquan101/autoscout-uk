import React, { useState } from 'react';
import { ChevronUp, ChevronDown } from 'lucide-react';

interface PriceGaugeProps {
  targetPrice: number;
  marketAverage: number;
  priceDifference?: number;
  trimName?: string; // e.g., "Icon Tech", "Design", "Excel"
}

const PriceGauge: React.FC<PriceGaugeProps> = ({ targetPrice, marketAverage, trimName }) => {
  // Validate inputs
  const isValidPrice = (price: number): boolean => {
    return price !== null && 
           price !== undefined && 
           !isNaN(price) && 
           isFinite(price) && 
           price > 0;
  };

  if (!isValidPrice(targetPrice) || !isValidPrice(marketAverage)) {
    return (
      <div className="bg-white rounded-lg shadow-sm border border-gray-100">
        <div className="p-8 text-center bg-gray-50 rounded-lg border border-gray-200 border-dashed mx-6 my-6">
          <p className="text-sm text-gray-600 font-medium mb-1">Price data unavailable</p>
          <p className="text-xs text-gray-500">Unable to calculate price comparison for this model</p>
        </div>
      </div>
    );
  }

  const [isExpanded, setIsExpanded] = useState(true);

  // Calculate price ranges
  // Good range: marketAverage ± £500 (or 10% if that's larger)
  const threshold = Math.max(500, marketAverage * 0.1);
  const goodPriceMin = Math.max(0, marketAverage - threshold);
  const goodPriceMax = marketAverage + threshold;
  
  // Typical range: from good max to marketAverage + 2*threshold
  const typicalPriceMin = goodPriceMax;
  const typicalPriceMax = marketAverage + (threshold * 2);
  
  // High range: above typical
  const highPriceMin = typicalPriceMax;

  // Determine overall range for the bar
  // Show from goodPriceMin to highPriceMin + threshold to include all segments
  const minPrice = goodPriceMin;
  const maxPrice = highPriceMin + threshold;
  const totalRange = maxPrice - minPrice;

  // Calculate segment boundaries as percentages
  const goodSegmentEnd = (goodPriceMax - minPrice) / totalRange;
  const typicalSegmentStart = (typicalPriceMin - minPrice) / totalRange;
  const typicalSegmentEnd = (typicalPriceMax - minPrice) / totalRange;
  const highSegmentStart = (highPriceMin - minPrice) / totalRange;

  // Calculate segment widths as percentages
  const goodWidth = Math.max(0, Math.min(1, goodSegmentEnd)) * 100;
  const typicalWidth = Math.max(0, Math.min(1, typicalSegmentEnd - typicalSegmentStart)) * 100;
  const highWidth = Math.max(0, (1 - highSegmentStart) * 100);

  // Normalize widths to ensure they sum to 100%
  const totalWidth = goodWidth + typicalWidth + highWidth;
  const normalizedGoodWidth = totalWidth > 0 ? (goodWidth / totalWidth) * 100 : 33.33;
  const normalizedTypicalWidth = totalWidth > 0 ? (typicalWidth / totalWidth) * 100 : 33.33;
  const normalizedHighWidth = totalWidth > 0 ? (highWidth / totalWidth) * 100 : 33.34;

  // Calculate position of target price on the bar (0 to 1)
  const position = Math.max(0, Math.min(1, (targetPrice - minPrice) / totalRange));

  // Determine which segment the target price falls into
  const getPriceStatus = () => {
    if (targetPrice <= goodPriceMax) {
      return { 
        status: 'good', 
        message: `£${targetPrice.toLocaleString()} is a good price`,
        title: 'Prices are currently good for your search'
      };
    } else if (targetPrice <= typicalPriceMax) {
      return { 
        status: 'typical', 
        message: `£${targetPrice.toLocaleString()} is typical`,
        title: 'Prices are currently typical for your search'
      };
    } else {
      return { 
        status: 'high', 
        message: `£${targetPrice.toLocaleString()} is high`,
        title: 'Prices are currently high for your search'
      };
    }
  };

  const priceStatus = getPriceStatus();

  // Calculate transition point positions for labels
  const goodToTypicalPosition = (goodPriceMax - minPrice) / totalRange;
  const typicalToHighPosition = (typicalPriceMax - minPrice) / totalRange;

  return (
    <div className="bg-white rounded-lg shadow-sm overflow-hidden border border-gray-100">
      {/* Header with title and chevron */}
      <div className="p-6 pb-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1">
            <h3 className="text-lg font-semibold text-gray-900 mb-2 leading-snug">
              {priceStatus.title}
            </h3>
            <p className="text-sm text-gray-600 leading-relaxed">
              The typical price range for similar cars usually costs between £{Math.round(goodPriceMin).toLocaleString()} - £{Math.round(typicalPriceMax).toLocaleString()}.
            </p>
          </div>
          <button
            onClick={() => setIsExpanded(!isExpanded)}
            className="shrink-0 p-2 hover:bg-gray-100 rounded-lg transition-all duration-200 ease-out focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
            aria-label={isExpanded ? 'Collapse price gauge' : 'Expand price gauge'}
            aria-expanded={isExpanded}
          >
            {isExpanded ? (
              <ChevronUp size={20} className="text-gray-500 group-hover:text-gray-700 transition-colors" />
            ) : (
              <ChevronDown size={20} className="text-gray-500 group-hover:text-gray-700 transition-colors" />
            )}
          </button>
        </div>
      </div>

      {/* Price bar section with smooth transition */}
      {isExpanded && (
        <div className="px-6 pb-6 animate-[fadeIn_200ms_ease-out]">
          <div className="relative w-full" style={{ height: '130px' }}>
            {/* Today label with estimated price above the bar */}
            <div
              className="absolute transform -translate-x-1/2 flex flex-col items-center z-10"
              style={{
                left: `${position * 100}%`,
                top: '-2px'
              }}
            >
              <div className="text-[10px] text-gray-500 font-medium mb-1">TODAY</div>
              <div className="text-base font-bold text-gray-900">
                £{targetPrice.toLocaleString()}
              </div>
              {trimName && (
                <div className="text-xs text-gray-600 font-medium mt-1 bg-white px-2 py-0.5 rounded border border-gray-200">
                  {trimName}
                </div>
              )}
            </div>

            {/* Arrow tag pointing to estimated price position - positioned above the bar */}
            <div
              className="absolute transform -translate-x-1/2 flex flex-col items-center z-10"
              style={{
                left: `${position * 100}%`,
                top: '45px'
              }}
            >
              {/* Downward-pointing triangle arrow */}
              <div className="w-0 h-0 border-l-[6px] border-r-[6px] border-t-[8px] border-transparent border-t-[#1c3c95]"></div>
            </div>

            {/* Horizontal bar with three segments - blue branding shades - Absolute positioning to force layout */}
            <div 
              className="absolute left-0 right-0 flex h-6 rounded-[4px] overflow-hidden"
              style={{ top: '80px' }}
            >
              {/* Good price segment (left - lighter blue) */}
              <div 
                className="h-full"
                style={{ 
                  width: `${normalizedGoodWidth}%`,
                  backgroundColor: '#93c5fd' // blue-300 (lighter blue)
                }}
              />
              {/* Typical price segment (middle - medium blue) */}
              <div 
                className="h-full"
                style={{ 
                  width: `${normalizedTypicalWidth}%`,
                  backgroundColor: '#60a5fa' // blue-400 (medium blue)
                }}
              />
              {/* High price segment (right - darker blue) */}
              <div 
                className="h-full"
                style={{ 
                  width: `${normalizedHighWidth}%`,
                  backgroundColor: '#1c3c95' // brand blue (darker blue)
                }}
              />
            </div>

            {/* Price labels at bar ends - consistent style */}
            <div 
              className="absolute left-0 right-0 flex justify-between"
              style={{ top: '108px' }}
            >
              <div className="text-xs font-medium text-gray-700 whitespace-nowrap">
                £{Math.round(minPrice).toLocaleString()}
              </div>
              <div className="text-xs font-medium text-gray-700 whitespace-nowrap">
                £{Math.round(maxPrice).toLocaleString()}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PriceGauge;
