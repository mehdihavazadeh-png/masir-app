# مسیر · Masir

A personal coaching app (installable PWA, Persian, offline-first).

- All personal content (axes, goals, habits, plans) and all logged data live in a **separate private repository**; this repo holds only code.
- Data is stored on the device first, then synced to the private repo through the GitHub contents API with a fine-grained token the owner enters in the app's settings.
- Files in the private data repo: `config.json` and `plan.json` (written by the coach), `state.json` and `log/YYYY-MM.json` (written by the app).

Fonts: Vazirmatn, SIL Open Font License 1.1.
