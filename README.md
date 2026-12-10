# AEGIS SWARM // Autonomous Disaster Logistics

A full-stack multi-agent emergency response and supply chain logistics command center built for Bengaluru and surrounding Karnataka districts.

## Tech Stack
- **Frontend**: React (Vite), Tailwind CSS, Lucide React, React-Leaflet (OpenStreetMap / CARTO Dark Matter)
- **Backend**: Node.js, Express, SQLite (`better-sqlite3`), CORS
- **Optional AI Hook**: Gemini API (`gemini-2.0-flash`) via `GEMINI_API_KEY` in `/server/.env`

## Project Structure
- `/server` — Express API, SQLite schema & seed data (`db.js`), 4-agent orchestration & movement ticker (`swarmEngine.js`), optional Gemini reasoner (`aiReasoner.js`), and REST endpoints (`routes.js`).
- `/client` — Dark-mode tactical command dashboard (`App.jsx`), interactive Leaflet map (`TacticalMap.jsx`), live fleet & camp drawer (`StatusDrawer.jsx`), and filterable swarm terminal (`AgentFeed.jsx`).

## Running Locally

### 1. Start the Backend (`http://localhost:5000`)
```bash
cd server
npm install
npm start
```

### 2. Start the Frontend (`http://localhost:5173`)
```bash
cd client
npm install
npm run dev
```

### Optional: Enable Gemini Tactical Briefs & NL Parsing
Create `server/.env`:
```env
GEMINI_API_KEY=your_gemini_api_key_here
```
If no key is set, the swarm seamlessly uses deterministic structured reasoning logs and keyword/entity command parsing.

## Integration Tests
With the backend running on port `5000`:
```bash
cd server
npm test
```

## Quick Demo Flow
1. Open `http://localhost:5173/` and observe the live Bengaluru tactical map, KPI cards, and Fleet/Camp Telemetry Drawer.
2. Click **Trigger Flash Flood** to spawn a severe flood along an active convoy's corridor and watch `WeatherAgent` + `RouteAgent` reroute it onto a dashed amber detour.
3. Click **Trigger Critical SOS** to escalate a camp and watch `InventoryAgent` + `CoordinatorAgent` dispatch `AEGIS-05`.
4. Test the **Natural-Language Command Console** using the quick-prompt chips (e.g., `"Flood reported near Mysore Road, reroute all trucks"` or `"Send 400 water liters to Kengeri Camp"`).
5. Toggle **AUTOPILOT: ON** for 5-second autonomous swarm cycles, or click **Reset Demo** to restore the initial state.


