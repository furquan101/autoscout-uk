create table if not exists feedback (
  id bigserial primary key,
  type text,
  name text,
  email text,
  message text not null,
  created_at timestamptz default now()
);
