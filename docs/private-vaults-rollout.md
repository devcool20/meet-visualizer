# Private vaults staging rollout

1. Use a dedicated staging Supabase project. Apply the [private vaults migration](../supabase/migrations/20261208000000_private_vaults.sql). It creates the vault tables, search and queue functions, and the private `stash-vault-files` bucket.
2. Enable email and password sign-in with email confirmation in Supabase Auth. Allow the staging origin's `/login` and `/reset-password` redirect URLs. Configure the frontend with that project's `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, the staging `VITE_STASH_API_URL`, and `VITE_STASH_ACCOUNT_AUTH=1`. Redeploy the frontend after updating these build-time settings.
3. Give the staging engine `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and server-only Bedrock credentials with access to `amazon.titan-embed-text-v2:0` and the chat model. Set the AWS region and set `STASH_VAULT_CHAT_MODEL` if the vault chat model differs from the existing Bedrock default. Set `STASH_VAULTS_ENABLED=1` in the engine environment after applying the migration. Restart the engine using the full engine build so both the server and the extraction worker are present. The vault routes verify users against Supabase even when the rest of the engine uses its local demo profile.
4. Run a single meeting engine instance for V1. Meeting host admission and vault selection are held in that instance alongside the existing room registry. Use a separate staging project and keep production vaults disabled until the checks below pass.

The local vault preview uses port 5199 for the frontend and 5197 for the engine. If Titan embeddings are unavailable, documents remain searchable by keyword and show a reindex option. Once Titan access is available, use **Reindex** to add semantic search to those documents.

## Staging acceptance

- Create and verify two email accounts. Confirm password recovery and sign-out. In the first account, upload two years of quarterly figures and a product brief to separate vaults. Test a CSV or workbook row, a searchable PDF or DOCX paragraph, and a scanned PDF that should fail with an OCR message.
- Check an exact quarter, a year-over-year chart, a calculation, a follow-up, and a question with an unspecified year. Verify the source names, page or sheet ranges, and each plotted value against the originals. Retry a failed document and confirm that deletion removes the underlying private object and searchable evidence.
- Join a meeting from a guest browser. Ask a private question as the authenticated host, then inspect the guest view, incoming card messages, and the host's outbound camera video. The private answer should appear in none of them. Switch vaults, then leave as host and repeat as the new host. The previous selection and follow-up context should be cleared.
- Record SQL retrieval, query embedding plus retrieval, and request-to-card latency separately after warming the service. Also record microphone-to-card time for a voice prompt. Repeat at representative vault sizes before adding an approximate vector index.

After staging passes, repeat the migration and environment setup on the production projects and enable both the frontend account flag and engine vault flag. To return to the public dashboard, set `VITE_STASH_ACCOUNT_AUTH=0` and rebuild the frontend. Set `STASH_VAULTS_ENABLED=0` and restart the engine to suspend private vault API access. The dashboard and the public meeting path remain available while vault routes are disabled.


## Guest vaults

To open real vaults without account screens, enable anonymous sign-ins in the Supabase project. On the frontend set VITE_STASH_ACCOUNT_AUTH=0 and VITE_STASH_GUEST_VAULTS=1 alongside the Supabase URL, public key, and engine URL. Use the same private bucket, migration, and engine configuration above. Confirm two different browser profiles see separate vaults, while a reload in the same profile retains access. Test upload, chart generation, and host-only meeting use before enabling production guest vaults. Clearing browser data or using another browser loses access to guest vaults.
