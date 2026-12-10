const fs = require('fs');
const path = require('path');

/**
 * Loads key=value pairs from /server/.env into process.env if not already set.
 */
function loadLocalEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  try {
    const content = fs.readFileSync(envPath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx === -1) continue;
      const key = line.slice(0, eqIdx).trim();
      let val = line.slice(eqIdx + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  } catch {
    // Ignore malformed .env and fall back to deterministic reasoning
  }
}

loadLocalEnv();

const BENGALURU_LOCATIONS = [
  { name: 'Mysore Road', lat: 12.942, lng: 77.523 },
  { name: 'Kengeri', lat: 12.9077, lng: 77.482 },
  { name: 'Bellandur', lat: 12.926, lng: 77.6762 },
  { name: 'Ramanagara', lat: 12.715, lng: 77.2814 },
  { name: 'Yelahanka', lat: 13.1007, lng: 77.5963 },
  { name: 'Hoskote', lat: 13.0707, lng: 77.7981 },
  { name: 'Kanakapura', lat: 12.5462, lng: 77.4199 },
  { name: 'Chikkaballapur', lat: 13.4355, lng: 77.7315 },
  { name: 'Whitefield', lat: 12.9698, lng: 77.7499 },
  { name: 'Electronic City', lat: 12.8399, lng: 77.677 },
  { name: 'Indiranagar', lat: 12.9784, lng: 77.6408 },
  { name: 'Peenya', lat: 13.0285, lng: 77.5197 },
  { name: 'Hebbal', lat: 13.0354, lng: 77.5988 },
  { name: 'Koramangala', lat: 12.9352, lng: 77.6245 },
];

function matchLocation(text) {
  const lower = text.toLowerCase();
  return BENGALURU_LOCATIONS.find((loc) => lower.includes(loc.name.toLowerCase())) || null;
}

function fallbackParseCommand(command, camps = []) {
  const lower = command.toLowerCase();
  const matchedLoc = matchLocation(command);

  const isHazard =
    /\b(flood|flooding|rain|landslide|squall|storm|cyclone|fire|hazard|blocked|blockade)\b/i.test(
      lower
    );
  const wantsRerouteAll = /\b(reroute|divert|recalculate|avoid)\b/i.test(lower);
  const isSupply =
    /\b(send|dispatch|deliver|supply|supplies|need|water|medical|kits|food|rations|generator|generators|sos|camp)\b/i.test(
      lower
    );

  if (isHazard) {
    let hazardType = 'FLASH_FLOOD';
    if (lower.includes('landslide') || lower.includes('squall')) hazardType = 'LANDSLIDE_SQUALL';
    else if (lower.includes('storm') || lower.includes('cyclone')) hazardType = 'CYCLONE_SQUALL';
    else if (lower.includes('fire')) hazardType = 'INDUSTRIAL_FIRE';

    const severity = /\b(extreme|critical|catastrophic)\b/i.test(lower)
      ? 'EXTREME'
      : /\b(moderate|minor)\b/i.test(lower)
      ? 'HIGH'
      : 'SEVERE';

    const loc = matchedLoc || { name: 'Mysore Road', lat: 12.942, lng: 77.523 };

    return {
      intent: 'SPAWN_HAZARD',
      hazardType,
      severity,
      locationName: loc.name,
      lat: loc.lat,
      lng: loc.lng,
      radiusMeters: 4800,
      rerouteAll: wantsRerouteAll,
    };
  }

  if (isSupply) {
    const qtyMatch = command.match(/\b(\d{1,6})\b/);
    const qty = qtyMatch ? Math.max(1, parseInt(qtyMatch[1], 10)) : 400;

    let itemCol = 'water_liters';
    if (/\b(med|medical|kit|kits|medicine)\b/i.test(lower)) itemCol = 'medical_kits';
    else if (/\b(food|ration|rations|meal|meals)\b/i.test(lower)) itemCol = 'food_rations';
    else if (/\b(gen|generator|generators|power)\b/i.test(lower)) itemCol = 'generators';

    // Try matching an existing camp first
    let targetCamp = camps.find(
      (c) =>
        lower.includes(c.name.toLowerCase()) ||
        (matchedLoc && c.name.toLowerCase().includes(matchedLoc.name.toLowerCase()))
    );

    return {
      intent: 'SUPPLY_REQUEST',
      itemCol,
      qty,
      campId: targetCamp ? targetCamp.id : null,
      campName: targetCamp
        ? targetCamp.name
        : matchedLoc
        ? `${matchedLoc.name} Relief Camp`
        : null,
      lat: matchedLoc ? matchedLoc.lat : 12.9077,
      lng: matchedLoc ? matchedLoc.lng : 77.482,
    };
  }

  if (wantsRerouteAll) {
    return {
      intent: 'FORCE_REROUTE',
    };
  }

  // Default fallback: treat as a force reroute / swarm evaluation
  return {
    intent: 'FORCE_REROUTE',
  };
}

/**
 * Parses a natural-language disaster command into structured swarm actions.
 * Uses Gemini API when GEMINI_API_KEY is configured, with a deterministic
 * keyword/entity fallback so it works 100% reliably offline.
 */
async function parseNaturalLanguageCommand(command, camps = []) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || typeof fetch !== 'function') {
    return { parsed: fallbackParseCommand(command, camps), source: 'deterministic' };
  }

  const campList = camps.map((c) => `${c.id}: ${c.name}`).join('; ');
  const prompt = `Parse this disaster logistics command into strict JSON only (no markdown):
Command: "${command}"
Known camps: ${campList}
Known Bengaluru coordinates: Mysore Road (12.942, 77.523), Kengeri (12.9077, 77.482), Bellandur (12.926, 77.6762), Ramanagara (12.715, 77.2814), Yelahanka (13.1007, 77.5963), Hoskote (13.0707, 77.7981), Kanakapura (12.5462, 77.4199), Indiranagar (12.9784, 77.6408).
Return JSON matching one of:
1) {"intent":"SPAWN_HAZARD","hazardType":"FLASH_FLOOD|LANDSLIDE_SQUALL","severity":"SEVERE|HIGH","locationName":"...","lat":12.942,"lng":77.523,"radiusMeters":4800,"rerouteAll":true}
2) {"intent":"SUPPLY_REQUEST","itemCol":"water_liters|medical_kits|food_rations|generators","qty":400,"campId":null,"campName":"...","lat":12.9077,"lng":77.482}
3) {"intent":"FORCE_REROUTE"}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 180,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!response.ok) {
      return { parsed: fallbackParseCommand(command, camps), source: 'deterministic' };
    }
    const data = await response.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!rawText) {
      return { parsed: fallbackParseCommand(command, camps), source: 'deterministic' };
    }
    const parsed = JSON.parse(rawText);
    if (!parsed || !parsed.intent) {
      return { parsed: fallbackParseCommand(command, camps), source: 'deterministic' };
    }
    return { parsed, source: 'gemini' };
  } catch {
    return { parsed: fallbackParseCommand(command, camps), source: 'deterministic' };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Generates a concise 1-sentence tactical executive summary using Gemini API
 * when GEMINI_API_KEY is configured. Returns null seamlessly if unconfigured or unavailable.
 */
async function generateTacticalSummary({
  actionType,
  callsign,
  campName,
  cargo,
  etaMinutes,
  distanceKm,
}) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || typeof fetch !== 'function') {
    return null;
  }

  const prompt =
    `You are CoordinatorAgent in an autonomous disaster logistics swarm in Bengaluru, India. ` +
    `Write ONE crisp, tactical executive sentence (max 24 words) summarizing this action: ` +
    `Action=${actionType}, Unit=${callsign}, Destination=${campName}, Cargo=${cargo}, Distance=${distanceKm} km, ETA=${etaMinutes} min.`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 60,
        },
      }),
    });

    if (!response.ok) return null;
    const data = await response.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    return text || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = {
  generateTacticalSummary,
  parseNaturalLanguageCommand,
  isGeminiConfigured: () => Boolean(process.env.GEMINI_API_KEY),
};
