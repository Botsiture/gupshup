# Gupshup source import

This repository is prepared with a one-time source importer.

1. Download the prepared `gupshup-source.zip` archive from the ChatGPT conversation.
2. Open the repository's **Add file → Upload files** page.
3. Upload the ZIP to the repository root with the exact name `gupshup-source.zip`, then commit it to `main`.
4. The **Import Gupshup source archive** GitHub Action starts automatically. It validates the ZIP, extracts the complete project, commits the source files, creates the npm lockfile, and runs database-schema, TypeScript and production-build checks.

The importer keeps the ZIP out of the final source tree. Once the import completes, this README will be replaced by the app's full setup and deployment guide.

**Important:** Do not upload a real `.env` file or any database password / Supabase service-role key to GitHub. Add production secrets only in your hosting provider's environment-variable settings.
