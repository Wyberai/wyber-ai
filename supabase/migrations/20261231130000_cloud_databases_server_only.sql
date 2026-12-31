-- SECURITY, from the self-scan of 31 Dec. A database record says which server the app connects to, so only WyberAi's
-- server writes it (every write in the code already does). Signed-in users keep reading their own. Safe to run twice.
revoke insert, update, delete on public.cloud_databases from anon, authenticated;
