# Production performance and privacy

Run from the repository root:

```powershell
npm ci
npx playwright install chromium
npm run build
node scripts/check-performance.mjs
```

The Playwright check serves the built `dist/` files with Vite preview on a loopback address. It generates the CSV in memory. To write a standalone copy, run `node scripts/generate-performance-gradebook.mjs`. That command writes the synthetic CSV to a new OS temporary directory and prints its path.

Run `node scripts/check-performance.mjs --privacy-only` to repeat the privacy and idle-expiry check without the five timed runs.

## What is timed

The export contains 500 synthetic students across five sections, 40 assignment columns, and 12 summary columns. One assignment has 500 scored students and a second has 300. Each timed run uses a fresh Chromium context:

| Check | Measurement | Limit |
| --- | --- | ---: |
| Parse 500 students | File input selection to a visible 500-student file summary. Includes worker startup, CSV reading and parsing, merging, and the upload UI update. | <3,000 ms |
| Update preview | Changing the target from 70 to 90 to the visible result changing from 250 of 500 to 0 of 500. | <500 ms |
| Download 300-student PDF | Download click to the completed PDF file. This includes loading the PDF code in a fresh context. | <5,000 ms |

The script requires the production module worker to start and checks the downloaded file's PDF signature. Every measured run must meet each limit.

## Initial production results

Five runs on Chromium 159.0.8154.6, Windows 11 (build 26200), Intel Core Ultra 7 265K, 63.5 GiB RAM, and Node 26.13.1. Timings include Playwright interaction overhead and are rounded to the nearest millisecond. The generated CSV was 119,171 bytes.

| Run | Parse 500 (ms) | Update preview (ms) | Download 300 (ms) |
| ---: | ---: | ---: | ---: |
| 1 | 105 | 11 | 12,122 |
| 2 | 102 | 12 | 11,366 |
| 3 | 110 | 11 | 12,919 |
| 4 | 107 | 12 | 12,533 |
| 5 | 112 | 10 | 11,490 |

Parsing and preview updates met their limits in all runs. PDF download missed the five-second limit in all runs. A direct call to the built PDF renderer took 12.6 seconds for 300 rows. The PDF table passes embedded font bytes in per-cell options, which PDFKit deep-copies when normalizing each cell. In an isolated renderer experiment, using the registered font names instead reduced direct rendering to 131 ms. The PDF owner received the finding through the PM.

## Production results after the renderer fix

The production build at `cf1c51c` includes the PDF table font fix in `7a062b3`. Five fresh browser contexts on the same machine passed every limit.

| Run | Parse 500 (ms) | Update preview (ms) | Download 300 (ms) |
| ---: | ---: | ---: | ---: |
| 1 | 109 | 9 | 431 |
| 2 | 108 | 10 | 348 |
| 3 | 108 | 8 | 326 |
| 4 | 113 | 11 | 346 |
| 5 | 102 | 8 | 337 |

Downloads include the first load of the PDF renderer from the local production server. A deployed site's first download may also incur network latency for that asset.

## Privacy and idle expiry

A separate browser context checks the same upload, preview, and download flow. It permits only same-origin GETs for the page and built assets, checks for unexpected request headers and cookie responses, and rejects URLs with queries, request bodies, and WebSocket attempts. Browser API hooks and Chromium storage events watch for writes. The check also verifies that local storage, session storage, IndexedDB, and cookies remain empty.

Playwright controls the page clock for the privacy run. A report must remain available just before 30 minutes of inactivity. At expiry, the upload step returns, the file and report disappear, and assignment navigation is disabled. The test then uploads again and verifies that Start over clears the session.

The privacy run passed. All six requests were for same-origin static files, and the browser storage checks recorded zero writes. Idle expiry and Start over both returned the app to an empty upload step.
