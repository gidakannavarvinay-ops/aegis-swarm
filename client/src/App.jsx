import React, { useCallback, useEffect, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';
import {
  Activity,
  AlertTriangle,
  Bot,
  CloudRainWind,
  Flame,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Siren,
  Truck,
} from 'lucide-react';
import TacticalMap from './components/TacticalMap';
import AgentFeed from './components/AgentFeed';
import StatusDrawer from './components/StatusDrawer';

const API_BASE = 'http://localhost:5000/api';
const API_URL = `${API_BASE}/state`;

export default function App() {
  const [swarmState, setSwarmState] = useState({
    warehouses: [],
    relief_camps: [],
    vehicles: [],
    hazards: [],
    agent_logs: [],
    autopilot: false,
    timestamp: null,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeAction, setActiveAction] = useState(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(true);
  const actionLockRef = useRef(false);

  const fetchSwarmState = useCallback(async (showSpinner = false) => {
    if (showSpinner) setIsRefreshing(true);
    try {
      const response = await fetch(API_URL);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.json();
      setSwarmState((prev) => ({
        ...prev,
        ...data,
        autopilot: Boolean(data.autopilot),
      }));
      setError(null);
    } catch (err) {
      setError(err.message || 'Unable to reach swarm backend');
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  const triggerSimulationAction = useCallback(async (actionKey, endpoint, bodyPayload = null) => {
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setActiveAction(actionKey);
    try {
      const response = await fetch(`${API_BASE}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        ...(bodyPayload ? { body: JSON.stringify(bodyPayload) } : {}),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || `HTTP ${response.status}`);
      }
      setSwarmState({
        warehouses: data.warehouses || [],
        relief_camps: data.relief_camps || [],
        vehicles: data.vehicles || [],
        hazards: data.hazards || [],
        agent_logs: data.agent_logs || [],
        autopilot: Boolean(data.autopilot),
        timestamp: data.timestamp || new Date().toISOString(),
      });
      setError(null);
    } catch (err) {
      setError(err.message || 'Simulation request failed');
    } finally {
      actionLockRef.current = false;
      setActiveAction(null);
    }
  }, []);

  const handleSendCommand = useCallback(
    async (commandText) => {
      await triggerSimulationAction('command', '/swarm/command', { command: commandText });
    },
    [triggerSimulationAction]
  );

  useEffect(() => {
    fetchSwarmState(false);
    const intervalId = setInterval(() => {
      fetchSwarmState(false);
    }, 2000);
    return () => clearInterval(intervalId);
  }, [fetchSwarmState]);

  const activeHazardsCount = swarmState.hazards.length;
  const fleetEnRouteCount = swarmState.vehicles.filter((v) => v.status === 'EN_ROUTE').length;
  const criticalCampsCount = swarmState.relief_camps.filter(
    (c) => c.urgency_level === 'CRITICAL'
  ).length;
  const autonomousDecisionsCount = swarmState.agent_logs.length;

  const kpiCards = [
    {
      label: 'Active Hazards',
      value: activeHazardsCount,
      sub: 'Geo-fenced weather alerts',
      icon: Flame,
      accent: 'text-rose-400',
      iconBg: 'bg-rose-500/10 border-rose-500/30',
      borderHover: 'hover:border-rose-500/40',
    },
    {
      label: 'Fleet En Route',
      value: fleetEnRouteCount,
      sub: `of ${swarmState.vehicles.length} deployed units`,
      icon: Truck,
      accent: 'text-emerald-400',
      iconBg: 'bg-emerald-500/10 border-emerald-500/30',
      borderHover: 'hover:border-emerald-500/40',
    },
    {
      label: 'Critical Camps',
      value: criticalCampsCount,
      sub: `of ${swarmState.relief_camps.length} active relief zones`,
      icon: AlertTriangle,
      accent: 'text-amber-400',
      iconBg: 'bg-amber-500/10 border-amber-500/30',
      borderHover: 'hover:border-amber-500/40',
    },
    {
      label: 'Autonomous Decisions',
      value: autonomousDecisionsCount,
      sub: 'Multi-agent consensus logs',
      icon: Bot,
      accent: 'text-cyan-400',
      iconBg: 'bg-cyan-500/10 border-cyan-500/30',
      borderHover: 'hover:border-cyan-500/40',
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100 overflow-x-hidden">
      {/* Top Command Header */}
      <header className="shrink-0 border-b border-slate-800/90 bg-slate-950/95 backdrop-blur-md px-4 lg:px-6 py-3.5">
        <div className="flex flex-col gap-3.5">
          {/* Title Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex items-center justify-center w-9 h-9 rounded-lg bg-cyan-500/15 border border-cyan-400/40 shadow-[0_0_16px_rgba(34,211,238,0.2)]">
                <ShieldCheck className="w-5 h-5 text-cyan-400" />
              </div>
              <div>
                <h1 className="font-mono text-base sm:text-lg font-bold tracking-wider text-slate-100">
                  AEGIS SWARM // Autonomous Disaster Logistics
                </h1>
                <p className="text-xs text-slate-400 font-mono">
                  MULTI-AGENT EMERGENCY RESPONSE &amp; SUPPLY CHAIN COMMAND
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => fetchSwarmState(true)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-mono text-slate-300 transition-colors"
                title="Sync live state"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">SYNC</span>
              </button>

              <div
                className={`flex items-center gap-2 px-3 py-1.5 rounded-full border font-mono text-xs font-semibold tracking-wider ${
                  error
                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                    : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    error ? 'bg-rose-400' : 'bg-emerald-400 animate-pulse'
                  }`}
                />
                <Activity className="w-3.5 h-3.5" />
                <span>{error ? 'LINK DEGRADED' : 'SWARM ONLINE'}</span>
              </div>
            </div>
          </div>

          {/* Disaster Simulation Control Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2 rounded-xl bg-slate-900/75 border border-slate-800/90">
            <span className="font-mono text-[11px] font-semibold tracking-wider text-slate-400 uppercase">
              DISASTER SIMULATION CONTROL BAR
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={activeAction !== null}
                onClick={() => triggerSimulationAction('swarm', '/swarm/run')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-mono font-semibold text-white shadow-md shadow-indigo-950/50 transition-colors"
              >
                <Play className={`w-3.5 h-3.5 ${activeAction === 'swarm' ? 'animate-pulse' : ''}`} />
                <span>{activeAction === 'swarm' ? 'Running Swarm...' : 'Run Swarm Cycle'}</span>
              </button>

              <button
                type="button"
                disabled={activeAction !== null}
                onClick={() => triggerSimulationAction('flood', '/simulate/flash-flood')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-mono font-semibold text-white shadow-md shadow-amber-950/50 transition-colors"
              >
                <CloudRainWind
                  className={`w-3.5 h-3.5 ${activeAction === 'flood' ? 'animate-pulse' : ''}`}
                />
                <span>
                  {activeAction === 'flood' ? 'Spawning Flood...' : 'Trigger Flash Flood'}
                </span>
              </button>

              <button
                type="button"
                disabled={activeAction !== null}
                onClick={() => triggerSimulationAction('sos', '/simulate/critical-sos')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-mono font-semibold text-white shadow-md shadow-rose-950/50 transition-colors"
              >
                <Siren className={`w-3.5 h-3.5 ${activeAction === 'sos' ? 'animate-pulse' : ''}`} />
                <span>{activeAction === 'sos' ? 'Dispatching SOS...' : 'Trigger Critical SOS'}</span>
              </button>

              <button
                type="button"
                disabled={activeAction !== null}
                onClick={() => triggerSimulationAction('reset', '/simulate/reset')}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-mono font-semibold text-slate-200 transition-colors"
              >
                <RotateCcw
                  className={`w-3.5 h-3.5 ${activeAction === 'reset' ? 'animate-spin' : ''}`}
                />
                <span>{activeAction === 'reset' ? 'Resetting...' : 'Reset Demo'}</span>
              </button>

              <div className="h-5 w-px bg-slate-800 mx-0.5 hidden sm:block" />

              <button
                type="button"
                disabled={activeAction !== null}
                onClick={() =>
                  triggerSimulationAction('autopilot', '/simulate/toggle-autopilot')
                }
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border text-xs font-mono font-semibold transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                  swarmState.autopilot
                    ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200 shadow-[0_0_14px_rgba(16,185,129,0.25)]'
                    : 'bg-slate-950 hover:bg-slate-800 border-slate-700 text-slate-300'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    swarmState.autopilot
                      ? 'bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(52,211,153,0.9)]'
                      : 'bg-slate-600'
                  }`}
                />
                <Radio className="w-3.5 h-3.5" />
                <span>AUTOPILOT: {swarmState.autopilot ? 'ON' : 'OFF'}</span>
              </button>
            </div>
          </div>

          {/* 4 KPI Cards */}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
            {kpiCards.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-900/75 border border-slate-800/90 transition-colors ${card.borderHover}`}
                >
                  <div>
                    <p className="text-[11px] font-mono uppercase tracking-wider text-slate-400">
                      {card.label}
                    </p>
                    <div className="flex items-baseline gap-2 mt-0.5">
                      <span className={`text-2xl font-mono font-bold ${card.accent}`}>
                        {loading ? '—' : card.value}
                      </span>
                      <span className="text-[11px] text-slate-500 hidden sm:inline">
                        {card.sub}
                      </span>
                    </div>
                  </div>
                  <div
                    className={`flex items-center justify-center w-10 h-10 rounded-lg border ${card.iconBg}`}
                  >
                    <Icon className={`w-5 h-5 ${card.accent}`} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </header>

      {/* Connection Warning Banner (only if backend unreachable) */}
      {error && (
        <div className="shrink-0 px-4 lg:px-6 py-2 bg-rose-950/70 border-b border-rose-500/40 text-xs font-mono text-rose-200 flex items-center justify-between">
          <span>
            TELEMETRY LINK INTERRUPTED: Unable to fetch {API_URL} ({error}). Retrying...
          </span>
        </div>
      )}

      {/* Main Split Workspace: Left 65% Map + Fleet/Camp Drawer, Right 35% Agent Swarm Feed */}
      <main className="flex-1 min-h-0 flex flex-col lg:flex-row gap-4 p-4 lg:p-5">
        <section className="w-full lg:w-[65%] flex flex-col gap-3 min-h-0">
          <div className="h-[460px] lg:h-[540px] lg:flex-1 min-h-[420px]">
            <TacticalMap
              warehouses={swarmState.warehouses}
              reliefCamps={swarmState.relief_camps}
              vehicles={swarmState.vehicles}
              hazards={swarmState.hazards}
            />
          </div>
          <div className={`${isDrawerOpen ? 'h-[210px]' : 'h-[44px]'} shrink-0 transition-all duration-200`}>
            <StatusDrawer
              vehicles={swarmState.vehicles}
              reliefCamps={swarmState.relief_camps}
              isOpen={isDrawerOpen}
              onToggleOpen={setIsDrawerOpen}
            />
          </div>
        </section>

        <section className="w-full lg:w-[35%] h-[520px] lg:h-[762px] min-h-[460px]">
          <AgentFeed
            logs={swarmState.agent_logs}
            onSendCommand={handleSendCommand}
            isSendingCommand={activeAction === 'command'}
          />
        </section>
      </main>
    </div>
  );
}

