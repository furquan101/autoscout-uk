/**
 * Service for budget-based car recommendations
 * Handles budget parsing, URL formatting, and API calls
 */

import { TopCar } from '../types';
import { envTrim } from '../utils/env';

export interface BudgetCarsResponse {
  cars: TopCar[];
  budgetRange: { 
    min: number | null;
    max: number | null;
    label: string;
  };
  count: number;
  lastUpdated: string;
  geminiValidated?: boolean;
}

/**
 * Parse budget string from UI to min/max values
 * Handles formats like "Under £2,500", "£10,000 - £12,500", "Over £75,000"
 */
export const parseBudgetString = (budget: string): { min: number; max: number; label: string } => {
  if (!budget || budget === 'Any') {
    return { min: 0, max: Infinity, label: 'Any' };
  }

  // Remove £ symbols and commas for parsing
  const cleaned = budget.replace(/£|,/g, '');

  // Handle "Under £X" format
  if (cleaned.toLowerCase().startsWith('under ')) {
    const maxPrice = parseInt(cleaned.replace(/under\s*/i, ''));
    return { min: 0, max: maxPrice, label: budget };
  }

  // Handle "Over £X" format
  if (cleaned.toLowerCase().startsWith('over ')) {
    const minPrice = parseInt(cleaned.replace(/over\s*/i, ''));
    return { min: minPrice, max: Infinity, label: budget };
  }

  // Handle "£X - £Y" format
  if (cleaned.includes('-')) {
    const parts = cleaned.split('-').map(p => p.trim());
    if (parts.length === 2) {
      const min = parseInt(parts[0]);
      const max = parseInt(parts[1]);
      if (!isNaN(min) && !isNaN(max)) {
        return { min, max, label: budget };
      }
    }
  }

  // Fallback: treat as exact value with ±1000 range
  const value = parseInt(cleaned);
  if (!isNaN(value)) {
    return { min: value - 1000, max: value + 1000, label: budget };
  }

  // Default to any
  return { min: 0, max: Infinity, label: 'Any' };
};

/**
 * Format budget for URL slug
 * Converts "£10,000 - £12,500" to "10000-12500"
 * Converts "Under £2,500" to "under-2500"
 * Converts "Over £75,000" to "over-75000"
 */
export const formatBudgetForUrl = (budget: string): string => {
  if (!budget || budget === 'Any') {
    return 'any';
  }

  // Remove £ symbols and commas
  const cleaned = budget.replace(/£|,/g, '');

  // Handle "Under £X" format
  if (cleaned.toLowerCase().startsWith('under ')) {
    const value = cleaned.replace(/under\s*/i, '').trim();
    return `under-${value}`;
  }

  // Handle "Over £X" format
  if (cleaned.toLowerCase().startsWith('over ')) {
    const value = cleaned.replace(/over\s*/i, '').trim();
    return `over-${value}`;
  }

  // Handle "£X - £Y" format
  if (cleaned.includes('-')) {
    const parts = cleaned.split('-').map(p => p.trim());
    if (parts.length === 2) {
      return `${parts[0]}-${parts[1]}`;
    }
  }

  // Fallback: return cleaned value
  return cleaned.toLowerCase().replace(/\s+/g, '-');
};

/**
 * Parse URL slug back to readable budget label
 * Converts "10000-12500" to "£10,000 - £12,500"
 */
export const parseBudgetFromUrl = (slug: string): string => {
  if (!slug || slug === 'any') {
    return 'Any';
  }

  // Handle "under-X" format
  if (slug.startsWith('under-')) {
    const value = parseInt(slug.replace('under-', ''));
    return `Under £${value.toLocaleString('en-GB')}`;
  }

  // Handle "over-X" format
  if (slug.startsWith('over-')) {
    const value = parseInt(slug.replace('over-', ''));
    return `Over £${value.toLocaleString('en-GB')}`;
  }

  // Handle "X-Y" range format
  if (slug.includes('-')) {
    const parts = slug.split('-');
    if (parts.length === 2) {
      const min = parseInt(parts[0]);
      const max = parseInt(parts[1]);
      if (!isNaN(min) && !isNaN(max)) {
        return `£${min.toLocaleString('en-GB')} - £${max.toLocaleString('en-GB')}`;
      }
    }
  }

  return 'Any';
};

const BACKEND_URL = envTrim(import.meta.env?.VITE_BACKEND_URL) || envTrim(typeof process !== 'undefined' ? process.env.VITE_BACKEND_URL : '') || 'http://localhost:3001/api';
const SUPABASE_ANON_KEY = envTrim(import.meta.env?.VITE_SUPABASE_ANON_KEY) || '';
const REQUEST_TIMEOUT_MS = 15000;

/** Valid budget slug pattern: "any", "under-25000", "over-75000", "10000-15000" */
const BUDGET_SLUG_RE = /^(any|under-\d{1,6}|over-\d{1,6}|\d{1,6}-\d{1,6})$/;

/**
 * Fetch cars by budget from backend API
 */
export const fetchCarsByBudget = async (budgetSlug: string): Promise<BudgetCarsResponse> => {
  if (!BUDGET_SLUG_RE.test(budgetSlug)) {
    throw new Error('Invalid budget range.');
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(`${BACKEND_URL}/cars-by-budget?budget=${encodeURIComponent(budgetSlug)}`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${SUPABASE_ANON_KEY}`, 'apikey': SUPABASE_ANON_KEY },
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.error || `HTTP error! status: ${response.status}`);
    }

    const data: BudgetCarsResponse = await response.json();
    return data;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('Request timed out. Please try again.');
    }
    console.error('Error fetching cars by budget:', error);
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
};

/**
 * Get display label for budget range
 */
export const getBudgetDisplayLabel = (min: number | null, max: number | null): string => {
  if (min === null && max === null) {
    return 'Any Budget';
  }
  
  if (min === 0 || min === null) {
    return `Under £${max?.toLocaleString('en-GB')}`;
  }
  
  if (max === null || max === Infinity) {
    return `Over £${min.toLocaleString('en-GB')}`;
  }
  
  return `£${min.toLocaleString('en-GB')} - £${max.toLocaleString('en-GB')}`;
};
