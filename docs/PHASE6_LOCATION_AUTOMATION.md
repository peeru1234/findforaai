# FINDORA AI — Phase 6: Campus Location Intelligence & Automation

## 1. Configurable OpenStreetMap Campus Map
- Built with **React Leaflet** and **OpenStreetMap** (`src/pages/CampusMapPage.tsx`, `src/components/LocationPickerMap.tsx`, `src/config/campus.ts`).
- Configurable via `.env` (`VITE_CAMPUS_NAME`, `VITE_CAMPUS_CENTER_LAT`, `VITE_CAMPUS_CENTER_LNG`, `VITE_CAMPUS_ZOOM`) or directly from the **Configure Campus Coordinates** panel on `/map`—never hardcoding a real university location.
- Displays 5 campus facility markers (**Library**, **Canteen**, **Classroom**, **Parking**, **Hostel**), Lost/Found item markers, campus-area search, category filter, and lost/found status filter.
- Supports manual map click & landmark selection on reporting forms without relying on browser GPS.

## 2. Haversine Proximity & Background Automation
- `backend/app/matching.py` computes geodesic distance using the Haversine formula (`_haversine_meters`) with automatic landmark-offset fallback when only `zone_id` is provided, recording `distance_meters` in `evidence_details`.
- `backend/app/automation.py` wires FastAPI `BackgroundTasks` on `POST /api/items/lost` and `POST /api/items/found` (`New report → LangGraph matching → candidate match → deduplicated in-app + optional SMTP email / n8n webhook`).
- Exportable n8n blueprint included at [automation/n8n_findora_workflow.json](file:///c:/Users/P/promptwar/automation/n8n_findora_workflow.json).
- Reminder dispatch (`POST /api/jobs/reminders/run`) and job monitoring (`GET /api/jobs/status`) prevent duplicate reminders via `sent_dedupe_keys`.

## 3. Admin Analytics
- `GET /api/admin/analytics` computes live database metrics: lost/found reports by category, recovery rate, average recovery time (hours), active investigations, and campus hotspot locations.
