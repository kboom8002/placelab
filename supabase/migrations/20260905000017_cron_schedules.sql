-- Requires pg_cron and pg_net extensions when available (ADR-0037 guarded for local/test DB replay; frozen by 20261017000001)
-- UTC Sunday 18:00 = KST Monday 03:00
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron')
     and exists (select 1 from pg_namespace where nspname = 'net') then
    perform cron.schedule(
      'weekly-scan-enqueue',
      '0 18 * * 0',
      $job$
      select net.http_post(
        url := coalesce(current_setting('app.settings.edge_function_url', true), '') || '/scan-enqueue',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-edge-secret', coalesce(current_setting('app.settings.edge_shared_secret', true), '')
        ),
        body := '{}'::jsonb
      );
      $job$
    );
  end if;
end $$;
