const path = require('path');
const Database = require('better-sqlite3');

const DB_PATH = path.join(__dirname, 'aegis_swarm.db');
const db = new Database(DB_PATH);

// Enable WAL mode and foreign keys for reliability
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function ensureVehicleColumns() {
  const columns = db.prepare('PRAGMA table_info(vehicles)').all().map((c) => c.name);
  if (!columns.includes('route_waypoints')) {
    db.exec('ALTER TABLE vehicles ADD COLUMN route_waypoints TEXT');
  }
  if (!columns.includes('is_rerouted')) {
    db.exec('ALTER TABLE vehicles ADD COLUMN is_rerouted INTEGER NOT NULL DEFAULT 0');
  }
  if (!columns.includes('distance_km')) {
    db.exec('ALTER TABLE vehicles ADD COLUMN distance_km REAL');
  }
  if (!columns.includes('eta_minutes')) {
    db.exec('ALTER TABLE vehicles ADD COLUMN eta_minutes INTEGER');
  }
  if (!columns.includes('initial_distance_km')) {
    db.exec('ALTER TABLE vehicles ADD COLUMN initial_distance_km REAL');
  }
}

function ensureStabilizedUrgencySupport() {
  const tableDef = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'relief_camps'`)
    .get();
  if (tableDef && tableDef.sql && !tableDef.sql.includes('STABILIZED')) {
    db.pragma('foreign_keys = OFF');
    db.transaction(() => {
      db.exec(`
        CREATE TABLE relief_camps_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          lat REAL NOT NULL,
          lng REAL NOT NULL,
          population INTEGER NOT NULL DEFAULT 0,
          urgency_level TEXT NOT NULL CHECK(urgency_level IN ('CRITICAL', 'HIGH', 'MODERATE', 'LOW', 'STABILIZED')),
          needed_item TEXT NOT NULL,
          needed_qty INTEGER NOT NULL DEFAULT 0
        );
        INSERT INTO relief_camps_new SELECT * FROM relief_camps;
        DROP TABLE relief_camps;
        ALTER TABLE relief_camps_new RENAME TO relief_camps;
      `);
    })();
    db.pragma('foreign_keys = ON');
  }
}

function initializeDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS warehouses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      medical_kits INTEGER NOT NULL DEFAULT 0,
      food_rations INTEGER NOT NULL DEFAULT 0,
      water_liters INTEGER NOT NULL DEFAULT 0,
      generators INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS relief_camps (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      population INTEGER NOT NULL DEFAULT 0,
      urgency_level TEXT NOT NULL CHECK(urgency_level IN ('CRITICAL', 'HIGH', 'MODERATE', 'LOW', 'STABILIZED')),
      needed_item TEXT NOT NULL,
      needed_qty INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS vehicles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      callsign TEXT NOT NULL UNIQUE,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('IDLE', 'LOADING', 'EN_ROUTE', 'DELIVERING', 'REROUTING')),
      cargo_type TEXT NOT NULL DEFAULT 'NONE',
      cargo_qty INTEGER NOT NULL DEFAULT 0,
      assigned_camp_id INTEGER,
      route_waypoints TEXT,
      is_rerouted INTEGER NOT NULL DEFAULT 0,
      distance_km REAL,
      eta_minutes INTEGER,
      initial_distance_km REAL,
      FOREIGN KEY (assigned_camp_id) REFERENCES relief_camps(id)
    );

    CREATE TABLE IF NOT EXISTS hazards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      severity TEXT NOT NULL CHECK(severity IN ('EXTREME', 'SEVERE', 'HIGH', 'MODERATE')),
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      radius_meters INTEGER NOT NULL,
      active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS agent_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      timestamp TEXT NOT NULL,
      agent_name TEXT NOT NULL,
      message TEXT NOT NULL,
      decision_type TEXT NOT NULL
    );
  `);

  ensureVehicleColumns();
  ensureStabilizedUrgencySupport();

  const warehouseCount = db.prepare('SELECT COUNT(*) AS count FROM warehouses').get().count;
  if (warehouseCount === 0) {
    seedInitialData();
  }
}

function seedInitialData({ withResetLog = false } = {}) {
  const insertWarehouse = db.prepare(`
    INSERT INTO warehouses (name, lat, lng, medical_kits, food_rations, water_liters, generators)
    VALUES (@name, @lat, @lng, @medical_kits, @food_rations, @water_liters, @generators)
  `);

  const insertCamp = db.prepare(`
    INSERT INTO relief_camps (name, lat, lng, population, urgency_level, needed_item, needed_qty)
    VALUES (@name, @lat, @lng, @population, @urgency_level, @needed_item, @needed_qty)
  `);

  const insertVehicle = db.prepare(`
    INSERT INTO vehicles (
      callsign, lat, lng, status, cargo_type, cargo_qty,
      assigned_camp_id, route_waypoints, is_rerouted, distance_km, eta_minutes, initial_distance_km
    )
    VALUES (
      @callsign, @lat, @lng, @status, @cargo_type, @cargo_qty,
      @assigned_camp_id, @route_waypoints, @is_rerouted, @distance_km, @eta_minutes, @initial_distance_km
    )
  `);

  const insertHazard = db.prepare(`
    INSERT INTO hazards (type, severity, lat, lng, radius_meters, active)
    VALUES (@type, @severity, @lat, @lng, @radius_meters, @active)
  `);

  const insertLog = db.prepare(`
    INSERT INTO agent_logs (timestamp, agent_name, message, decision_type)
    VALUES (@timestamp, @agent_name, @message, @decision_type)
  `);

  const seedTransaction = db.transaction(() => {
    const warehouses = [
      {
        name: 'WH-BLR-Central (Peenya Hub)',
        lat: 13.0285,
        lng: 77.5197,
        medical_kits: 450,
        food_rations: 2400,
        water_liters: 12000,
        generators: 18,
      },
      {
        name: 'WH-BLR-East (Whitefield Depot)',
        lat: 12.9698,
        lng: 77.7499,
        medical_kits: 320,
        food_rations: 1800,
        water_liters: 9500,
        generators: 12,
      },
      {
        name: 'WH-KLR-East (Kolar Logistics Node)',
        lat: 13.1362,
        lng: 78.1291,
        medical_kits: 210,
        food_rations: 1500,
        water_liters: 8000,
        generators: 10,
      },
      {
        name: 'WH-TMK-North (Tumakuru Staging Base)',
        lat: 13.3392,
        lng: 77.114,
        medical_kits: 280,
        food_rations: 2100,
        water_liters: 11000,
        generators: 14,
      },
    ];
    warehouses.forEach((w) => insertWarehouse.run(w));

    const camps = [
      {
        name: 'Camp Alpha - Bellandur Flood Zone',
        lat: 12.926,
        lng: 77.6762,
        population: 1250,
        urgency_level: 'CRITICAL',
        needed_item: 'water_liters',
        needed_qty: 4000,
      },
      {
        name: 'Camp Bravo - Ramanagara Lowlands',
        lat: 12.715,
        lng: 77.2814,
        population: 890,
        urgency_level: 'CRITICAL',
        needed_item: 'medical_kits',
        needed_qty: 140,
      },
      {
        name: 'Camp Charlie - Yelahanka Airfield Shelter',
        lat: 13.1007,
        lng: 77.5963,
        population: 640,
        urgency_level: 'HIGH',
        needed_item: 'food_rations',
        needed_qty: 950,
      },
      {
        name: 'Camp Delta - Hoskote Industrial Relief',
        lat: 13.0707,
        lng: 77.7981,
        population: 520,
        urgency_level: 'HIGH',
        needed_item: 'generators',
        needed_qty: 5,
      },
      {
        name: 'Camp Echo - Kanakapura Riverbank',
        lat: 12.5462,
        lng: 77.4199,
        population: 410,
        urgency_level: 'MODERATE',
        needed_item: 'food_rations',
        needed_qty: 600,
      },
      {
        name: 'Camp Foxtrot - Chikkaballapur Sector',
        lat: 13.4355,
        lng: 77.7315,
        population: 380,
        urgency_level: 'MODERATE',
        needed_item: 'water_liters',
        needed_qty: 2200,
      },
    ];
    camps.forEach((c) => insertCamp.run(c));

    const vehicles = [
      {
        callsign: 'AEGIS-01',
        lat: 12.968,
        lng: 77.695,
        status: 'EN_ROUTE',
        cargo_type: 'water_liters',
        cargo_qty: 2500,
        assigned_camp_id: 1,
        route_waypoints: JSON.stringify([
          [12.968, 77.695],
          [12.952, 77.699],
          [12.926, 77.6762],
        ]),
        is_rerouted: 0,
        distance_km: 5.4,
        eta_minutes: 9,
        initial_distance_km: 5.4,
      },
      {
        callsign: 'AEGIS-02',
        lat: 12.845,
        lng: 77.428,
        status: 'EN_ROUTE',
        cargo_type: 'medical_kits',
        cargo_qty: 120,
        assigned_camp_id: 2,
        route_waypoints: JSON.stringify([
          [12.845, 77.428],
          [12.768, 77.412],
          [12.715, 77.2814],
        ]),
        is_rerouted: 1,
        distance_km: 23.8,
        eta_minutes: 34,
        initial_distance_km: 23.8,
      },
      {
        callsign: 'AEGIS-03',
        lat: 13.062,
        lng: 77.558,
        status: 'EN_ROUTE',
        cargo_type: 'food_rations',
        cargo_qty: 800,
        assigned_camp_id: 3,
        route_waypoints: JSON.stringify([
          [13.062, 77.558],
          [13.1007, 77.5963],
        ]),
        is_rerouted: 0,
        distance_km: 6.1,
        eta_minutes: 10,
        initial_distance_km: 6.1,
      },
      {
        callsign: 'AEGIS-04',
        lat: 13.012,
        lng: 77.762,
        status: 'LOADING',
        cargo_type: 'generators',
        cargo_qty: 4,
        assigned_camp_id: 4,
        route_waypoints: JSON.stringify([
          [13.012, 77.762],
          [13.0707, 77.7981],
        ]),
        is_rerouted: 0,
        distance_km: 7.6,
        eta_minutes: 12,
        initial_distance_km: 7.6,
      },
      {
        callsign: 'AEGIS-05',
        lat: 13.312,
        lng: 77.168,
        status: 'IDLE',
        cargo_type: 'NONE',
        cargo_qty: 0,
        assigned_camp_id: null,
        route_waypoints: null,
        is_rerouted: 0,
        distance_km: null,
        eta_minutes: null,
        initial_distance_km: null,
      },
    ];
    vehicles.forEach((v) => insertVehicle.run(v));

    const hazards = [
      {
        type: 'FLASH_FLOOD',
        severity: 'SEVERE',
        lat: 12.905,
        lng: 77.645,
        radius_meters: 4800,
        active: 1,
      },
      {
        type: 'LANDSLIDE_SQUALL',
        severity: 'HIGH',
        lat: 12.748,
        lng: 77.322,
        radius_meters: 6200,
        active: 1,
      },
    ];
    hazards.forEach((h) => insertHazard.run(h));

    const now = Date.now();
    const initialLogs = [
      {
        timestamp: new Date(now - 240000).toISOString(),
        agent_name: 'WeatherAgent',
        message:
          'Detected SEVERE FLASH_FLOOD cell over Bellandur-ORR basin (radius 4.8 km). Marking corridor hazardous.',
        decision_type: 'HAZARD_ALERT',
      },
      {
        timestamp: new Date(now - 195000).toISOString(),
        agent_name: 'WeatherAgent',
        message:
          'HIGH severity LANDSLIDE_SQUALL active near Ramanagara-Bidadi highway corridor (radius 6.2 km).',
        decision_type: 'HAZARD_ALERT',
      },
      {
        timestamp: new Date(now - 150000).toISOString(),
        agent_name: 'InventoryAgent',
        message:
          'Allocated 2,500 L water from WH-BLR-East and 120 medical kits from WH-BLR-Central for critical camps.',
        decision_type: 'STOCK_ALLOCATION',
      },
      {
        timestamp: new Date(now - 110000).toISOString(),
        agent_name: 'RouteAgent',
        message:
          'Computed hazard-avoiding trajectory for AEGIS-01 via Sarjapur bypass to Camp Alpha (Bellandur).',
        decision_type: 'ROUTE_OPTIMIZATION',
      },
      {
        timestamp: new Date(now - 70000).toISOString(),
        agent_name: 'RouteAgent',
        message: 'Rerouted AEGIS-02 south of Ramanagara squall boundary toward Camp Bravo.',
        decision_type: 'REROUTE_DISPATCH',
      },
      {
        timestamp: new Date(now - 35000).toISOString(),
        agent_name: 'CoordinatorAgent',
        message:
          'Swarm consensus reached: 3 convoys EN_ROUTE, 1 LOADING at Whitefield Depot, 1 standby at Tumakuru.',
        decision_type: 'SWARM_CONSENSUS',
      },
    ];
    initialLogs.forEach((l) => insertLog.run(l));

    if (withResetLog) {
      insertLog.run({
        timestamp: new Date().toISOString(),
        agent_name: 'CoordinatorAgent',
        message: 'System reset by Command Operator',
        decision_type: 'SYSTEM_RESET',
      });
    }
  });

  seedTransaction();
}

function resetDatabase() {
  const clearTransaction = db.transaction(() => {
    db.exec(`
      DELETE FROM vehicles;
      DELETE FROM relief_camps;
      DELETE FROM warehouses;
      DELETE FROM hazards;
      DELETE FROM agent_logs;
      DELETE FROM sqlite_sequence WHERE name IN ('vehicles', 'relief_camps', 'warehouses', 'hazards', 'agent_logs');
    `);
  });
  clearTransaction();
  seedInitialData({ withResetLog: true });
}

initializeDatabase();

module.exports = {
  db,
  resetDatabase,
};
