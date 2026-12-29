// Match timer. State holds timestamps only, so it survives reloads and background tabs.

export const STAGES = [
  { key: 'prep', name: 'Motion reveal & preparation', short: 'Prep', secs: 900, who: 'Both teams', side: 'both' },
  { key: 'pm', name: 'Prime Minister', short: 'PM', secs: 180, who: 'For speaks', side: 'For' },
  { key: 'lo', name: 'Leader of Opposition', short: 'LO', secs: 180, who: 'Against speaks', side: 'Against' },
  { key: 'dpm', name: 'Deputy Prime Minister', short: 'DPM', secs: 180, who: 'For speaks', side: 'For' },
  { key: 'dlo', name: 'Deputy Leader of Opposition', short: 'DLO', secs: 180, who: 'Against speaks', side: 'Against' },
  { key: 'c1', name: 'Challenger Round 1', short: 'Ch 1', secs: 240, who: 'For asks, Against answers', side: 'both', shot: true },
  { key: 'c2', name: 'Challenger Round 2', short: 'Ch 2', secs: 240, who: 'Against asks, For answers', side: 'both', shot: true },
  { key: 'fwa', name: 'Final Word: Against', short: 'FW A', secs: 60, who: 'Against speaks', side: 'Against' },
  { key: 'fwf', name: 'Final Word: For', short: 'FW F', secs: 60, who: 'For speaks', side: 'For' },
  { key: 'vote', name: 'Voting & transition', short: 'Vote', secs: 180, who: 'Audience and lecturer', side: 'both' },
];
export const SHOTS = { question: 15, answer: 30 };

export const newTimer = () => ({ match: 1, stage: 0, startedAt: null, elapsed: 0 });
export const isRunning = (t) => t.startedAt !== null;
export const elapsedMs = (t, now = Date.now()) => t.elapsed + (isRunning(t) ? Math.max(0, now - t.startedAt) : 0);
/** Seconds left, rounded up while positive; negative once over time. */
export function remaining(t, now = Date.now()) {
  const ms = STAGES[t.stage].secs * 1000 - elapsedMs(t, now);
  return ms >= 0 ? Math.ceil(ms / 1000) : -Math.floor(-ms / 1000);
}
export const start = (t, now = Date.now()) => (isRunning(t) ? t : { ...t, startedAt: now });
export const pause = (t, now = Date.now()) => ({ ...t, elapsed: elapsedMs(t, now), startedAt: null });
export const reset = (t) => ({ ...t, elapsed: 0, startedAt: null });
export const goStage = (t, i) => ({ ...reset(t), stage: Math.min(STAGES.length - 1, Math.max(0, i)) });
export const goMatch = (t, match) => ({ ...newTimer(), match });
export function clock(secs) {
  const s = Math.abs(secs);
  return `${secs < 0 ? '+' : ''}${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
