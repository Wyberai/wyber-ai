-- Lets a person save a Netlify token next to a Vercel one. Safe to apply before the code is deployed, and safe to run more than once.
alter table public.user_hosting drop constraint if exists user_hosting_provider_check;
alter table public.user_hosting add constraint user_hosting_provider_check check (provider in ('vercel', 'netlify'));
