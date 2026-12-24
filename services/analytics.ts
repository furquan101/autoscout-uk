// services/analytics.ts
// Thin typed wrapper around posthog.capture().
// Import this instead of posthog-js directly in feature code.
import posthog from 'posthog-js';

type CarSearchEvent = {
  search_type: 'make_model' | 'budget_only' | 'generic';
  make?: string;
  model?: string;
  budget?: string;
};

type AnalysisStartedEvent = {
  car_name: string;
  had_budget: boolean;
  had_reg?: boolean;
  asking_price?: number;
};

type AnalysisCompletedEvent = {
  car_name: string;
  duration_ms: number;
  had_budget: boolean;
  had_reg?: boolean;
  target_price?: number;
  asking_price?: number;
  best_year?: string;
};

type TabViewedEvent = {
  car_name: string;
  tab_id: string;
  tab_label: string;
};

type AnalysisErrorEvent = {
  car_name: string;
  duration_ms: number;
  error_message: string;
};

type CarPageViewEvent = {
  car_name: string;
  has_budget: boolean;
  budget?: string;
  has_reg?: boolean;
  asking_price?: number;
};

type GuideViewedEvent = {
  guide_name: string;
};

type BudgetSelectedEvent = {
  budget: string;
  context: 'homepage_search';
};

type BestValueCarsViewedEvent = {
  source: 'page' | 'homepage_carousel';
};

type TopCarsViewedEvent = {
  source: 'page';
};

type TopElectricViewedEvent = {
  source: 'page';
};

type WorstCarsViewedEvent = {
  source: 'page';
};

type BudgetPageViewedEvent = {
  budget_range: string;
};

type EventMap = {
  car_search: CarSearchEvent;
  analysis_started: AnalysisStartedEvent;
  analysis_completed: AnalysisCompletedEvent;
  tab_viewed: TabViewedEvent;
  analysis_error: AnalysisErrorEvent;
  car_page_view: CarPageViewEvent;
  guide_viewed: GuideViewedEvent;
  budget_selected: BudgetSelectedEvent;
  best_value_cars_viewed: BestValueCarsViewedEvent;
  top_cars_viewed: TopCarsViewedEvent;
  top_electric_viewed: TopElectricViewedEvent;
  worst_cars_viewed: WorstCarsViewedEvent;
  budget_page_viewed: BudgetPageViewedEvent;
};

export function capture<K extends keyof EventMap>(
  event: K,
  properties: EventMap[K]
): void {
  try {
    if (posthog.__loaded) {
      posthog.capture(event, properties);
    }
  } catch {
    // Never throw — analytics must never break product code
  }
}
