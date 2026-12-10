const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
require('./db');
const { router: apiRoutes, isAutopilotEnabled } = require('./routes');
const { advanceFleetTick, runSwarmCycle } = require('./swarmEngine');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'aegis-swarm-server', autopilot: isAutopilotEnabled() });
});

app.use('/api', apiRoutes);

// Real-time vehicle movement ticker every 1.5 seconds
setInterval(() => {
  try {
    advanceFleetTick();
  } catch (err) {
    console.error('Fleet tick error:', err);
  }
}, 1500);

// Autopilot swarm evaluation cycle every 5 seconds when active
setInterval(() => {
  if (!isAutopilotEnabled()) return;
  try {
    runSwarmCycle({ trigger: 'AUTOPILOT' });
  } catch (err) {
    console.error('Autopilot cycle error:', err);
  }
}, 5000);

app.listen(PORT, () => {
  console.log(`AEGIS SWARM backend running on http://localhost:${PORT}`);
});
