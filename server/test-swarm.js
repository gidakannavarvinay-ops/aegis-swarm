const assert = require('assert');

const BASE = 'http://localhost:5000/api';

async function post(path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json();
  assert.strictEqual(res.ok, true, `POST ${path} failed: ${JSON.stringify(data)}`);
  return data;
}

async function get(path) {
  const res = await fetch(`${BASE}${path}`);
  const data = await res.json();
  assert.strictEqual(res.ok, true, `GET ${path} failed: ${JSON.stringify(data)}`);
  return data;
}

async function runTests() {
  console.log('1. Resetting simulation to clean Step 1 seed...');
  const reset1 = await post('/simulate/reset');
  assert.strictEqual(reset1.warehouses.length, 4);
  assert.strictEqual(reset1.relief_camps.length, 6);
  assert.strictEqual(reset1.vehicles.length, 5);
  assert.strictEqual(reset1.hazards.length, 2);
  assert.strictEqual(reset1.autopilot, false);

  console.log('2. Verifying GET /api/state...');
  const state = await get('/state');
  assert.ok(Array.isArray(state.agent_logs) && state.agent_logs.length >= 6);

  console.log('3. Running manual 4-agent Swarm Cycle...');
  const swarm = await post('/swarm/run');
  assert.strictEqual(swarm.ok, true);
  const aegis04 = swarm.vehicles.find((v) => v.callsign === 'AEGIS-04');
  assert.strictEqual(aegis04.status, 'EN_ROUTE');

  console.log('4. Triggering Flash Flood & verifying autonomous reroute...');
  const flood = await post('/simulate/flash-flood');
  assert.strictEqual(flood.hazards.length, 3);
  assert.ok(flood.summary.vehiclesRerouted >= 1);

  console.log('5. Triggering Critical SOS & verifying IDLE dispatch...');
  const sos = await post('/simulate/critical-sos');
  assert.ok(sos.summary.vehiclesDispatched >= 1);
  assert.ok(sos.relief_camps.filter((c) => c.urgency_level === 'CRITICAL').length >= 3);

  console.log('6. Testing Natural-Language Command Console (Hazard + Supply)...');
  await post('/simulate/reset');
  const cmdHazard = await post('/swarm/command', {
    command: 'Flood reported near Mysore Road, reroute all trucks',
  });
  assert.strictEqual(cmdHazard.parsed.intent, 'SPAWN_HAZARD');
  assert.strictEqual(cmdHazard.hazards.length, 3);

  const cmdSupply = await post('/swarm/command', {
    command: 'Send 400 water liters to Kengeri Camp',
  });
  assert.strictEqual(cmdSupply.parsed.intent, 'SUPPLY_REQUEST');
  assert.strictEqual(cmdSupply.relief_camps.length, 7);
  assert.ok(cmdSupply.summary.vehiclesDispatched >= 1);

  console.log('7. Testing Autopilot toggle & final Reset Demo...');
  const apOn = await post('/simulate/toggle-autopilot');
  assert.strictEqual(apOn.autopilot, true);
  const finalReset = await post('/simulate/reset');
  assert.strictEqual(finalReset.autopilot, false);
  assert.strictEqual(finalReset.hazards.length, 2);
  assert.strictEqual(finalReset.relief_camps.length, 6);
  assert.strictEqual(finalReset.warehouses[0].water_liters, 12000);

  console.log('ALL INTEGRATION TESTS PASSED!');
}

runTests().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});

