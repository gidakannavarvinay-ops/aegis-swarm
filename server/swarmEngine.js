const { db } = require('./db');
const { generateTacticalSummary } = require('./aiReasoner');

const EARTH_RADIUS_M = 6371000;
const CONVOY_SPEED_KMH = 42;
const TICK_STEP_METERS = 550;
const ALLOWED_STOCK_COLUMNS = new Set([
  'medical_kits',
  'food_rations',
  'water_liters',
  'generators',
]);

function toRad(deg) {
  return (deg * Math.PI) / 180;
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Local equirectangular projection (meters) relative to reference latitude,
 * accurate at city/district scale for segment-circle intersection and detours.
 */
function toLocalXY(lat, lng, refLat, refLng) {
  const cosLat = Math.cos(toRad(refLat));
  const x = toRad(lng - refLng) * EARTH_RADIUS_M * cosLat;
  const y = toRad(lat - refLat) * EARTH_RADIUS_M;
  return { x, y };
}

function fromLocalXY(x, y, refLat, refLng) {
  const cosLat = Math.cos(toRad(refLat));
  const lat = refLat + (y / EARTH_RADIUS_M) * (180 / Math.PI);
  const lng = refLng + (x / (EARTH_RADIUS_M * cosLat)) * (180 / Math.PI);
  return [Number(lat.toFixed(5)), Number(lng.toFixed(5))];
}

function pointToSegmentDistanceMeters(pLat, pLng, aLat, aLng, bLat, bLng) {
  const refLat = (aLat + bLat) / 2;
  const refLng = (aLng + bLng) / 2;
  const P = toLocalXY(pLat, pLng, refLat, refLng);
  const A = toLocalXY(aLat, aLng, refLat, refLng);
  const B = toLocalXY(bLat, bLng, refLat, refLng);

  const dx = B.x - A.x;
  const dy = B.y - A.y;
  const lenSq = dx * dx + dy * dy;

  if (lenSq === 0) {
    return Math.hypot(P.x - A.x, P.y - A.y);
  }

  let t = ((P.x - A.x) * dx + (P.y - A.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const projX = A.x + t * dx;
  const projY = A.y + t * dy;

  return Math.hypot(P.x - projX, P.y - projY);
}

function parseWaypoints(raw) {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length >= 2) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

function calculatePathDistanceKm(waypoints) {
  let meters = 0;
  for (let i = 0; i < waypoints.length - 1; i++) {
    meters += haversineMeters(
      waypoints[i][0],
      waypoints[i][1],
      waypoints[i + 1][0],
      waypoints[i + 1][1]
    );
  }
  return Number((meters / 1000).toFixed(2));
}

function estimateEtaMinutes(distanceKm) {
  return Math.max(3, Math.round((distanceKm / CONVOY_SPEED_KMH) * 60));
}

function findIntersectingHazards(waypoints, hazards, bufferFactor = 1.0) {
  const hits = [];
  for (const hazard of hazards) {
    let minDist = Infinity;
    for (let i = 0; i < waypoints.length - 1; i++) {
      const dist = pointToSegmentDistanceMeters(
        hazard.lat,
        hazard.lng,
        waypoints[i][0],
        waypoints[i][1],
        waypoints[i + 1][0],
        waypoints[i + 1][1]
      );
      if (dist < minDist) minDist = dist;
    }
    if (minDist <= hazard.radius_meters * bufferFactor) {
      hits.push(hazard);
    }
  }
  return hits;
}

/**
 * Computes a hazard-avoiding route from start [lat, lng] to end [lat, lng].
 * Generates geometric tangent/arc waypoints outside any intersecting hazard circle.
 */
function computeSafeSegment(start, end, hazards, depth = 0) {
  const intersecting = findIntersectingHazards([start, end], hazards, 1.05);
  if (intersecting.length === 0 || depth >= 2) {
    return { waypoints: [start, end], bypassedHazards: [] };
  }

  // Pick the hazard closest to the midpoint
  const midLat = (start[0] + end[0]) / 2;
  const midLng = (start[1] + end[1]) / 2;
  intersecting.sort(
    (a, b) =>
      haversineMeters(midLat, midLng, a.lat, a.lng) -
      haversineMeters(midLat, midLng, b.lat, b.lng)
  );
  const hazard = intersecting[0];

  const refLat = hazard.lat;
  const refLng = hazard.lng;
  const A = toLocalXY(start[0], start[1], refLat, refLng);
  const B = toLocalXY(end[0], end[1], refLat, refLng);

  const dx = B.x - A.x;
  const dy = B.y - A.y;
  const len = Math.hypot(dx, dy) || 1;
  // Unit perpendicular vector
  const px = -dy / len;
  const py = dx / len;

  const safeOffset = hazard.radius_meters * 1.32;
  const cand1 = fromLocalXY(px * safeOffset, py * safeOffset, refLat, refLng);
  const cand2 = fromLocalXY(-px * safeOffset, -py * safeOffset, refLat, refLng);

  const hits1 = findIntersectingHazards([start, cand1, end], hazards, 1.0).length;
  const hits2 = findIntersectingHazards([start, cand2, end], hazards, 1.0).length;

  let chosen = cand1;
  if (hits2 < hits1) {
    chosen = cand2;
  } else if (hits1 === hits2) {
    const dist1 = calculatePathDistanceKm([start, cand1, end]);
    const dist2 = calculatePathDistanceKm([start, cand2, end]);
    chosen = dist2 < dist1 ? cand2 : cand1;
  }

  const leg1 = computeSafeSegment(start, chosen, hazards, depth + 1);
  const leg2 = computeSafeSegment(chosen, end, hazards, depth + 1);

  const combined = [...leg1.waypoints.slice(0, -1), ...leg2.waypoints];
  const bypassed = [hazard, ...leg1.bypassedHazards, ...leg2.bypassedHazards];
  return { waypoints: combined, bypassedHazards: bypassed };
}

function logAgentDecision(agentName, message, decisionType) {
  db.prepare(`
    INSERT INTO agent_logs (timestamp, agent_name, message, decision_type)
    VALUES (?, ?, ?, ?)
  `).run(new Date().toISOString(), agentName, message, decisionType);
}

/**
 * 1. WeatherAgent: Scans active hazards against active vehicle corridors.
 */
function runWeatherAgent(hazards) {
  const activeVehicles = db
    .prepare(
      `
      SELECT v.*, rc.lat AS camp_lat, rc.lng AS camp_lng, rc.name AS camp_name
      FROM vehicles v
      LEFT JOIN relief_camps rc ON v.assigned_camp_id = rc.id
      WHERE UPPER(v.status) IN ('EN_ROUTE', 'DELIVERING')
    `
    )
    .all();

  const threatenedVehicles = [];

  for (const vehicle of activeVehicles) {
    let waypoints = parseWaypoints(vehicle.route_waypoints);
    if (!waypoints && vehicle.camp_lat != null && vehicle.camp_lng != null) {
      waypoints = [
        [vehicle.lat, vehicle.lng],
        [vehicle.camp_lat, vehicle.camp_lng],
      ];
    }
    if (!waypoints) continue;

    const hits = findIntersectingHazards(waypoints, hazards, 1.0);
    if (hits.length > 0) {
      const primaryHazard = hits[0];
      db.prepare(`UPDATE vehicles SET status = 'REROUTING', is_rerouted = 1 WHERE id = ?`).run(
        vehicle.id
      );

      logAgentDecision(
        'WeatherAgent',
        `Detected ${primaryHazard.severity} ${primaryHazard.type} at [${primaryHazard.lat.toFixed(
          3
        )}, ${primaryHazard.lng.toFixed(3)}] (radius ${(
          primaryHazard.radius_meters / 1000
        ).toFixed(1)} km) intersecting ${vehicle.callsign} route. Flagged ${
          vehicle.callsign
        } as REROUTING.`,
        'HAZARD_INTERSECTION'
      );

      threatenedVehicles.push({
        vehicle: { ...vehicle, status: 'REROUTING', is_rerouted: 1 },
        hazard: primaryHazard,
      });
    }
  }

  return threatenedVehicles;
}

/**
 * 2. InventoryAgent: Matches unassigned CRITICAL/HIGH relief camps with nearest stocked warehouse.
 */
function runInventoryAgent() {
  const unassignedCamps = db
    .prepare(
      `
      SELECT * FROM relief_camps
      WHERE UPPER(urgency_level) IN ('CRITICAL', 'HIGH')
        AND id NOT IN (
          SELECT assigned_camp_id FROM vehicles WHERE assigned_camp_id IS NOT NULL
        )
      ORDER BY CASE UPPER(urgency_level)
        WHEN 'CRITICAL' THEN 1
        WHEN 'HIGH' THEN 2
        ELSE 3
      END, population DESC
    `
    )
    .all();

  const idleVehicles = db
    .prepare(`SELECT * FROM vehicles WHERE UPPER(status) = 'IDLE' ORDER BY id ASC`)
    .all();

  if (unassignedCamps.length === 0 || idleVehicles.length === 0) {
    return [];
  }

  const warehouses = db.prepare(`SELECT * FROM warehouses`).all();
  const allocations = [];
  let remainingIdleSlots = idleVehicles.length;

  for (const camp of unassignedCamps) {
    if (remainingIdleSlots <= 0) break;

    const itemCol = ALLOWED_STOCK_COLUMNS.has(camp.needed_item)
      ? camp.needed_item
      : 'medical_kits';

    // Sort warehouses by distance to camp
    const rankedWarehouses = warehouses
      .filter((w) => (w[itemCol] || 0) > 0)
      .map((w) => ({
        warehouse: w,
        distanceKm: haversineMeters(w.lat, w.lng, camp.lat, camp.lng) / 1000,
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm);

    if (rankedWarehouses.length === 0) {
      logAgentDecision(
        'InventoryAgent',
        `Unable to allocate ${itemCol.replace(/_/g, ' ')} for ${camp.name}: all warehouses depleted.`,
        'STOCK_SHORTAGE'
      );
      continue;
    }

    // Prefer nearest warehouse with full requested quantity, otherwise nearest with highest stock
    const sufficient = rankedWarehouses.find((r) => r.warehouse[itemCol] >= camp.needed_qty);
    const chosen = sufficient || rankedWarehouses[0];
    const wh = chosen.warehouse;
    const allocatedQty = Math.min(wh[itemCol], camp.needed_qty);

    // Reserve stock in DB and in-memory snapshot
    db.prepare(`UPDATE warehouses SET ${itemCol} = ${itemCol} - ? WHERE id = ?`).run(
      allocatedQty,
      wh.id
    );
    wh[itemCol] -= allocatedQty;

    logAgentDecision(
      'InventoryAgent',
      `Reserved ${allocatedQty.toLocaleString()} ${itemCol.replace(/_/g, ' ')} from ${
        wh.name
      } (${chosen.distanceKm.toFixed(1)} km away) for ${camp.urgency_level} ${camp.name}.`,
      'STOCK_ALLOCATION'
    );

    allocations.push({
      camp,
      warehouse: wh,
      itemCol,
      allocatedQty,
    });
    remainingIdleSlots -= 1;
  }

  return allocations;
}

/**
 * 3. RouteAgent: Computes hazard-avoiding waypoint paths, distance (km), and ETA (min).
 */
function runRouteAgent(hazards, allocations) {
  const reroutingVehicles = db
    .prepare(
      `
      SELECT v.*, rc.lat AS camp_lat, rc.lng AS camp_lng, rc.name AS camp_name
      FROM vehicles v
      JOIN relief_camps rc ON v.assigned_camp_id = rc.id
      WHERE UPPER(v.status) = 'REROUTING'
    `
    )
    .all();

  const routedPlans = {
    reroutes: [],
    dispatches: [],
  };

  for (const vehicle of reroutingVehicles) {
    const start = [vehicle.lat, vehicle.lng];
    const end = [vehicle.camp_lat, vehicle.camp_lng];
    const { waypoints, bypassedHazards } = computeSafeSegment(start, end, hazards);
    const distanceKm = calculatePathDistanceKm(waypoints);
    const etaMinutes = estimateEtaMinutes(distanceKm);

    const hazardLabel =
      bypassedHazards.length > 0
        ? bypassedHazards.map((h) => h.type).join(', ')
        : 'active hazard perimeter';

    logAgentDecision(
      'RouteAgent',
      `Calculated ${waypoints.length}-point detour corridor for ${vehicle.callsign} to ${vehicle.camp_name} (${distanceKm} km, ETA ${etaMinutes} min), bypassing ${hazardLabel}.`,
      'HAZARD_DETOUR'
    );

    routedPlans.reroutes.push({
      vehicle,
      waypoints,
      distanceKm,
      etaMinutes,
    });
  }

  for (const alloc of allocations) {
    const { camp, warehouse } = alloc;
    const { waypoints, bypassedHazards } = computeSafeSegment(
      [warehouse.lat, warehouse.lng],
      [camp.lat, camp.lng],
      hazards
    );
    const distanceKm = calculatePathDistanceKm(waypoints);
    const etaMinutes = estimateEtaMinutes(distanceKm);

    logAgentDecision(
      'RouteAgent',
      `Selected safe ${waypoints.length}-waypoint corridor from ${warehouse.name} to ${
        camp.name
      } (${distanceKm} km, ETA ${etaMinutes} min${
        bypassedHazards.length > 0
          ? `; avoiding ${bypassedHazards.map((h) => h.type).join(', ')}`
          : ''
      }).`,
      'ROUTE_OPTIMIZATION'
    );

    routedPlans.dispatches.push({
      ...alloc,
      waypoints,
      distanceKm,
      etaMinutes,
    });
  }

  return routedPlans;
}

/**
 * 4. CoordinatorAgent: Commits reroutes and assigns nearest IDLE vehicles to new dispatches.
 */
function runCoordinatorAgent(routedPlans) {
  let reroutedCount = 0;
  let dispatchedCount = 0;
  const aiCandidates = [];

  for (const plan of routedPlans.reroutes) {
    const { vehicle, waypoints, distanceKm, etaMinutes } = plan;
    const initialDist = vehicle.initial_distance_km && vehicle.initial_distance_km > distanceKm
      ? vehicle.initial_distance_km
      : distanceKm;

    db.prepare(
      `
      UPDATE vehicles
      SET status = 'EN_ROUTE',
          is_rerouted = 1,
          route_waypoints = ?,
          distance_km = ?,
          eta_minutes = ?,
          initial_distance_km = ?
      WHERE id = ?
    `
    ).run(JSON.stringify(waypoints), distanceKm, etaMinutes, initialDist, vehicle.id);

    logAgentDecision(
      'CoordinatorAgent',
      `Issued reroute dispatch to ${vehicle.callsign} -> ${vehicle.camp_name} | Cargo: ${vehicle.cargo_qty} ${vehicle.cargo_type.replace(
        /_/g,
        ' '
      )} | New ETA: ${etaMinutes} min (${distanceKm} km).`,
      'DISPATCH_REROUTE'
    );
    aiCandidates.push({
      actionType: 'HAZARD_REROUTE',
      callsign: vehicle.callsign,
      campName: vehicle.camp_name,
      cargo: `${vehicle.cargo_qty} ${vehicle.cargo_type.replace(/_/g, ' ')}`,
      etaMinutes,
      distanceKm,
    });
    reroutedCount += 1;
  }

  for (const plan of routedPlans.dispatches) {
    const idleVehicles = db
      .prepare(`SELECT * FROM vehicles WHERE UPPER(status) = 'IDLE'`)
      .all();
    if (idleVehicles.length === 0) break;

    // Nearest IDLE vehicle to the source warehouse
    idleVehicles.sort(
      (a, b) =>
        haversineMeters(a.lat, a.lng, plan.warehouse.lat, plan.warehouse.lng) -
        haversineMeters(b.lat, b.lng, plan.warehouse.lat, plan.warehouse.lng)
    );
    const unit = idleVehicles[0];

    // Anchor polyline from unit's current position -> warehouse -> safe waypoints -> camp
    const fullWaypoints = [
      [unit.lat, unit.lng],
      ...plan.waypoints,
    ];
    const totalDistanceKm = calculatePathDistanceKm(fullWaypoints);
    const totalEtaMinutes = estimateEtaMinutes(totalDistanceKm);

    db.prepare(
      `
      UPDATE vehicles
      SET status = 'EN_ROUTE',
          cargo_type = ?,
          cargo_qty = ?,
          assigned_camp_id = ?,
          route_waypoints = ?,
          is_rerouted = 0,
          distance_km = ?,
          eta_minutes = ?,
          initial_distance_km = ?
      WHERE id = ?
    `
    ).run(
      plan.itemCol,
      plan.allocatedQty,
      plan.camp.id,
      JSON.stringify(fullWaypoints),
      totalDistanceKm,
      totalEtaMinutes,
      totalDistanceKm,
      unit.id
    );

    logAgentDecision(
      'CoordinatorAgent',
      `Dispatched ${unit.callsign} from ${plan.warehouse.name} to ${
        plan.camp.name
      } | Manifest: ${plan.allocatedQty.toLocaleString()} ${plan.itemCol.replace(
        /_/g,
        ' '
      )} | ETA: ${totalEtaMinutes} min (${totalDistanceKm} km).`,
      'DISPATCH_ORDER'
    );
    aiCandidates.push({
      actionType: 'DISPATCH_ORDER',
      callsign: unit.callsign,
      campName: plan.camp.name,
      cargo: `${plan.allocatedQty} ${plan.itemCol.replace(/_/g, ' ')}`,
      etaMinutes: totalEtaMinutes,
      distanceKm: totalDistanceKm,
    });
    dispatchedCount += 1;
  }

  // Clear any LOADING units for active departure
  const loadingUnits = db
    .prepare(
      `
      SELECT v.*, rc.name AS camp_name
      FROM vehicles v
      LEFT JOIN relief_camps rc ON v.assigned_camp_id = rc.id
      WHERE UPPER(v.status) = 'LOADING' AND v.assigned_camp_id IS NOT NULL
    `
    )
    .all();

  for (const unit of loadingUnits) {
    db.prepare(`UPDATE vehicles SET status = 'EN_ROUTE' WHERE id = ?`).run(unit.id);
    logAgentDecision(
      'CoordinatorAgent',
      `Cleared ${unit.callsign} for departure -> ${unit.camp_name || `Camp #${unit.assigned_camp_id}`} (${unit.cargo_qty} ${unit.cargo_type.replace(/_/g, ' ')}).`,
      'DEPARTURE_CLEARED'
    );
    dispatchedCount += 1;
  }

  return { reroutedCount, dispatchedCount, aiCandidates };
}

/**
 * Executes one full sequential 4-agent evaluation cycle inside a SQLite transaction.
 */
function runSwarmCycle({ trigger = 'AUTO' } = {}) {
  const execute = db.transaction(() => {
    const hazards = db.prepare(`SELECT * FROM hazards WHERE active = 1`).all();

    const threatened = runWeatherAgent(hazards);
    const allocations = runInventoryAgent();
    const routedPlans = runRouteAgent(hazards, allocations);
    const { reroutedCount, dispatchedCount, aiCandidates } = runCoordinatorAgent(routedPlans);

    if (
      trigger === 'MANUAL_SWARM_CYCLE' &&
      threatened.length === 0 &&
      allocations.length === 0 &&
      reroutedCount === 0 &&
      dispatchedCount === 0
    ) {
      logAgentDecision(
        'CoordinatorAgent',
        `Swarm evaluation cycle complete: ${hazards.length} active hazard(s) monitored, all active convoys on safe corridors.`,
        'SWARM_CONSENSUS'
      );
    }

    return {
      hazardsScanned: hazards.length,
      vehiclesFlagged: threatened.length,
      allocationsMade: allocations.length,
      vehiclesRerouted: reroutedCount,
      vehiclesDispatched: dispatchedCount,
      aiCandidates,
    };
  });

  const result = execute();

  // Optional non-blocking LLM executive summary if GEMINI_API_KEY is configured
  if (result.aiCandidates && result.aiCandidates.length > 0) {
    const topDecision = result.aiCandidates[0];
    generateTacticalSummary(topDecision)
      .then((summary) => {
        if (summary) {
          logAgentDecision('CoordinatorAgent', `[AI BRIEF] ${summary}`, 'AI_EXECUTIVE_BRIEF');
        }
      })
      .catch(() => {});
  }

  const { aiCandidates, ...publicSummary } = result;
  return publicSummary;
}

/**
 * Advances all EN_ROUTE vehicles one step along their assigned route_waypoints.
 * When a vehicle reaches the final waypoint, completes delivery, stabilizes the camp,
 * and returns the vehicle to IDLE.
 */
function advanceFleetTick() {
  const tickTx = db.transaction(() => {
    const enRoute = db
      .prepare(
        `
        SELECT v.*, rc.name AS camp_name
        FROM vehicles v
        LEFT JOIN relief_camps rc ON v.assigned_camp_id = rc.id
        WHERE UPPER(v.status) = 'EN_ROUTE'
      `
      )
      .all();

    if (enRoute.length === 0) {
      return { moved: 0, completed: 0 };
    }

    let moved = 0;
    let completed = 0;

    for (const vehicle of enRoute) {
      let waypoints = parseWaypoints(vehicle.route_waypoints);
      if (!waypoints) continue;

      let current = [vehicle.lat, vehicle.lng];
      let remainingStep = TICK_STEP_METERS;

      // Advance along polyline segments
      while (waypoints.length >= 2 && remainingStep > 0) {
        const next = waypoints[1];
        const segMeters = haversineMeters(current[0], current[1], next[0], next[1]);

        if (segMeters <= remainingStep) {
          remainingStep -= segMeters;
          current = [next[0], next[1]];
          waypoints = waypoints.slice(1);
        } else {
          const ratio = remainingStep / segMeters;
          const newLat = Number((current[0] + (next[0] - current[0]) * ratio).toFixed(5));
          const newLng = Number((current[1] + (next[1] - current[1]) * ratio).toFixed(5));
          current = [newLat, newLng];
          waypoints[0] = current;
          remainingStep = 0;
        }
      }

      if (waypoints.length <= 1) {
        // Reached target relief camp -> complete delivery
        if (vehicle.assigned_camp_id) {
          db.prepare(
            `
            UPDATE relief_camps
            SET needed_qty = 0,
                urgency_level = 'STABILIZED'
            WHERE id = ?
          `
          ).run(vehicle.assigned_camp_id);
        }

        const itemLabel = (vehicle.cargo_type || 'supplies')
          .replace(/_/g, ' ')
          .replace(/\b\w/g, (ch) => ch.toUpperCase());
        const campLabel = vehicle.camp_name || `Camp #${vehicle.assigned_camp_id}`;

        db.prepare(
          `
          UPDATE vehicles
          SET lat = ?,
              lng = ?,
              status = 'IDLE',
              cargo_type = 'NONE',
              cargo_qty = 0,
              assigned_camp_id = NULL,
              route_waypoints = NULL,
              is_rerouted = 0,
              distance_km = NULL,
              eta_minutes = NULL,
              initial_distance_km = NULL
          WHERE id = ?
        `
        ).run(current[0], current[1], vehicle.id);

        logAgentDecision(
          'CoordinatorAgent',
          `DELIVERY COMPLETE: ${vehicle.callsign} delivered ${vehicle.cargo_qty.toLocaleString()} ${itemLabel} to ${campLabel}. Camp status: STABILIZED.`,
          'DELIVERY_COMPLETE'
        );

        completed += 1;
      } else {
        const distKm = calculatePathDistanceKm(waypoints);
        const etaMin = estimateEtaMinutes(distKm);

        db.prepare(
          `
          UPDATE vehicles
          SET lat = ?,
              lng = ?,
              route_waypoints = ?,
              distance_km = ?,
              eta_minutes = ?
          WHERE id = ?
        `
        ).run(current[0], current[1], JSON.stringify(waypoints), distKm, etaMin, vehicle.id);

        moved += 1;
      }
    }

    return { moved, completed };
  });

  return tickTx();
}

module.exports = {
  runSwarmCycle,
  advanceFleetTick,
  logAgentDecision,
};

