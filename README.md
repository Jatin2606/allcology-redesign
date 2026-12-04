# Allcology redesign

This checkout is **V3**, developed on the `codex/allcology-v3` branch. V1 remains unchanged on `main`, and V2 remains unchanged on `codex/allcology-v2`.

V3 is the website for the **Ecosystem Technology and Analytics Lab (ETAL)**. The current content was integrated from Travis's October 2026 Word brief and publication workbook. See [V3_NOTES.md](V3_NOTES.md) for the page map, Canopy palette, and remaining content needs.

A static, multi-page academic website for Travis M. Thomas. It can be deployed directly to Netlify or Vercel and can read approved content from Google Sheets through a bound Google Apps Script.

The current site is a working preview populated with approved lab copy, project descriptions, teaching material, team names, photographs, and 27 publication records. Before connecting Google Sheets or launching on the live domain, work through [QUESTIONS_FOR_TRAVIS.md](QUESTIONS_FOR_TRAVIS.md).

The `/brd-tool/` route contains an interactive BRD-A sensitivity simulator based on the professor's revised R model and 2,295-profile dataset. It accepts crab side-to-side width or carapace length plus body height, converts between the paired crab measurements in the dataset, and keeps separate adult male and female terrapin inputs. A three-position goal slider ranks the 49-design, 5 mm grid around the revised 77 × 65 × 53 mm BRD-A baseline for terrapin protection, the combined tradeoff, or maximum blue-crab size. The browser implementation includes the supplied Chaikin-smoothed crab and terrapin geometry, 1° biologically plausible rolls, and the revised coarse/cosine BRD-A boundary search.

## Local preview

From this directory, run:

```bash
python3 -m http.server 4175
```

Open `http://localhost:4175`. V1 and V2 can continue running separately on ports 4173 and 4174.

## Google Sheets setup

1. Create one Google Sheet for the website.
2. Open Extensions, then Apps Script.
3. Replace the editor contents with `apps-script/Code.gs`.
4. Save the script and reload the spreadsheet.
5. Choose Allcology, then Set up content sheets.
6. Import the matching CSV templates from `data/` into the four `Draft_` tabs, or paste Travis's cleaned Excel data into those tabs.
7. Deploy the Apps Script as a web app that executes as the owner and allows public read access.
8. Paste the resulting web app URL into `config.js` as `contentApiUrl`.

The public endpoint exposes only rows copied into the `Published_` tabs. Draft tabs remain out of the website response.

## Publishing from Google Sheets

Choose Allcology, then Publish website. The script copies each draft tab into its published tab. If a Vercel Deploy Hook is configured, it also requests a fresh deployment.

To connect a Vercel Deploy Hook, open Apps Script Project Settings and add this script property:

```text
VERCEL_DEPLOY_HOOK = https://api.vercel.com/v1/integrations/deploy/...
```

## Google Drive photos

Upload a photo to the designated Drive folder, allow anyone with the link to view it, and copy its file ID into this format:

```text
https://drive.google.com/uc?export=view&id=FILE_ID
```

Paste that URL into the `image` column. Image descriptions belong in `imageAlt`.

## Vercel

Create a new Vercel project with this directory as its root. No build command or output directory is required. Connect `allcology.com` only after the preview has been reviewed and the domain owner can access its DNS settings.

## Netlify

Import this repository into the existing Allcology Netlify team and select the `codex/allcology-v3` branch. The site is buildless: leave the build command empty and publish the repository root (`.`). The included `netlify.toml` records those settings and the site security headers. Review the generated `netlify.app` preview before assigning `allcology.com` and `www.allcology.com` to the deployment.
