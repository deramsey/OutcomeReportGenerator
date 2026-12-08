# Deployment runbook: Assignment Target Success Report

The app is a static site. There is no server code, no database, and no environment variable. Student data is read and processed in the instructor's browser and is never sent anywhere.

## What gets deployed
`npm run build` produces the `dist/` folder (HTML, JavaScript, CSS, fonts, the quick-start page). `vercel.json` sets the security headers, including a Content Security Policy that only allows the app's own origin.

## Before the first deployment (once)
1. Confirm the checks pass on `main`: `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, `npm run e2e`.
2. Run the PDF accessibility audit (veraPDF) as described in `docs/ACCESSIBILITY.md` and confirm every scenario passes.
3. Ask the records office whether a privacy or security review is needed before instructors use the tool. The spec lists this as an open question. The design keeps data in the browser, which is the main point to explain.

## Deploy on Vercel
1. Sign in to Vercel and choose Add New, then Project, then import the git repository.
2. Framework preset: Vite (or Other). Build command `npm run build`. Output directory `dist`. Install command `npm ci`.
3. Do not add environment variables. Do not enable Vercel Analytics or Speed Insights. Do not add serverless functions.
4. Deploy. Vercel serves the site over HTTPS only.
5. Optional: add the college's custom domain under Settings, then Domains.

Command line alternative: `npm i -g vercel`, then `vercel` (preview) and `vercel --prod` (production) from the project folder.

## After each deployment: verify (about 5 minutes)
1. Open the production URL. The page loads and shows step 1.
2. Response headers: in the browser developer tools, Network tab, select the page request and confirm `Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options`, and `X-Frame-Options` are present.
3. Upload one of the synthetic files from `fixtures/` (never a real export for this check). Choose an assignment, set a target, download the PDF. Open the PDF and check the title, the success rate, and the table.
4. In the Network tab, confirm there are no requests to any other domain and that no request contains file content.
5. In Application, then Storage, confirm local storage, session storage, IndexedDB and cookies are empty.
6. Choose Start over and confirm the page returns to step 1.
7. Open the Quick start guide link from the header.

## Roll back
In Vercel, open Deployments, find the previous good deployment, and choose Promote to Production. No data needs restoring because the app stores none.

## If something goes wrong
| Symptom | Likely cause | What to do |
|---|---|---|
| Blank page, console shows a Content Security Policy error | A new asset or script is loaded from another origin or inline | Remove the external reference. Do not loosen the policy without PM review. |
| PDF will not download | Browser blocked the download | Allow downloads for the site, then try again. |
| Upload says the file is not a Canvas gradebook | The file was edited or re-saved in a spreadsheet program | Export again from Canvas. |
| Works locally but not on Vercel | Build output directory wrong | Confirm the output directory is `dist`. |

## Privacy reminders for support
- Never ask an instructor to send you a gradebook file or a screenshot showing student names. Use the synthetic files in `fixtures/` to reproduce problems.
- Real exports (`*_Grades-*.csv`) are blocked by `.gitignore`. If one ever appears in `git status`, do not commit it.
