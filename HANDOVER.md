# CFX – Handover & Ownership Guide

You can run, edit and deploy CFX with **no Claude involvement**. Everything lives in three services you own.

## 1. Services and environment variables
| # | Service | Role | You own it at |
|---|---------|------|---------------|
| 1 | GitHub | Source code (repo `khaleelahmed44/fitness-application`, branch `main`) | github.com |
| 2 | Vercel | Hosting. Every push to `main` auto-deploys | vercel.com (project `fitness-application-web`) |
| 3 | Supabase | Database, Auth, Row-Level Security (project ref `kmqdjvfmtlaowemoqpft`) | supabase.com |

Environment variables (Vercel → Project → Settings → Environment Variables, and `.env.local` locally):
- `NEXT_PUBLIC_SUPABASE_URL` (required)
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` (required, public-safe by design)
- `NEXT_PUBLIC_CERT_VALIDITY_MONTHS` (optional, default 12)

Never use or store the Supabase `service_role` key; the app does not need it.
Old unused vars `NEXT_PUBLIC_AUTHORITY_NAME` / `NEXT_PUBLIC_AUTHORITY_SUBTITLE` can be deleted in Vercel.

## 2. Folder map
```
src/app/            pages: login/, dashboard (home), admin/, team/, certificate/, layout, globals.css
src/components/     Dashboard, columns, EntryModal, ImportModal, ExportMenu, DailyFiles,
                    ConfirmModal, Certificate, AdminPanel, TeamPanel, UserManager
src/lib/            auth.ts, vehicle-actions.ts, supabase/{client,server,middleware}.ts,
                    import/{parse,xlsx-native}.ts, export/*
src/types/database.ts
src/middleware.ts   redirects anonymous users to /login
supabase/migrations/001 … 011   run in numeric order on a fresh Supabase project
next.config.mjs     security headers
```

## 3. How security works
- Browser only holds the public anon key. All data access is enforced in Postgres by RLS, triggers and role-checked SECURITY DEFINER functions, so a public repo or leaked anon key gives no data access.
- Roles: `admin` (one, creates inspectors, recycle bin), `inspector` (approve/unverify, delete, creates assistants), `assistant` (add/import, edit/delete/request own Working entries).
- Sign-in is username + password (no email, no OTP). Accounts are created only by admin/inspector. A self-registered Supabase auth user has no profile and sees nothing (tested).
- Passwords: minimum 8 characters.

## 4. Manual steps in the Supabase dashboard (one-time)
1. Authentication → Sign In / Providers → turn **off** "Allow new users to sign up".
2. Authentication → Password security → enable leaked-password protection (needs a plan that offers it).
3. Change the admin password after first login (Admin → Users → reset password).

## 5. Deploying
- **Via GitHub (current):** edit code → `git push origin main` → Vercel builds and publishes automatically. Check status at Vercel → Deployments.
- **Directly on Vercel:** `vercel --prod` from the project folder (needs the Vercel CLI). Prefer GitHub so code and live site never drift.
- Local run: `npm install`, copy `ENV_TEMPLATE.txt` to `.env.local`, fill 2 values, `npm run dev`.

## 6. Separating from Claude completely
1. Make sure the repo is under your GitHub account and you can push (Settings → Collaborators).
2. Remove Claude's connections: GitHub (Settings → Applications), Vercel integration, Supabase connector.
3. Supabase → Project Settings → API: rotate/regenerate the anon key and JWT secret if you want old tokens dead, then update `NEXT_PUBLIC_SUPABASE_ANON_KEY` in Vercel and redeploy.
4. Reset the admin password if you ever shared it.
5. Optional: set the GitHub repo to **Private** (Settings → Danger zone). Vercel keeps deploying from it.

## 7. Reset the admin password without the app (SQL Editor)
```sql
update auth.users
set encrypted_password = extensions.crypt('NEW-PASSWORD', extensions.gen_salt('bf'))
where id = (select id from public.profiles where role = 'admin');
```
