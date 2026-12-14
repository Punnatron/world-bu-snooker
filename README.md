# World BU Snooker Champions — Vercel Open League

This version uses Vercel for both hosting and shared storage. Players do **not** need GitHub, Vercel, Supabase, or any other account.

## What it does

- Vercel hosts the website and the `/api/league` serverless function.
- Vercel Blob stores one shared JSON league file (Season 2 players, points, avatars, activity log).
- Everyone can view, add, edit, change profile photos, change scores, and delete Season 2 players. No Admin role and no sign-in.
- Season 1 is hard-coded as a read-only archive and is not writable through the API.
- The browser refreshes the shared league about every 7 seconds.
- Optimistic ETag checks catch most simultaneous-save conflicts and ask the person to retry instead of silently replacing another recent change.
- Profile images are resized in the browser and stored with the shared league data.

## Important public-editing warning

There is deliberately no Admin or sign-in. Anyone who can open the public website can also edit or delete any Season 2 player. Do not use this setup for private or sensitive information. A visitor may vandalize the board. The API validates names, points and image types, but it does not prove who submitted a change or prevent all abuse. Keep a backup of the league data.

## Deploy from GitHub

1. Extract this ZIP.
2. Upload **all files and folders inside the ZIP** to the root of the GitHub repository (not the ZIP file itself). The root should contain `index.html`, `package.json`, `vercel.json`, and `api/league.js`.
3. In Vercel, choose **Add New → Project**, connect GitHub, and Import the repository.
4. Framework Preset: **Other**. Leave Build Command empty. Output Directory: `.`.
5. Deploy once. The `/api/league` function will be part of the project.

## Connect Vercel Blob (required for shared data)

1. Open the project in Vercel.
2. Go to **Storage** → **Create Database** → **Blob**.
3. Create a Blob store with **Public** access and connect it to this project.
4. Enable the **Production** environment (and Preview if you want to test preview deployments). Vercel adds `BLOB_READ_WRITE_TOKEN` to the project automatically.
5. Redeploy the project after creating/connecting the store so the Function receives the token.
6. Open your live URL. The first visit seeds Season 2 with the nine supplied players at 0 points. Season 1 remains the supplied fixed archive.

## Test the shared board

1. Open the URL in a normal browser and add a test player.
2. Open the same URL in a private/incognito window or another device.
3. The new player should appear after the automatic refresh (about 7 seconds).
4. Change a name or photo in one browser; verify it appears in the other browser.
5. Check Season 1: it has no edit controls.

## Data and pricing

Vercel Blob is available on Vercel plans, with Hobby usage free within the published limits. Usage limits apply; if limits are exceeded, Blob operations may stop until the usage window resets. See the current Vercel Blob pricing page before using it for a busy public site.

## Local preview

Opening `index.html` directly (`file://`) runs in local-only mode because `/api/league` is not available. For shared functionality, test through a deployed Vercel URL after connecting Blob.
