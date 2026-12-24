-- Car reports cache table
-- Stores AI-generated car reports so repeat visitors get instant responses
create table if not exists car_reports (
  id uuid default gen_random_uuid() primary key,
  car_slug text not null unique,
  report_data jsonb not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Index for fast slug lookups
create index if not exists car_reports_slug_idx on car_reports(car_slug);

-- Auto-update updated_at
create or replace function update_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create or replace trigger car_reports_updated_at
  before update on car_reports
  for each row execute function update_updated_at();
