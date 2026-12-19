# Orumi import setup

Production at https://orumi.live uses the Google Identity Services browser token client in googleDrive.ts. Its public client ID is origin-restricted. The Drive token stays in memory in the browser. The server status flag for Drive describes only the optional server OAuth flow used on other origins.

Register the following callback with both providers and use it as the exact value of DRIVE_IMPORT_REDIRECT_URI and NOTION_IMPORT_REDIRECT_URI on the Render web service.

    https://stash-live-engine.onrender.com/api/vaults/imports/callback

For Google, enable the Drive API for a Web application OAuth client. Configure its audience and drive.file consent. Store DRIVE_CLIENT_ID and DRIVE_CLIENT_SECRET on the web service. This grants read access to the user's Drive. Orumi lists supported file metadata, then downloads only items selected for import.

For Notion, configure a public OAuth integration with read content capability. Set NOTION_CLIENT_ID and NOTION_CLIENT_SECRET on the web service. Share only intended pages at consent. Notion child pages must be individually selected. This importer supports text and simple tables. It skips files and images.

Keep all credentials in server settings. GET /api/vaults/imports/status reports presence of configuration only. Verify consent and a selected import separately for each provider. Import sessions last 20 minutes in one server process. End session clears Orumi's session. Revoke provider consent separately if needed. Imported snapshots remain in the destination vault until deleted. Reimport creates another copy.

## Reproduce the document replay

Run in PowerShell from the repository root after installing dependencies.

    $env:NODE_ENV='production'
    $env:TSX_TSCONFIG_PATH=(Resolve-Path tsconfig.json).Path
    node --import tsx engine/scripts/verify-imports.mjs "$HOME/Downloads/orumi-comprehensive-test-dossier.pdf" "$HOME/Downloads/AI-in-Science.pdf" "$HOME/Downloads/uberpitchdeck-170823132244.pdf"

The local benchmark excludes PDF parsing time, external APIs, browser paint and speech. It checks exact series and two guard cases using local keyword retrieval. The provider simulations live in connectors.test.ts.

Google Picker requires VITE_GOOGLE_PICKER_API_KEY in the frontend build and the Google Picker API enabled in the same project as the OAuth client (221475751485). Restrict the browser key to Picker API and the documented Orumi and Google Picker referrers. The Picker grants access before Orumi retrieves selected file metadata. No broad-scope fallback is provided. Existing server file listings include only files already authorized for this app.
