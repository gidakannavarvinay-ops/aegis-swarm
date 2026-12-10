import React, { useState } from 'react';
import {
  Truck,
  Tent,
  CheckCircle2,
  AlertTriangle,
  Navigation,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

const VEHICLE_BADGE = {
  EN_ROUTE: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  LOADING: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
  DELIVERING: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40',
  REROUTING: 'bg-orange-500/15 text-orange-300 border-orange-500/40',
  IDLE: 'bg-slate-800 text-slate-400 border-slate-700',
};

const CAMP_BADGE = {
  CRITICAL: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
  HIGH: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
  MODERATE: 'bg-yellow-500/15 text-yellow-200 border-yellow-500/40',
  LOW: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  STABILIZED: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50',
};

function formatItemName(item) {
  if (!item || item === 'NONE') return 'Standby';
  return item.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function getVehicleProgress(vehicle) {
  if (vehicle.status !== 'EN_ROUTE' && vehicle.status !== 'REROUTING') return 0;
  const initDist = vehicle.initial_distance_km;
  const remDist = vehicle.distance_km;
  if (!initDist || initDist <= 0 || remDist == null) return 15;
  const pct = Math.round(((initDist - remDist) / initDist) * 100);
  return Math.max(5, Math.min(99, pct));
}

function getCampSupplyHealth(urgency) {
  switch (urgency) {
    case 'STABILIZED':
      return { pct: 100, color: 'bg-emerald-400', label: 'STABILIZED' };
    case 'LOW':
      return { pct: 80, color: 'bg-emerald-400', label: '80% STOCKED' };
    case 'MODERATE':
      return { pct: 55, color: 'bg-yellow-400', label: '55% STOCKED' };
    case 'HIGH':
      return { pct: 28, color: 'bg-amber-400', label: '28% LOW' };
    case 'CRITICAL':
    default:
      return { pct: 8, color: 'bg-rose-500', label: 'CRITICAL (<10%)' };
  }
}

export default function StatusDrawer({
  vehicles = [],
  reliefCamps = [],
  isOpen = true,
  onToggleOpen,
}) {
  const [activeTab, setActiveTab] = useState('fleet');

  const enRouteCount = vehicles.filter((v) => v.status === 'EN_ROUTE').length;
  const stabilizedCount = reliefCamps.filter((c) => c.urgency_level === 'STABILIZED').length;

  return (
    <div className="flex flex-col h-full rounded-xl border border-slate-800 bg-slate-900/75 shadow-xl overflow-hidden">
      {/* Drawer Tab Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-slate-800 bg-slate-900/95 shrink-0">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setActiveTab('fleet');
              if (!isOpen && onToggleOpen) onToggleOpen(true);
            }}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono font-semibold border transition-colors ${
              activeTab === 'fleet'
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:text-slate-200'
            }`}
          >
            <Truck className="w-3.5 h-3.5" />
            <span>Active Fleet ({enRouteCount}/{vehicles.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('camps');
              if (!isOpen && onToggleOpen) onToggleOpen(true);
            }}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono font-semibold border transition-colors ${
              activeTab === 'camps'
                ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                : 'bg-slate-950/60 text-slate-400 border-slate-800 hover:text-slate-200'
            }`}
          >
            <Tent className="w-3.5 h-3.5" />
            <span>
              Relief Camps ({stabilizedCount}/{reliefCamps.length} Stabilized)
            </span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden sm:inline font-mono text-[10px] text-slate-500 uppercase tracking-wider">
            LIVE TELEMETRY DRAWER
          </span>
          {onToggleOpen && (
            <button
              type="button"
              onClick={() => onToggleOpen(!isOpen)}
              title={isOpen ? 'Collapse drawer' : 'Expand drawer'}
              className="flex items-center gap-1 px-2 py-1 rounded bg-slate-950 hover:bg-slate-800 border border-slate-800 text-[10px] font-mono text-slate-300 transition-colors"
            >
              {isOpen ? (
                <>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                  <span className="hidden md:inline">HIDE</span>
                </>
              ) : (
                <>
                  <ChevronUp className="w-3.5 h-3.5 text-cyan-400" />
                  <span className="hidden md:inline">SHOW</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Drawer Content */}
      {isOpen && (
        <div className="flex-1 overflow-y-auto p-2.5 tactical-scroll bg-slate-950/70">
        {activeTab === 'fleet' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
            {vehicles.map((v) => {
              const progress = getVehicleProgress(v);
              const isMoving = v.status === 'EN_ROUTE' || v.status === 'REROUTING';
              const isRerouted = v.is_rerouted === 1;

              return (
                <div
                  key={v.id}
                  className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800/90 flex flex-col justify-between gap-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Navigation
                        className={`w-3.5 h-3.5 ${
                          isMoving ? 'text-emerald-400' : 'text-slate-500'
                        }`}
                      />
                      <span className="font-mono text-xs font-bold text-slate-100">
                        {v.callsign}
                      </span>
                      {isRerouted && isMoving && (
                        <span className="px-1 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 font-mono text-[9px] text-amber-300">
                          DETOUR
                        </span>
                      )}
                    </div>
                    <span
                      className={`px-1.5 py-0.5 rounded border font-mono text-[10px] font-semibold ${
                        VEHICLE_BADGE[v.status] || VEHICLE_BADGE.IDLE
                      }`}
                    >
                      {v.status}
                    </span>
                  </div>

                  <div className="text-[11px] text-slate-300 flex items-center justify-between gap-2">
                    <span className="truncate text-slate-400">
                      {v.assigned_camp_name || 'Awaiting Dispatch'}
                    </span>
                    <span className="font-mono text-cyan-300 shrink-0">
                      {v.cargo_qty > 0
                        ? `${v.cargo_qty.toLocaleString()} ${formatItemName(v.cargo_type)}`
                        : 'Empty'}
                    </span>
                  </div>

                  {isMoving ? (
                    <div className="space-y-1">
                      <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-700 ${
                            isRerouted ? 'bg-amber-400' : 'bg-emerald-400'
                          }`}
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between font-mono text-[10px] text-slate-400">
                        <span className={isRerouted ? 'text-amber-300' : 'text-emerald-300'}>
                          {progress}% to destination
                        </span>
                        <span>
                          {v.eta_minutes != null ? `ETA ${v.eta_minutes}m` : ''}
                          {v.distance_km != null ? ` (${v.distance_km} km)` : ''}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="font-mono text-[10px] text-slate-500">
                      {v.status === 'LOADING'
                        ? 'Staging cargo at depot...'
                        : 'Unit ready for Swarm assignment'}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
            {reliefCamps.map((camp) => {
              const health = getCampSupplyHealth(camp.urgency_level);
              const isStabilized = camp.urgency_level === 'STABILIZED';

              return (
                <div
                  key={camp.id}
                  className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800/90 flex flex-col justify-between gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-100 truncate">
                        {camp.name}
                      </div>
                      <div className="font-mono text-[10px] text-slate-400">
                        Pop: {camp.population.toLocaleString()}
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-mono text-[10px] font-semibold shrink-0 ${
                        CAMP_BADGE[camp.urgency_level] || CAMP_BADGE.MODERATE
                      }`}
                    >
                      {isStabilized ? (
                        <CheckCircle2 className="w-3 h-3" />
                      ) : (
                        <AlertTriangle className="w-3 h-3" />
                      )}
                      {camp.urgency_level}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-700 ${health.color}`}
                        style={{ width: `${health.pct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between font-mono text-[10px] text-slate-400">
                      <span>{health.label}</span>
                      <span className={isStabilized ? 'text-emerald-300' : 'text-rose-300'}>
                        {isStabilized
                          ? 'Needs Met'
                          : `Need: ${camp.needed_qty.toLocaleString()} ${formatItemName(
                              camp.needed_item
                            )}`}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </div>
      )}
    </div>
  );
}

