const express = require('express');
const { db, resetDatabase } = require('./db');
const { runSwarmCycle, logAgentDecision } = require('./swarmEngine');
const { parseNaturalLanguageCommand } = require('./aiReasoner');

const router = express.Router();

let autopilotEnabled = false;

function isAutopilotEnabled() {
  return autopilotEnabled;
}

function getFullState() {
  const warehouses = db.prepare('SELECT * FROM warehouses ORDER BY id ASC').all();
  const relief_camps = db.prepare('SELECT * FROM relief_camps ORDER BY id ASC').all();
  const rawVehicles = db
    .prepare(
      `
      SELECT
        v.*,
        rc.name AS assigned_camp_name
      FROM vehicles v
      LEFT JOIN relief_camps rc ON v.assigned_camp_id = rc.id
      ORDER BY v.id ASC
    `
    )
    .all();

  const vehicles = rawVehicles.map((v) => {
    let parsedWaypoints = [];
    if (v.route_waypoints) {
      try {
        const parsed = JSON.parse(v.route_waypoints);
        if (Array.isArray(parsed)) parsedWaypoints = parsed;
      } catch {
        parsedWaypoints = [];
      }
    }
    return {
      ...v,
      route_waypoints: parsedWaypoints,
    };
  });

  const hazards = db.prepare('SELECT * FROM hazards WHERE active = 1 ORDER BY id ASC').all();
  const agent_logs = db.prepare('SELECT * FROM agent_logs ORDER BY id DESC LIMIT 50').all();

  return {
    warehouses,
    relief_camps,
    vehicles,
    hazards,
    agent_logs,
    autopilot: autopilotEnabled,
    timestamp: new Date().toISOString(),
  };
}

/**
 * GET /api/state
 * Returns all warehouses, relief camps, vehicles, active hazards,
 * and the latest 50 agent logs in a single JSON response.
 */
router.get('/state', (req, res) => {
  try {
    res.json(getFullState());
  } catch (error) {
    console.error('Error fetching swarm state:', error);
    res.status(500).json({ error: 'Failed to retrieve swarm state' });
  }
});

/**
 * POST /api/swarm/run
 * Manually triggers one full evaluation cycle of all 4 agents in sequence.
 */
router.post('/swarm/run', (req, res) => {
  try {
    const summary = runSwarmCycle({ trigger: 'MANUAL_SWARM_CYCLE' });
    res.json({
      ok: true,
      summary,
      ...getFullState(),
    });
  } catch (error) {
    console.error('Error running swarm cycle:', error);
    res.status(500).json({ error: 'Failed to execute swarm cycle' });
  }
});

/**
 * POST /api/simulate/flash-flood
 * Spawns a high-severity Flash Flood directly along an EN_ROUTE vehicle's path
 * (or on a Bengaluru arterial road if none are moving) and runs the Swarm Engine.
 */
router.post('/simulate/flash-flood', (req, res) => {
  try {
    const enRouteVehicles = db
      .prepare(
        `
        SELECT v.*, rc.lat AS camp_lat, rc.lng AS camp_lng
        FROM vehicles v
        LEFT JOIN relief_camps rc ON v.assigned_camp_id = rc.id
        WHERE UPPER(v.status) = 'EN_ROUTE'
        ORDER BY v.is_rerouted ASC, v.id ASC
      `
      )
      .all();

    let hazardLat = 12.9784;
    let hazardLng = 77.6408;
    let targetLabel = 'Indiranagar-ORR arterial corridor';

    if (enRouteVehicles.length > 0) {
      const target = enRouteVehicles[0];
      let waypoints = null;
      if (target.route_waypoints) {
        try {
          waypoints = JSON.parse(target.route_waypoints);
        } catch {
          waypoints = null;
        }
      }

      if (Array.isArray(waypoints) && waypoints.length >= 2) {
        const midIdx = Math.floor((waypoints.length - 1) / 2);
        const p1 = waypoints[midIdx];
        const p2 = waypoints[midIdx + 1];
        hazardLat = Number(((p1[0] + p2[0]) / 2).toFixed(5));
        hazardLng = Number(((p1[1] + p2[1]) / 2).toFixed(5));
      } else if (target.camp_lat != null && target.camp_lng != null) {
        hazardLat = Number(((target.lat + target.camp_lat) / 2).toFixed(5));
        hazardLng = Number(((target.lng + target.camp_lng) / 2).toFixed(5));
      }
      targetLabel = `${target.callsign} active corridor`;
    }

    db.prepare(
      `
      INSERT INTO hazards (type, severity, lat, lng, radius_meters, active)
      VALUES ('FLASH_FLOOD', 'SEVERE', ?, ?, 4500, 1)
    `
    ).run(hazardLat, hazardLng);

    logAgentDecision(
      'WeatherAgent',
      `SIMULATOR EVENT: Severe Flash Flood cell spawned on ${targetLabel} at [${hazardLat.toFixed(
        3
      )}, ${hazardLng.toFixed(3)}].`,
      'SIMULATION_HAZARD'
    );

    const summary = runSwarmCycle({ trigger: 'SIMULATE_FLASH_FLOOD' });

    res.json({
      ok: true,
      summary,
      ...getFullState(),
    });
  } catch (error) {
    console.error('Error simulating flash flood:', error);
    res.status(500).json({ error: 'Failed to simulate flash flood' });
  }
});

/**
 * POST /api/simulate/critical-sos
 * Elevates a MODERATE relief camp to CRITICAL urgency (medical kits depleted to 5%)
 * and runs the Swarm Engine so InventoryAgent & CoordinatorAgent dispatch an IDLE unit.
 */
router.post('/simulate/critical-sos', (req, res) => {
  try {
    let candidate = db
      .prepare(
        `
        SELECT * FROM relief_camps
        WHERE UPPER(urgency_level) = 'MODERATE'
          AND id NOT IN (SELECT assigned_camp_id FROM vehicles WHERE assigned_camp_id IS NOT NULL)
        ORDER BY RANDOM()
        LIMIT 1
      `
      )
      .get();

    if (!candidate) {
      candidate = db
        .prepare(
          `
          SELECT * FROM relief_camps
          WHERE UPPER(urgency_level) != 'CRITICAL'
          ORDER BY RANDOM()
          LIMIT 1
        `
        )
        .get();
    }

    if (!candidate) {
      return res.status(409).json({
        error: 'All relief camps are already at CRITICAL urgency.',
      });
    }

    db.prepare(
      `
      UPDATE relief_camps
      SET urgency_level = 'CRITICAL',
          needed_item = 'medical_kits',
          needed_qty = 150
      WHERE id = ?
    `
    ).run(candidate.id);

    logAgentDecision(
      'CoordinatorAgent',
      `CRITICAL SOS RECEIVED: ${candidate.name} medical kit reserves dropped to 5% — escalated to CRITICAL urgency (150 medical kits needed).`,
      'SOS_ALERT'
    );

    const summary = runSwarmCycle({ trigger: 'SIMULATE_CRITICAL_SOS' });

    res.json({
      ok: true,
      summary,
      ...getFullState(),
    });
  } catch (error) {
    console.error('Error simulating critical SOS:', error);
    res.status(500).json({ error: 'Failed to simulate critical SOS' });
  }
});

/**
 * POST /api/simulate/toggle-autopilot
 * Toggles autonomous 5-second swarm evaluation cycles.
 */
router.post('/simulate/toggle-autopilot', (req, res) => {
  try {
    autopilotEnabled = !autopilotEnabled;
    logAgentDecision(
      'CoordinatorAgent',
      autopilotEnabled
        ? 'AUTOPILOT ENGAGED: Swarm will autonomously evaluate hazards and dispatch every 5 seconds.'
        : 'AUTOPILOT DISENGAGED: Swarm returned to manual command trigger.',
      'AUTOPILOT_TOGGLE'
    );

    if (autopilotEnabled) {
      runSwarmCycle({ trigger: 'AUTOPILOT' });
    }

    res.json({
      ok: true,
      autopilot: autopilotEnabled,
      ...getFullState(),
    });
  } catch (error) {
    console.error('Error toggling autopilot:', error);
    res.status(500).json({ error: 'Failed to toggle autopilot mode' });
  }
});

/**
 * POST /api/swarm/command
 * Parses a natural-language disaster command (via Gemini if configured, or deterministic fallback),
 * mutates world state accordingly, and executes the 4-agent swarm pipeline.
 */
router.post('/swarm/command', async (req, res) => {
  try {
    const command = (req.body?.command || '').trim();
    if (!command) {
      return res.status(400).json({ error: 'Command text is required.' });
    }

    const camps = db.prepare('SELECT * FROM relief_camps ORDER BY id ASC').all();
    const { parsed, source } = await parseNaturalLanguageCommand(command, camps);

    logAgentDecision(
      'CoordinatorAgent',
      `COMMAND DIRECTIVE [${source.toUpperCase()}]: "${command}"`,
      'COMMAND_DIRECTIVE'
    );

    if (parsed.intent === 'SPAWN_HAZARD') {
      const hType = parsed.hazardType || 'FLASH_FLOOD';
      const severity = parsed.severity || 'SEVERE';
      const lat = Number(parsed.lat) || 12.942;
      const lng = Number(parsed.lng) || 77.523;
      const radius = Number(parsed.radiusMeters) || 4800;
      const locName = parsed.locationName || 'Bengaluru Corridor';

      db.prepare(
        `
        INSERT INTO hazards (type, severity, lat, lng, radius_meters, active)
        VALUES (?, ?, ?, ?, ?, 1)
      `
      ).run(hType, severity, lat, lng, radius);

      logAgentDecision(
        'WeatherAgent',
        `Directive processed: Spawned ${severity} ${hType} near ${locName} [${lat.toFixed(
          3
        )}, ${lng.toFixed(3)}] (radius ${(radius / 1000).toFixed(1)} km).`,
        'HAZARD_ALERT'
      );

      if (parsed.rerouteAll) {
        db.prepare(
          `UPDATE vehicles SET status = 'REROUTING', is_rerouted = 1 WHERE UPPER(status) = 'EN_ROUTE'`
        ).run();
      }
    } else if (parsed.intent === 'SUPPLY_REQUEST') {
      const allowedItems = ['medical_kits', 'food_rations', 'water_liters', 'generators'];
      const itemCol = allowedItems.includes(parsed.itemCol) ? parsed.itemCol : 'water_liters';
      const qty = Math.max(1, Number(parsed.qty) || 400);

      let targetCamp = parsed.campId
        ? camps.find((c) => c.id === Number(parsed.campId))
        : null;

      if (!targetCamp && parsed.campName) {
        const info = db
          .prepare(
            `
            INSERT INTO relief_camps (name, lat, lng, population, urgency_level, needed_item, needed_qty)
            VALUES (?, ?, ?, 550, 'CRITICAL', ?, ?)
          `
          )
          .run(
            parsed.campName,
            Number(parsed.lat) || 12.9077,
            Number(parsed.lng) || 77.482,
            itemCol,
            qty
          );
        targetCamp = { id: info.lastInsertRowid, name: parsed.campName };
      } else if (!targetCamp) {
        targetCamp =
          camps.find((c) => c.urgency_level !== 'CRITICAL') || camps[camps.length - 1];
      }

      if (targetCamp) {
        db.prepare(
          `
          UPDATE relief_camps
          SET urgency_level = 'CRITICAL',
              needed_item = ?,
              needed_qty = ?
          WHERE id = ?
        `
        ).run(itemCol, qty, targetCamp.id);

        // If a vehicle is already assigned to another completed/stale state, keep unassigned check clean
        logAgentDecision(
          'InventoryAgent',
          `Priority supply order logged for ${targetCamp.name}: ${qty.toLocaleString()} ${itemCol.replace(
            /_/g,
            ' '
          )} requested.`,
          'COMMAND_SUPPLY_ORDER'
        );
      }
    } else if (parsed.intent === 'FORCE_REROUTE') {
      db.prepare(
        `UPDATE vehicles SET status = 'REROUTING', is_rerouted = 1 WHERE UPPER(status) = 'EN_ROUTE'`
      ).run();
      logAgentDecision(
        'RouteAgent',
        'Command override: Forcing full corridor recalculation for all active EN_ROUTE units.',
        'FORCE_REROUTE'
      );
    }

    const summary = runSwarmCycle({ trigger: 'NL_COMMAND' });

    res.json({
      ok: true,
      parsed,
      parserSource: source,
      summary,
      ...getFullState(),
    });
  } catch (error) {
    console.error('Error processing natural-language command:', error);
    res.status(500).json({ error: 'Failed to process swarm command' });
  }
});

/**
 * POST /api/simulate/reset
 * Resets the SQLite database back to the clean initial Step 1 seed state
 * and logs "System reset by Command Operator".
 */
router.post('/simulate/reset', (req, res) => {
  try {
    autopilotEnabled = false;
    resetDatabase();
    res.json({
      ok: true,
      ...getFullState(),
    });
  } catch (error) {
    console.error('Error resetting simulation:', error);
    res.status(500).json({ error: 'Failed to reset simulation state' });
  }
});

module.exports = {
  router,
  isAutopilotEnabled,
};
