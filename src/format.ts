/** Human-readable uptime for embeds and status text. */
export function formatUptime(milliseconds: number | null): string {
  if (milliseconds === null || !Number.isFinite(milliseconds) || milliseconds < 0) return "unknown";

  const seconds = Math.floor(milliseconds / 1000);
  if (seconds < 60) return `${seconds}s`;

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ${minutes % 60}m`;

  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h`;
}

/** Stable calendar date for profiles, servers and pinned messages. */
export function formatDate(value: Date | null | undefined): string {
  if (!value || Number.isNaN(value.getTime())) return "unknown";
  return value.toISOString().slice(0, 10);
}
