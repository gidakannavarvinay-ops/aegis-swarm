import React, { useEffect, useRef, useState } from 'react';
import {
  Terminal,
  CloudLightning,
  PackageCheck,
  Route,
  Cpu,
  SendHorizontal,
  Sparkles,
} from 'lucide-react';

const AGENT_STYLES = {
  WeatherAgent: {
    badge: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    accent: 'border-l-amber-400',
    text: 'text-amber-300',
    Icon: CloudLightning,
  },
  InventoryAgent: {
    badge: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40',
    accent: 'border-l-cyan-400',
    text: 'text-cyan-300',
    Icon: PackageCheck,
  },
  RouteAgent: {
    badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
    accent: 'border-l-emerald-400',
    text: 'text-emerald-300',
    Icon: Route,
  },
  CoordinatorAgent: {
    badge: 'bg-violet-500/15 text-violet-300 border-violet-500/40',
    accent: 'border-l-violet-400',
    text: 'text-violet-300',
    Icon: Cpu,
  },
};

function formatTime(isoString) {
  try {
    const d = new Date(isoString);
    return d.toLocaleTimeString('en-IN', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return isoString;
  }
}

const QUICK_PROMPTS = [
  'Flood reported near Mysore Road, reroute all trucks',
  'Send 400 water liters to Kengeri Camp',
  'Landslide squall near Yelahanka, reroute convoys',
];

export default function AgentFeed({ logs = [], onSendCommand, isSendingCommand = false }) {
  const [selectedAgent, setSelectedAgent] = useState('ALL');
  const [commandInput, setCommandInput] = useState('');
  const seenIdsRef = useRef(new Set());
  const [freshIds, setFreshIds] = useState(new Set());

  useEffect(() => {
    if (logs.length === 0) {
      seenIdsRef.current = new Set();
      setFreshIds(new Set());
      return;
    }

    // On initial mount with existing logs, mark them as seen without flashing all of them
    if (seenIdsRef.current.size === 0) {
      logs.forEach((l) => seenIdsRef.current.add(l.id));
      return;
    }

    const newlyArrived = new Set();
    for (const log of logs) {
      if (!seenIdsRef.current.has(log.id)) {
        seenIdsRef.current.add(log.id);
        newlyArrived.add(log.id);
      }
    }

    if (newlyArrived.size > 0) {
      setFreshIds(newlyArrived);
      const timer = setTimeout(() => setFreshIds(new Set()), 2200);
      const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = commandInput.trim();
    if (!trimmed || isSendingCommand || !onSendCommand) return;
    await onSendCommand(trimmed);
    setCommandInput('');
  };

  return () => clearTimeout(timer);
    }
  }, [logs]);

  const agentFilters = ['ALL', 'WeatherAgent', 'InventoryAgent', 'RouteAgent', 'CoordinatorAgent'];
  const filteredLogs =
    selectedAgent === 'ALL' ? logs : logs.filter((log) => log.agent_name === selectedAgent);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = commandInput.trim();
    if (!trimmed || isSendingCommand || !onSendCommand) return;
    await onSendCommand(trimmed);
    setCommandInput('');
  };

  return (
    <div className="flex flex-col h-full rounded-xl border border-slate-800 bg-slate-900/70 shadow-2xl overflow-hidden">
      {/* Terminal Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800 bg-slate-900/95">
        <div className="flex items-center gap-2.5">
          <div className="flex items-center justify-center w-7 h-7 rounded-md bg-cyan-500/10 border border-cyan-500/30">
            <Terminal className="w-4 h-4 text-cyan-400" />
          </div>
          <div>
            <h2 className="text-sm font-semibold tracking-wide text-slate-100">
              Agent Swarm Activity Feed
            </h2>
            <p className="font-mono text-[10px] text-slate-400 uppercase tracking-wider">
              LIVE AUTONOMOUS TELEMETRY // LATEST 50 EVENTS
            </p>
          </div>
        </div>
        <span className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-slate-950 border border-slate-800 font-mono text-[10px] text-emerald-400">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          STREAM
        </span>
      </div>

      {/* Agent Filter Strip */}
      <div className="flex items-center gap-1.5 px-3 py-2 border-b border-slate-800/80 bg-slate-950/60 overflow-x-auto">
        {agentFilters.map((agent) => {
          const active = selectedAgent === agent;
          const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = commandInput.trim();
    if (!trimmed || isSendingCommand || !onSendCommand) return;
    await onSendCommand(trimmed);
    setCommandInput('');
  };

  return (
            <button
              key={agent}
              type="button"
              onClick={() => setSelectedAgent(agent)}
              className={`px-2 py-1 rounded text-[10px] font-mono font-medium whitespace-nowrap transition-colors border ${
                active
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/50'
                  : 'bg-slate-900/80 text-slate-400 border-slate-800 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              {agent === 'ALL' ? `ALL (${logs.length})` : agent.replace('Agent', '')}
            </button>
          );
        })}
      </div>

      {/* Scrollable Terminal Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-slate-950/80 tactical-scroll font-mono">
        {filteredLogs.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center text-slate-500 py-10">
            <Terminal className="w-8 h-8 mb-2 opacity-40" />
            <p className="text-xs">No autonomous agent telemetry recorded yet.</p>
          </div>
        ) : (
          filteredLogs.map((log) => {
            const style = AGENT_STYLES[log.agent_name] || {
              badge: 'bg-slate-800 text-slate-300 border-slate-700',
              accent: 'border-l-slate-500',
              text: 'text-slate-300',
              Icon: Cpu,
            };
            const AgentIcon = style.Icon;

            const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = commandInput.trim();
    if (!trimmed || isSendingCommand || !onSendCommand) return;
    await onSendCommand(trimmed);
    setCommandInput('');
  };

  return (
              <div
                key={log.id}
                className={`p-2.5 rounded-lg bg-slate-900/80 border border-slate-800/90 border-l-2 ${
                  style.accent
                } hover:bg-slate-900 transition-colors ${
                  freshIds.has(log.id) ? 'animate-log-flash' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${style.badge}`}
                    >
                      <AgentIcon className="w-3 h-3" />
                      {log.agent_name}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-[9px] text-slate-400 uppercase tracking-wider">
                      {log.decision_type}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-500 shrink-0">
                    {formatTime(log.timestamp)}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-slate-200 font-sans">
                  {log.message}
                </p>
              </div>
            );
          })
        )}
      </div>

      {/* Natural-Language Disaster Command Console */}
      <div className="shrink-0 border-t border-slate-800 bg-slate-900/95 p-3 space-y-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <Sparkles className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
          {QUICK_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={isSendingCommand}
              onClick={() => onSendCommand && onSendCommand(prompt)}
              className="px-2 py-1 rounded-md bg-slate-950 hover:bg-slate-800 border border-slate-700/80 hover:border-cyan-500/50 text-[10px] font-mono text-slate-300 hover:text-cyan-200 whitespace-nowrap transition-colors disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <input
            type="text"
            value={commandInput}
            onChange={(e) => setCommandInput(e.target.value)}
            disabled={isSendingCommand}
            placeholder="Issue natural-language command to Swarm (e.g., 'Flood reported near Mysore Road, reroute all trucks' or 'Send 400 water liters to Kengeri Camp')..."
            className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 focus:border-cyan-400 focus:outline-none text-xs font-mono text-slate-100 placeholder:text-slate-500 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={isSendingCommand || !commandInput.trim()}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-mono font-semibold text-white shadow-md shadow-cyan-950/50 transition-colors shrink-0"
          >
            <SendHorizontal className={`w-3.5 h-3.5 ${isSendingCommand ? 'animate-pulse' : ''}`} />
            <span>{isSendingCommand ? 'Sending...' : 'Send'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}

