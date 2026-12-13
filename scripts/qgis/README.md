# QGIS checks (development only)

Ractify does not need QGIS: every GIS function runs in the web app and on the server. QGIS is used here as an
independent reference to check Ractify's spatial analysis, measuring and coordinate conversion.

1. Run QGIS with the QGIS MCP plugin listening on localhost:9876 (headless: `xvfb-run qgis` with the plugin's
   server set to start automatically).
2. `python3 -I scripts/qgis/validate.py` rewrites `src/core/gis/__fixtures__/qgis-reference.json` from QGIS.
3. `npx vitest run src/core/gis/analysis` checks Ractify against it (distances within 1 cm, identical
   within-distance and intersection selections, lengths within 1 mm, areas within 0.01 %, CRS within 2 cm).

The test geometry is fictional and is never loaded into the app.
