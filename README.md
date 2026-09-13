# Allcology redesign

This checkout is **V2**, developed on the `codex/allcology-v2` branch. V1 remains unchanged on `main`. V2 uses Framer-inspired visual styling in the existing static site, not the Framer website builder or a React/Framer Motion migration.

A static, multi-page academic website for Travis M. Thomas. It is designed for Vercel and can read approved content from Google Sheets through a bound Google Apps Script.

The current site is a working preview populated from the previous Allcology website. Before connecting Google Sheets or launching on the live domain, work through [QUESTIONS_FOR_TRAVIS.md](QUESTIONS_FOR_TRAVIS.md).

## Local preview

From this directory, run:

```bash
python3 -m http.server 4174
```

Open `http://localhost:4174`. The V1 preview can continue running separately on port 4173.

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
