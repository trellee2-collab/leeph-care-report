# Leeph Studio monthly care reports

A static client portal for the monthly Care plan report. One permanent link per client. The site is ready for GitHub Pages and for the custom domain `care.leephstudio.com`.

## Open a report

| URL | What you see |
|---|---|
| `https://care.leephstudio.com/` | A short landing card. It does not open the example report. |
| `?client=example` | The labeled example (Harbor Stone Masonry), with November 2026 and October 2026. |
| `?client=<slug>` | That client's report. `?report=<slug>` still works. If both are present, `client` wins. |
| `?client=<slug>&month=YYYY-MM` | That month, when the file has more than one. |

Slugs must match `^[a-z0-9_-]{1,80}$`. Anything else, or a missing file, shows a "We couldn't find that report link" card.

## Client file

Put one JSON file at `src/reports/<slug>.json`. Use an unguessable slug. The published URL is `?client=<slug>` and does not change when you add a month.

```json
{
  "schemaVersion": 2,
  "isExample": false,
  "client": { "name": "Client name", "site": "example.com" },
  "plan": { "tier": "care" },
  "months": [
    {
      "period": { "label": "November 2026", "month": "2026-11" },
      "history": [{ "month": "2026-11", "visits": 614, "inquiries": 11 }],
      "health": { "status": "clear", "note": "Optional" },
      "done": [{ "date": "2026-11-07", "kind": "edit", "minutes": 15, "title": "Photo swap", "detail": "One short line." }],
      "topPages": [{ "title": "Home", "path": "/", "views": 402 }],
      "sources": ["Framer Analytics", "your form inbox"]
    }
  ]
}
```

`plan.tier` is `care` ($129/mo, 1 hour, 2-business-day reply) or `care-plus` ($249/mo, 3 hours, 1-business-day reply). `carePlus` is accepted as an alias. A single-month file with `period` at the top level still works. Use `null` when a number is unknown. Do not use `0` as a stand-in. A `suggestion` field is ignored.

`src/reports/example.json` must stay `isExample: true`. Files named `_fixture-*.json` are for tests only and are not published.

## Local checks

```bash
npm ci
npm test
npm run build
```

`npm run build` writes `dist/` (`index.html`, `report.css`, `report.js`, `assets/`, `reports/example.json`, `robots.txt`). The build fails if the example is not marked as an example, if a fixture file is copied into `dist/`, or if the word Charlotte appears in the published copy.

## GitHub Pages and the custom domain

The workflow `.github/workflows/deploy-pages.yml` runs tests, builds `dist/`, and deploys to GitHub Pages on every push to `main`.

In the repository, open **Settings → Pages**. Set the source to **GitHub Actions**. To serve the site at `care.leephstudio.com`, add that host under **Custom domain** and point the domain's DNS at GitHub Pages. Paths are relative, so the same build works on the `github.io` project URL and on the custom domain. `robots.txt` disallows crawling, and the page sends `noindex, nofollow`.
