# Insights (disabled)

Routes parked here so Next.js does not build them. To re-enable, move back:

- `app-erp/ai`      -> `src/app/(erp)/ai`
- `api/insights`    -> `src/app/api/insights`
- `api/finance`     -> `src/app/api/finance`

Then restore the `/ai` nav entry in `src/lib/erp-nav-groups.ts`, remove the `/ai` redirect in
`next.config.ts`, and drop `_disabled` from `tsconfig.json` `exclude`.
Components and libs (`src/components/insights*`, `src/lib/insights*`) are untouched.
