# OpenStax Psychology 2e fixture

This folder holds a plain-text copy of OpenStax *Psychology 2e* so the team can ingest the same book again and compare the vault.

- Source catalog: https://openstax.org/details/books/psychology-2e
- The review that produced this extract recorded the book as CC BY 4.0.
- The extract's own front matter says the textbook content is licensed CC BY-NC-SA 4.0 and asks redistributors to keep the line "Access for free at openstax.org."
- Keep that attribution with any copy of this text. Do not drop it when the vault is rebuilt.

`psychology-2e.txt` is the text that was posted to `POST /api/ingest`. `build-vault.mjs` (repo script `scripts/build-openstax-vault.mjs`) reads it and writes `ingest-report.json` plus a gzipped vault snapshot after a successful run. `scripts/check-openstax-quality.mjs` prints the coverage, junk, duplicate, link, category, and source-span numbers used to compare runs.
