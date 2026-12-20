# Amekit Sales and Collect

Amekit Sales and Collect is an FBR digital invoicing and business management app for Pakistani SMEs. It is built with [Next.js](https://nextjs.org) (App Router), React, TypeScript, Tailwind CSS, and Supabase.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

App routes live under `src/app/` (App Router). The `/` URL is rewritten by middleware to the marketing page (`src/app/(marketing)/welcome`) for signed-out visitors and serves the ERP home dashboard once signed in. Pages auto-update as you edit files.

The UI font is [Inter](https://fonts.google.com/specimen/Inter), loaded through a Google Fonts `@import` in `src/app/globals.css`. Do not use `next/font/google` here; it fails to resolve under Turbopack on Next 16.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

Production deploys of the `fbr-erp` project are run with `vercel --prod --yes` after the build and lint checks pass. When the deploying account is not on the Vercel team, follow `.claude/skills/vercel-prod-deploy/SKILL.md`.

## Org permissions cutover

After deploying signed session cookies (`SESSION_SECRET`) and running the org-permissions migration, enable modules per company from **Superadmin → company detail → Enable all modules** (or run a one-off SQL update on `OrgPermissionPolicy`). Existing users must sign in again once; seed defaults keep every module off until an admin or superadmin turns them on.
