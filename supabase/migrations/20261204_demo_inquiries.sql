-- Demo presentation & contact inquiries from the public landing page
-- Anonymous visitors can only submit valid inquiries; only the authorized supervisor can read them.

create table if not exists public.demo_inquiries (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  hotel_name text not null,
  email text not null,
  rooms_or_phone text,
  message text,
  created_at timestamptz not null default now(),
  constraint demo_inquiries_full_name_len check (char_length(trim(full_name)) between 2 and 120),
  constraint demo_inquiries_hotel_name_len check (char_length(trim(hotel_name)) between 2 and 140),
  constraint demo_inquiries_email_format check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 180),
  constraint demo_inquiries_rooms_len check (rooms_or_phone is null or char_length(rooms_or_phone) <= 120),
  constraint demo_inquiries_message_len check (message is null or char_length(message) <= 2000)
);

create index if not exists idx_demo_inquiries_created_at
  on public.demo_inquiries (created_at desc);

alter table public.demo_inquiries enable row level security;

revoke all on table public.demo_inquiries from public, anon, authenticated;
grant insert on table public.demo_inquiries to anon, authenticated;
grant select on table public.demo_inquiries to authenticated;

drop policy if exists "Public can submit demo inquiries" on public.demo_inquiries;
create policy "Public can submit demo inquiries"
on public.demo_inquiries for insert to anon, authenticated
with check (
  char_length(trim(full_name)) >= 2
  and char_length(trim(hotel_name)) >= 2
  and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
);

drop policy if exists "Supervisor can read demo inquiries" on public.demo_inquiries;
create policy "Supervisor can read demo inquiries"
on public.demo_inquiries for select to authenticated
using (public.is_supervisor());
