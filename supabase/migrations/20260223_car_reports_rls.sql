-- RLS policies for car_reports table
alter table car_reports enable row level security;

create policy "Anyone can read car reports"
  on car_reports for select
  using (true);

create policy "Service role can insert car reports"
  on car_reports for insert
  with check (true);

create policy "Service role can update car reports"
  on car_reports for update
  using (true);
