import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Car, CaretLeft, CaretRight } from 'phosphor-react';
import { getCarImageUrl, getParkersImageUrl } from '../services/imageService';

interface CarImageProps {
  carName: string;
  year?: number;
  fallbackUrl?: string;
  alt?: string;
  className?: string;
  priority?: boolean;
  staticImage?: boolean;
  onLoad?: () => void;
  onError?: () => void;
}

// Session-level cache of URLs that have already loaded successfully.
const loadedUrlCache = new Set<string>();

// Session-level cache of URLs that 404'd or errored. Any slide whose URL is
// in this set is dropped from the carousel on subsequent renders, so we never
// show the placeholder twice for the same broken image — and the R2 hole
// effectively self-heals without the imageService maintaining a hand-curated
// SKIP list.
const failedUrlCache = new Set<string>();

// ── Single slide ──────────────────────────────────────────────────────────────

interface SlideProps {
  src: string;
  fallbackSrc?: string;
  alt: string;
  priority: boolean;
  onFirstLoad?: () => void;
  onUrlFailed?: (url: string) => void;
}

const Slide: React.FC<SlideProps> = ({ src: initialSrc, fallbackSrc, alt, priority, onFirstLoad, onUrlFailed }) => {
  const [src, setSrc]     = useState(initialSrc);
  const [loaded, setLoaded] = useState(() => loadedUrlCache.has(initialSrc));
  const [failed, setFailed] = useState(false);
  const imgRef     = useRef<HTMLImageElement>(null);
  const firedLoad  = useRef(false);

  useEffect(() => {
    setSrc(initialSrc);
    setLoaded(loadedUrlCache.has(initialSrc));
    setFailed(false);
    firedLoad.current = false;
  }, [initialSrc]);

  // Fix browser cache race: image may finish loading before React attaches onLoad
  useEffect(() => {
    const img = imgRef.current;
    if (!img || !src) return;
    if (img.complete) {
      if (img.naturalWidth > 0) handleLoad();
      else handleError();
    }
  }, [src]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleLoad = () => {
    if (src) loadedUrlCache.add(src);
    setLoaded(true);
    if (!firedLoad.current) { firedLoad.current = true; onFirstLoad?.(); }
  };

  const handleError = () => {
    if (src) {
      failedUrlCache.add(src);
      onUrlFailed?.(src);
    }
    if (fallbackSrc && src !== fallbackSrc) {
      setSrc(fallbackSrc);
      setLoaded(false);
    } else {
      setFailed(true);
    }
  };

  if (failed) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-gray-100 to-gray-200 flex items-center justify-center">
        <Car size={48} weight="thin" color="#9ca3af" />
      </div>
    );
  }

  return (
    <div className="relative w-full h-full">
      {/* Skeleton fades out as image loads */}
      <div
        className={`absolute inset-0 bg-gradient-to-br from-gray-100 to-gray-200 flex items-center justify-center pointer-events-none transition-opacity duration-500 ${
          loaded ? 'opacity-0' : 'opacity-100 animate-pulse'
        }`}
        aria-hidden="true"
      >
        <Car size={48} weight="thin" color="#9ca3af" />
      </div>
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        className={`w-full h-full object-cover object-center transition-opacity duration-500 ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`}
        onLoad={handleLoad}
        onError={handleError}
        loading={priority ? 'eager' : 'lazy'}
        fetchPriority={priority ? 'high' : 'auto'}
        decoding="async"
      />
    </div>
  );
};

// ── Carousel ──────────────────────────────────────────────────────────────────

/**
 * CarImage — single image or swipeable carousel (up to 3 slides).
 *
 * Slide order:
 *   1. Generic image (the curated original — always first)
 *   2. Parkers image (scraped og:image, WebP in R2; shown only when slug
 *      lookup succeeds and the URL differs from generic)
 *   3. Generation-specific image (Bing-sourced, only shown when year resolves
 *      to a different URL than both generic and Parkers)
 *
 * Fallback chain per slide:
 *   R2 generic → Gemini blob (slide 1 only) → placeholder
 *   R2 Parkers → placeholder (slide 2, no fallback chain)
 *   R2 generation → placeholder (slide 3, no fallback chain)
 */
const CarImage: React.FC<CarImageProps> = ({
  carName,
  year,
  fallbackUrl,
  alt,
  className = '',
  priority = false,
  staticImage = false,
  onLoad,
  onError,
}) => {
  const genericUrl = useMemo(() => getCarImageUrl(carName),        [carName]);
  const genUrl     = useMemo(() => year ? getCarImageUrl(carName, year) : null, [carName, year]);
  const parkersUrl = useMemo(() => getParkersImageUrl(carName), [carName]);

  // Bumped whenever a slide reports its URL is broken — forces the `slides`
  // memo to re-run and drop the failed URL from the carousel.
  const [failureCounter, setFailureCounter] = useState(0);
  const handleUrlFailed = (_url: string) => setFailureCounter(c => c + 1);

  // Build slide list — deduplicate if both resolve to the same URL, and
  // filter out URLs that have already 404'd in this session.
  const slides = useMemo(() => {
    const urls: string[] = [];
    if (genericUrl) urls.push(genericUrl);
    if (parkersUrl && parkersUrl !== genericUrl) urls.push(parkersUrl);
    if (genUrl && genUrl !== genericUrl && genUrl !== parkersUrl) urls.push(genUrl);
    return urls.filter(u => !failedUrlCache.has(u));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [genericUrl, parkersUrl, genUrl, failureCounter]);

  const [current, setCurrent] = useState(0);
  const touchStartX = useRef(0);

  // Reset to slide 0 whenever the car changes
  useEffect(() => { setCurrent(0); }, [carName, year]);

  // Static mode — single image, no carousel navigation.
  // Prefers R2 generic image, falls back to Parkers then fallbackUrl.
  if (staticImage) {
    const src = slides[0] || parkersUrl || null;
    const fallback = slides[1] || parkersUrl || fallbackUrl || undefined;
    if (!src && !fallback) {
      return (
        <div className={`bg-gradient-to-br from-gray-100 to-gray-200 flex items-center justify-center ${className}`}>
          <Car size={48} weight="thin" color="#9ca3af" />
        </div>
      );
    }
    return (
      <div className={`relative ${className}`}>
        <Slide
          src={src || fallback!}
          fallbackSrc={src ? fallback : undefined}
          alt={alt || carName}
          priority={priority}
          onFirstLoad={onLoad}
          onUrlFailed={handleUrlFailed}
        />
      </div>
    );
  }

  // No R2 URLs at all — try just the Gemini blob
  if (!slides.length) {
    if (!fallbackUrl) {
      return (
        <div className={`bg-gradient-to-br from-gray-100 to-gray-200 flex items-center justify-center ${className}`}>
          <Car size={48} weight="thin" color="#9ca3af" />
        </div>
      );
    }
    return (
      <div className={`relative ${className}`}>
        <Slide src={fallbackUrl} alt={alt || carName} priority={priority} onFirstLoad={onLoad} onUrlFailed={handleUrlFailed} />
      </div>
    );
  }

  const idx      = Math.min(current, slides.length - 1);
  const showNav  = slides.length > 1;

  return (
    <div
      className={`relative overflow-hidden ${className}`}
      onTouchStart={e => { touchStartX.current = e.touches[0].clientX; }}
      onTouchEnd={e => {
        const dx = e.changedTouches[0].clientX - touchStartX.current;
        if (Math.abs(dx) > 40) {
          if (dx < 0 && idx < slides.length - 1) setCurrent(c => c + 1);
          if (dx > 0 && idx > 0)                 setCurrent(c => c - 1);
        }
      }}
    >
      {/* Slides strip */}
      <div
        className="flex h-full transition-transform duration-300 ease-in-out"
        style={{ transform: `translateX(-${idx * (100 / slides.length)}%)`, width: `${slides.length * 100}%` }}
      >
        {slides.map((url, i) => (
          <div key={url} style={{ width: `${100 / slides.length}%` }} className="h-full flex-shrink-0">
            <Slide
              src={url}
              fallbackSrc={i === 0 ? fallbackUrl : undefined}
              alt={alt || carName}
              priority={priority && i === 0}
              onFirstLoad={i === 0 ? onLoad : undefined}
              onUrlFailed={handleUrlFailed}
            />
          </div>
        ))}
      </div>

      {/* Prev arrow */}
      {showNav && idx > 0 && (
        <button
          onClick={() => setCurrent(c => c - 1)}
          className="absolute left-2 top-1/2 -translate-y-1/2 bg-black/40 hover:bg-black/60 text-white rounded-full p-1.5 transition-colors"
          aria-label="Previous image"
        >
          <CaretLeft size={16} weight="bold" />
        </button>
      )}

      {/* Next arrow */}
      {showNav && idx < slides.length - 1 && (
        <button
          onClick={() => setCurrent(c => c + 1)}
          className="absolute right-2 top-1/2 -translate-y-1/2 bg-black/40 hover:bg-black/60 text-white rounded-full p-1.5 transition-colors"
          aria-label="Next image"
        >
          <CaretRight size={16} weight="bold" />
        </button>
      )}

      {/* Dot indicators */}
      {showNav && (
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1.5">
          {slides.map((_, i) => (
            <button
              key={i}
              onClick={() => setCurrent(i)}
              className={`w-1.5 h-1.5 rounded-full transition-colors ${
                i === idx ? 'bg-white' : 'bg-white/50 hover:bg-white/75'
              }`}
              aria-label={`Image ${i + 1}`}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default CarImage;
