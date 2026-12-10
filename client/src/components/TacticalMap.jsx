import React, { useEffect } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Circle, Polyline, useMap } from 'react-leaflet';
import L from 'leaflet';
import markerIcon2x from 'leaflet/dist/images/marker-icon-2x.png';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import { Crosshair, Layers } from 'lucide-react';

// Fix default Leaflet marker icon paths in Vite / React-Leaflet
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2x,
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
});

const BENGALURU_CENTER = [12.9716, 77.5946];

function createWarehouseIcon() {
  return L.divIcon({
    className: 'aegis-custom-icon',
    html: `
      <div class="relative flex items-center justify-center w-8 h-8 rounded-md bg-slate-900/95 border-2 border-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.45)]">
        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#22d3ee" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M22 8.35V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.35A2 2 0 0 1 3.26 6.5l8-3.2a2 2 0 0 1 1.48 0l8 3.2A2 2 0 0 1 22 8.35Z"/>
          <path d="M6 18h12"/>
          <path d="M6 14h12"/>
          <rect width="12" height="12" x="6" y="10"/>
        </svg>
      </div>
    `,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    popupAnchor: [0, -16],
  });
}

function createCampIcon(urgency) {
  const styles = {
    CRITICAL: {
      border: 'border-rose-500',
      bg: 'bg-rose-950/95',
      stroke: '#fb7185',
      glow: 'shadow-[0_0_16px_rgba(244,63,94,0.75)]',
      pulse: '<span class="absolute inline-flex h-full w-full rounded-full bg-rose-500 opacity-40 animate-ping"></span>',
    },
    HIGH: {
      border: 'border-amber-400',
      bg: 'bg-amber-950/95',
      stroke: '#fbbf24',
      glow: 'shadow-[0_0_12px_rgba(251,191,36,0.55)]',
      pulse: '',
    },
    MODERATE: {
      border: 'border-yellow-300',
      bg: 'bg-slate-900/95',
      stroke: '#fde047',
      glow: 'shadow-[0_0_10px_rgba(253,224,71,0.35)]',
      pulse: '',
    },
    LOW: {
      border: 'border-emerald-400',
      bg: 'bg-slate-900/95',
      stroke: '#34d399',
      glow: 'shadow-[0_0_10px_rgba(52,211,153,0.35)]',
      pulse: '',
    },
    STABILIZED: {
      border: 'border-emerald-400',
      bg: 'bg-emerald-950/95',
      stroke: '#34d399',
      glow: 'shadow-[0_0_14px_rgba(16,185,129,0.55)]',
      pulse: '',
    },
  };

  const s = styles[urgency] || styles.MODERATE;

  return L.divIcon({
    className: 'aegis-custom-icon',
    html: `
      <div class="relative flex items-center justify-center w-8 h-8">
        ${s.pulse}
        <div class="relative flex items-center justify-center w-8 h-8 rounded-full ${s.bg} border-2 ${s.border} ${s.glow}">
          <svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="${s.stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M3 20h18L12 4Z"/>
            <path d="M12 4v16"/>
          </svg>
        </div>
      </div>
    `,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
    popupAnchor: [0, -16],
  });
}

function createVehicleIcon(status, callsign) {
  const statusColors = {
    EN_ROUTE: {
      border: 'border-emerald-400',
      text: 'text-emerald-300',
      stroke: '#34d399',
      dot: 'bg-emerald-400',
    },
    LOADING: {
      border: 'border-amber-400',
      text: 'text-amber-300',
      stroke: '#fbbf24',
      dot: 'bg-amber-400',
    },
    DELIVERING: {
      border: 'border-cyan-400',
      text: 'text-cyan-300',
      stroke: '#22d3ee',
      dot: 'bg-cyan-400',
    },
    REROUTING: {
      border: 'border-orange-400',
      text: 'text-orange-300',
      stroke: '#fb923c',
      dot: 'bg-orange-400',
    },
    IDLE: {
      border: 'border-slate-500',
      text: 'text-slate-300',
      stroke: '#94a3b8',
      dot: 'bg-slate-400',
    },
  };

  const c = statusColors[status] || statusColors.IDLE;

  return L.divIcon({
    className: 'aegis-custom-icon',
    html: `
      <div class="flex flex-col items-center -translate-y-1">
        <div class="flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900/95 border ${c.border} shadow-lg">
          <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="${c.stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/>
            <path d="M15 18H9"/>
            <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/>
            <circle cx="17" cy="18" r="2"/>
            <circle cx="7" cy="18" r="2"/>
          </svg>
          <span class="font-mono text-[9px] font-bold tracking-tight ${c.text} whitespace-nowrap">${callsign}</span>
        </div>
      </div>
    `,
    iconSize: [74, 24],
    iconAnchor: [37, 12],
    popupAnchor: [0, -14],
  });
}

function createHazardCenterIcon(severity) {
  const isSevere = severity === 'SEVERE' || severity === 'EXTREME';
  const stroke = isSevere ? '#f43f5e' : '#fb923c';
  const border = isSevere ? 'border-rose-500/80' : 'border-orange-400/80';

  return L.divIcon({
    className: 'aegis-custom-icon',
    html: `
      <div class="flex items-center justify-center w-7 h-7 rounded-full bg-slate-950/90 border ${border} shadow-md">
        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
          <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/>
          <path d="M12 9v4"/>
          <path d="M12 17h.01"/>
        </svg>
      </div>
    `,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  });
}

function MapResizeHandler() {
  const map = useMap();

  useEffect(() => {
    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 100);

    const container = map.getContainer();
    let observer;
    if (typeof ResizeObserver !== 'undefined' && container) {
      observer = new ResizeObserver(() => {
        map.invalidateSize();
      });
      observer.observe(container);
    }

    return () => {
      clearTimeout(timer);
      if (observer) observer.disconnect();
    };
  }, [map]);

  return null;
}

function RecenterControl() {
  const map = useMap();

  const handleRecenter = () => {
    map.flyTo(BENGALURU_CENTER, 10, { duration: 0.75 });
  };

  return (
    <button
      type="button"
      onClick={handleRecenter}
      title="Recenter on Bengaluru Sector"
      className="absolute top-3 right-3 z-[400] flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-xs font-mono text-slate-200 shadow-lg backdrop-blur-sm transition-colors"
    >
      <Crosshair className="w-3.5 h-3.5 text-cyan-400" />
      <span>SECTOR LOCK</span>
    </button>
  );
}

const URGENCY_BADGE = {
  CRITICAL: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  HIGH: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  MODERATE: 'bg-yellow-500/20 text-yellow-200 border-yellow-500/40',
  LOW: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  STABILIZED: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
};

const VEHICLE_BADGE = {
  EN_ROUTE: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  LOADING: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  DELIVERING: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
  REROUTING: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
  IDLE: 'bg-slate-700/50 text-slate-300 border-slate-600',
};

function formatItemName(item) {
  if (!item || item === 'NONE') return 'None';
  return item.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export default function TacticalMap({
  warehouses = [],
  reliefCamps = [],
  vehicles = [],
  hazards = [],
}) {
  return (
    <div className="relative w-full h-full min-h-[420px] rounded-xl overflow-hidden border border-slate-800 bg-slate-900/50 shadow-2xl">
      {/* Top-left tactical HUD badge */}
      <div className="absolute top-3 left-14 z-[400] flex items-center gap-2 px-3 py-1.5 rounded-md bg-slate-900/90 border border-slate-700/80 backdrop-blur-sm shadow-lg pointer-events-none">
        <Layers className="w-3.5 h-3.5 text-cyan-400" />
        <span className="font-mono text-[11px] font-semibold tracking-wider text-slate-200 uppercase">
          KARNATAKA THEATER // BENGALURU CORRIDOR
        </span>
      </div>

      <MapContainer
        center={BENGALURU_CENTER}
        zoom={10}
        className="w-full h-full"
        style={{ height: '100%', width: '100%', minHeight: '420px' }}
        zoomControl={true}
      >
        <TileLayer
          url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
        />

        <MapResizeHandler />
        <RecenterControl />

        {/* Hazard Zones */}
        {hazards.map((hazard) => {
          const isSevere = hazard.severity === 'SEVERE' || hazard.severity === 'EXTREME';
          const color = isSevere ? '#f43f5e' : '#fb923c';
          return (
            <React.Fragment key={`hazard-${hazard.id}`}>
              <Circle
                center={[hazard.lat, hazard.lng]}
                radius={hazard.radius_meters}
                pathOptions={{
                  color,
                  fillColor: color,
                  fillOpacity: 0.18,
                  weight: 2,
                  dashArray: '6 6',
                }}
              >
                <Popup>
                  <div className="min-w-[200px] space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2 border-b border-slate-700 pb-1">
                      <span className="font-mono font-bold text-rose-400">
                        {hazard.type.replace(/_/g, ' ')}
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/40">
                        {hazard.severity}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1 text-slate-300 pt-0.5">
                      <span className="text-slate-400">Radius:</span>
                      <span className="font-mono text-right">
                        {(hazard.radius_meters / 1000).toFixed(1)} km
                      </span>
                      <span className="text-slate-400">Status:</span>
                      <span className="font-mono text-right text-rose-300">
                        {hazard.active ? 'ACTIVE' : 'CLEARED'}
                      </span>
                      <span className="text-slate-400">Coords:</span>
                      <span className="font-mono text-right">
                        {hazard.lat.toFixed(3)}, {hazard.lng.toFixed(3)}
                      </span>
                    </div>
                  </div>
                </Popup>
              </Circle>
              <Marker
                position={[hazard.lat, hazard.lng]}
                icon={createHazardCenterIcon(hazard.severity)}
              >
                <Popup>
                  <div className="min-w-[190px] space-y-1 text-xs">
                    <p className="font-mono font-bold text-rose-400">
                      HAZARD EPICENTER #{hazard.id}
                    </p>
                    <p className="text-slate-300">
                      Type: <span className="font-mono">{hazard.type}</span>
                    </p>
                    <p className="text-slate-300">
                      Severity: <span className="font-mono text-amber-300">{hazard.severity}</span>
                    </p>
                    <p className="text-slate-400 font-mono">
                      Exclusion Zone: {(hazard.radius_meters / 1000).toFixed(1)} km
                    </p>
                  </div>
                </Popup>
              </Marker>
            </React.Fragment>
          );
        })}

        {/* Warehouses */}
        {warehouses.map((wh) => (
          <Marker
            key={`wh-${wh.id}`}
            position={[wh.lat, wh.lng]}
            icon={createWarehouseIcon()}
          >
            <Popup>
              <div className="min-w-[220px] space-y-2 text-xs">
                <div className="border-b border-slate-700 pb-1.5">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-cyan-400">
                    SUPPLY WAREHOUSE
                  </div>
                  <div className="font-semibold text-slate-100 text-sm">{wh.name}</div>
                </div>
                <div className="grid grid-cols-2 gap-y-1 gap-x-3 text-slate-300">
                  <span className="text-slate-400">Medical Kits:</span>
                  <span className="font-mono text-right text-cyan-300 font-semibold">
                    {wh.medical_kits.toLocaleString()}
                  </span>
                  <span className="text-slate-400">Food Rations:</span>
                  <span className="font-mono text-right text-emerald-300 font-semibold">
                    {wh.food_rations.toLocaleString()}
                  </span>
                  <span className="text-slate-400">Water (L):</span>
                  <span className="font-mono text-right text-sky-300 font-semibold">
                    {wh.water_liters.toLocaleString()} L
                  </span>
                  <span className="text-slate-400">Generators:</span>
                  <span className="font-mono text-right text-amber-300 font-semibold">
                    {wh.generators.toLocaleString()}
                  </span>
                </div>
              </div>
            </Popup>
          </Marker>
        ))}

        {/* Relief Camps */}
        {reliefCamps.map((camp) => (
          <Marker
            key={`camp-${camp.id}`}
            position={[camp.lat, camp.lng]}
            icon={createCampIcon(camp.urgency_level)}
          >
            <Popup>
              <div className="min-w-[225px] space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2 border-b border-slate-700 pb-1.5">
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
                      RELIEF CAMP #{camp.id}
                    </div>
                    <div className="font-semibold text-slate-100 text-sm leading-tight">
                      {camp.name}
                    </div>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded border font-mono text-[10px] font-semibold ${
                      URGENCY_BADGE[camp.urgency_level] || URGENCY_BADGE.MODERATE
                    }`}
                  >
                    {camp.urgency_level}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-y-1 gap-x-2 text-slate-300">
                  <span className="text-slate-400">Population:</span>
                  <span className="font-mono text-right font-semibold">
                    {camp.population.toLocaleString()}
                  </span>
                  <span className="text-slate-400">Priority Need:</span>
                  <span className="font-mono text-right text-amber-300">
                    {formatItemName(camp.needed_item)}
                  </span>
                  <span className="text-slate-400">Needed Qty:</span>
                  <span className="font-mono text-right text-rose-300 font-semibold">
                    {camp.needed_qty.toLocaleString()}
                  </span>
                </div>
              </div>
            </Popup>
          </Marker>
        ))}

        {/* Vehicle Routes (Polylines) */}
        {vehicles.map((vehicle) => {
          const waypoints = Array.isArray(vehicle.route_waypoints)
            ? vehicle.route_waypoints
            : [];
          const isActiveRoute =
            waypoints.length >= 2 &&
            ['EN_ROUTE', 'REROUTING', 'DELIVERING', 'LOADING'].includes(vehicle.status);

          if (!isActiveRoute) return null;

          const isRerouted = vehicle.is_rerouted === 1 || vehicle.status === 'REROUTING';

          return (
            <Polyline
              key={`route-${vehicle.id}-${isRerouted ? 'reroute' : 'safe'}-${waypoints.length}`}
              positions={waypoints}
              pathOptions={
                isRerouted
                  ? {
                      color: '#fbbf24',
                      weight: 3.5,
                      opacity: 0.92,
                      dashArray: '8 8',
                    }
                  : {
                      color: '#10b981',
                      weight: 3,
                      opacity: 0.85,
                    }
              }
            >
              <Popup>
                <div className="min-w-[190px] space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-700 pb-1">
                    <span className="font-mono font-bold text-slate-100">
                      {vehicle.callsign} CORRIDOR
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-semibold border ${
                        isRerouted
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      }`}
                    >
                      {isRerouted ? 'REROUTED' : 'SAFE ROUTE'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-1 text-slate-300 pt-0.5">
                    <span className="text-slate-400">Target:</span>
                    <span className="font-mono text-right truncate max-w-[115px]">
                      {vehicle.assigned_camp_name || `Camp #${vehicle.assigned_camp_id}`}
                    </span>
                    <span className="text-slate-400">Distance:</span>
                    <span className="font-mono text-right">
                      {vehicle.distance_km != null ? `${vehicle.distance_km} km` : '—'}
                    </span>
                    <span className="text-slate-400">ETA:</span>
                    <span className="font-mono text-right text-cyan-300 font-semibold">
                      {vehicle.eta_minutes != null ? `${vehicle.eta_minutes} min` : '—'}
                    </span>
                  </div>
                </div>
              </Popup>
            </Polyline>
          );
        })}

        {/* Delivery Vehicles */}
        {vehicles.map((vehicle) => (
          <Marker
            key={`vehicle-${vehicle.id}`}
            position={[vehicle.lat, vehicle.lng]}
            icon={createVehicleIcon(vehicle.status, vehicle.callsign)}
          >
            <Popup>
              <div className="min-w-[220px] space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2 border-b border-slate-700 pb-1.5">
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-400">
                      LOGISTICS UNIT
                    </div>
                    <div className="font-mono font-bold text-slate-100 text-sm">
                      {vehicle.callsign}
                    </div>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded border font-mono text-[10px] font-semibold ${
                      VEHICLE_BADGE[vehicle.status] || VEHICLE_BADGE.IDLE
                    }`}
                  >
                    {vehicle.status}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-y-1 gap-x-2 text-slate-300">
                  <span className="text-slate-400">Cargo:</span>
                  <span className="font-mono text-right text-cyan-300">
                    {formatItemName(vehicle.cargo_type)}
                  </span>
                  <span className="text-slate-400">Quantity:</span>
                  <span className="font-mono text-right font-semibold">
                    {vehicle.cargo_qty > 0 ? vehicle.cargo_qty.toLocaleString() : '—'}
                  </span>
                  <span className="text-slate-400">Destination:</span>
                  <span className="font-mono text-right text-slate-200 truncate max-w-[125px]">
                    {vehicle.assigned_camp_name ||
                      (vehicle.assigned_camp_id ? `Camp #${vehicle.assigned_camp_id}` : 'Standby')}
                  </span>
                  {vehicle.eta_minutes != null && (
                    <>
                      <span className="text-slate-400">ETA / Dist:</span>
                      <span className="font-mono text-right text-emerald-300">
                        {vehicle.eta_minutes}m ({vehicle.distance_km} km)
                      </span>
                    </>
                  )}
                </div>
              </div>
            </Popup>
          </Marker>
        ))}
      </MapContainer>

      {/* Bottom-left Tactical Legend */}
      <div className="absolute bottom-3 left-3 z-[400] flex flex-wrap items-center gap-3 px-3 py-2 rounded-lg bg-slate-950/90 border border-slate-800 backdrop-blur-md text-[11px] font-mono text-slate-300 shadow-xl">
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,0.8)]" />
          <span>Warehouse</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shadow-[0_0_6px_rgba(244,63,94,0.8)]" />
          <span>Critical Camp</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
          <span>High/Mod Camp</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-400" />
          <span>Fleet Unit</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-4 h-0.5 bg-emerald-400" />
          <span>Safe Route</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-4 h-0.5 border-t-2 border-dashed border-amber-400" />
          <span>Rerouted Detour</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full border border-dashed border-rose-400 bg-rose-500/30" />
          <span>Hazard Zone</span>
        </div>
      </div>
    </div>
  );
}

