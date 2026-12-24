
import React, { memo } from 'react';
import { Listing } from '../types';
import { MapPin, Gauge, ArrowUpRight } from 'lucide-react';

interface Props {
  listing: Listing;
}

const ListingCard: React.FC<Props> = memo(({ listing }) => {
  const getSourceStyle = (source: string) => {
    const s = source.toLowerCase();
    if (s.includes('autotrader')) return 'bg-blue-50 text-blue-700';
    if (s.includes('cinch')) return 'bg-indigo-50 text-indigo-700';
    if (s.includes('motorway')) return 'bg-amber-50 text-amber-800';
    if (s.includes('cazoo')) return 'bg-emerald-50 text-emerald-800';
    if (s.includes('cargurus')) return 'bg-gray-50 text-gray-700';
    return 'bg-gray-50 text-gray-700';
  };

  // Helper to check if URL is a manufacturer site (new car page, not used car listing)
  const isManufacturerUrl = (url: string): boolean => {
    if (!url) return false;
    try {
      const urlObj = new URL(url);
      const hostname = urlObj.hostname.toLowerCase();
      const manufacturerSites = [
        'kia.com', 'hyundai.com', 'toyota.com', 'ford.com', 'bmw.com', 'mercedes-benz.com',
        'audi.com', 'volkswagen.com', 'nissan.com', 'honda.com', 'mazda.com', 'skoda.com',
        'seat.com', 'vauxhall.com', 'peugeot.com', 'citroen.com', 'renault.com', 'fiat.com',
        'suzuki.com', 'mini.com', 'lexus.com', 'jaguar.com', 'landrover.com', 'tesla.com',
        'porsche.com', 'volvo.com', 'subaru.com'
      ];
      return manufacturerSites.some(site => hostname.includes(site));
    } catch {
      return false;
    }
  };
  
  // Helper to extract make and model from title, filtering out trim levels
  const extractMakeModel = (title: string): { make: string; model: string } => {
    // Remove year and common trim/suffix words
    const cleaned = title.replace(/\b(20\d{2})\b/g, '').trim();
    const parts = cleaned.split(/\s+/).filter(part => {
      const lower = part.toLowerCase();
      return !['premium', 'se', 'gt', 'gti', 'r', 's', 't', 'connect', 'ultimate', 'luxury', 
               'sport', 'line', 'edition', 'trim', 'brand', 'new', 'available', 'now', 
               'pre-order', '-'].includes(lower);
    });
    
    if (parts.length === 0) return { make: '', model: '' };
    const make = parts[0].toLowerCase();
    // Model is typically the next 1-3 words
    const model = parts.slice(1, Math.min(4, parts.length)).join(' ').toLowerCase();
    return { make, model };
  };
  
  // Ensure URL is valid - check for manufacturer sites and invalid URLs
  let validUrl = listing.url;
  let usedFallback = false;
  
  if (!validUrl || 
      validUrl.length < 10 ||
      !validUrl.startsWith('http://') && !validUrl.startsWith('https://') ||
      isManufacturerUrl(validUrl)) {
    usedFallback = true;
    // Extract make and model from title
    const { make, model } = extractMakeModel(listing.title);
    
    if (make) {
      // Build AutoTrader search URL with make and model
      const params = new URLSearchParams();
      params.set('make', make);
      if (model) {
        // Normalize model for URL (replace spaces with hyphens)
        const normalizedModel = model.replace(/\s+/g, '-');
        params.set('model', normalizedModel);
      }
      validUrl = `https://www.autotrader.co.uk/car-search?${params.toString()}`;
    } else {
      // Fallback if we can't extract make
      validUrl = `https://www.autotrader.co.uk/car-search`;
    }
  }
  
  return (
    <a
      href={validUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="block bg-white border border-gray-200 rounded-lg shadow-sm hover:shadow-lg transition-all duration-300 ease-out group overflow-hidden focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 hover:-translate-y-1"
    >
      <div className="flex items-center justify-between gap-4 p-4">
        {/* Content Section */}
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-3 mb-2">
            <h4 className="font-medium text-gray-900 text-sm leading-snug line-clamp-1 group-hover:text-[#1c3c95] transition-colors duration-200 ease-out">
              {listing.title}
            </h4>
            <span className={`text-[10px] font-semibold px-2 py-1 rounded uppercase tracking-wide shrink-0 ${getSourceStyle(listing.source)}`}>
              {listing.source}
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs text-gray-600 mt-2">
            <span className="text-base font-bold text-[#1c3c95]">
              {listing.price && listing.price > 0
                ? `£${listing.price.toLocaleString()}`
                : 'Price on request'}
            </span>
            <span className="text-gray-300">•</span>
            <div className="flex items-center gap-1.5">
              <Gauge size={12} className="text-gray-400" />
              <span>{listing.mileage.toLocaleString()} mi</span>
            </div>
            <span className="text-gray-300">•</span>
            <div className="flex items-center gap-1.5">
              <MapPin size={12} className="text-gray-400" />
              <span className="truncate">{listing.location}</span>
            </div>
            {listing.condition && (
              <>
                <span className="text-gray-300">•</span>
                <span className="text-gray-600">{listing.condition}</span>
              </>
            )}
          </div>
        </div>

        {/* Minimal Arrow with transform on hover */}
        <ArrowUpRight size={16} className="text-gray-400 group-hover:text-[#1c3c95] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-200 ease-out shrink-0" />
      </div>
    </a>
  );
});

ListingCard.displayName = 'ListingCard';

export default ListingCard;
