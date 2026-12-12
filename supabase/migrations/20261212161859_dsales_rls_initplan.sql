-- dsales_leads / dsales_interactions: check admin / member once per statement, not once per row (2026-12-12).
-- Applied to production 2026-12-12 23:18 as Supabase migration `dsales_rls_initplan` (same statements).
-- Before: the policies called dsales.dsales_is_admin() / dsales.dsales_is_member() bare, so PostgreSQL ran the
-- function again for every row of the table. Now each call is wrapped in a scalar subquery, which the planner
-- evaluates once per statement (InitPlan). The conditions themselves are unchanged; WITH CHECK is left as is.
-- Tested on production in a rolled-back transaction, then again after applying (full-table counts):
--   admin:    424 leads / 737 interactions, same as before   (5.9 / 9.9 ms -> 0.4 / 0.6 ms)
--   sales:    202 leads / 491 interactions (own leads only), same as before   (11.6 / 23.9 ms -> 0.6 / 1.2 ms)
--   non-member: 0 / 0, same as before
-- Rollback: alter the four policies back to the bare calls (dsales.dsales_is_admin() / dsales.dsales_is_member()).

do $$
begin
  perform set_config('lock_timeout', '3s', true);
  alter policy dsales_leads_select on dsales.dsales_leads
    using (((select dsales.dsales_is_admin()) or ((owner_id = (select auth.uid())) and (select dsales.dsales_is_member()))));
  alter policy dsales_leads_admin_write on dsales.dsales_leads using ((select dsales.dsales_is_admin()));
  alter policy dsales_interactions_select on dsales.dsales_interactions
    using (((select dsales.dsales_is_admin()) or ((select dsales.dsales_is_member()) and exists (
      select 1 from dsales.dsales_leads l
      where l.id = dsales_interactions.lead_id and l.owner_id = (select auth.uid())))));
  alter policy dsales_interactions_admin_delete on dsales.dsales_interactions using ((select dsales.dsales_is_admin()));
end $$;
