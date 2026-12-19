# WhatsApp Inbox Realtime Migration — 7 steps

The previous complete SQL file has balanced PostgreSQL dollar-quoted function bodies. The SQL Editor error that mentions `AS $$ DECLARE` with `-- source: dashboard` suggests the editor submitted a *partial query*, stopping before the matching `$$;`.

1. Create a **new SQL Editor query** for each numbered file, in order.
2. Paste the **whole** file. Do **not** select partial text or use Run Selection.
3. Verify the last line is `COMMIT;` and click **Run**.
4. Confirm success before moving to the next step.
5. **Do not run any steps if you need all seven applied atomically**. These are seven separate transactions, so previously successful steps will remain if a later one fails.

This migration modifies production roles, RLS policies, functions and triggers. Review and test on staging first.

Security: The `public.read_whatsapp_inbox` function is restricted to `service_role`; direct frontend RPC calls using `authenticated` will no longer be permitted. Its arguments are not independently authenticated. Do not expose the service role key in a browser.

If step 01 fails at roles/permission setup, or another step fails, send the full error (and step number) before retrying.
