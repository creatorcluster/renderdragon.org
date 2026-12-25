import { useQueryClient } from '@tanstack/react-query';
import { format, formatDistanceToNow } from 'date-fns';

export const parseDate = (value?: string | null): Date | null => {
  if (!value) return null;
  const trimmed = value.trim();
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(trimmed)
    ? `${trimmed.replace(' ', 'T')}Z`
    : trimmed;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
};

export const formatDateTime = (value?: string | null): string => {
  const date = parseDate(value);
  return date ? format(date, 'MMM d, yyyy, HH:mm') : 'Never';
};

export const formatShortDate = (value?: string | null): string => {
  const date = parseDate(value);
  return date ? format(date, 'MMM d, yyyy') : 'Unknown';
};

export const formatRelative = (value?: string | null): string => {
  const date = parseDate(value);
  if (!date) return 'Never';
  try {
    return formatDistanceToNow(date, { addSuffix: true });
  } catch {
    return formatDateTime(value);
  }
};

export const formatNumber = (value?: number | null): string =>
  typeof value === 'number' && Number.isFinite(value) ? value.toLocaleString() : '0';

export const formatBytes = (value?: number | null): string => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '0 B';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(2)} MB`;
};

export const formatDuration = (value?: number | null): string => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '-';
  if (value < 1000) return `${Math.round(value)} ms`;
  return `${(value / 1000).toFixed(2)} s`;
};

export const formatUptime = (seconds?: number | null): string => {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds)) return '-';
  const total = Math.max(0, Math.floor(seconds));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m ${total % 60}s`;
};

export const truncateKey = (key: string, max = 46): string => {
  if (key.length <= max) return key;
  const head = Math.max(10, Math.floor(max * 0.62));
  const tail = Math.max(8, max - head - 3);
  return `${key.slice(0, head)}...${key.slice(-tail)}`;
};

export const useInvalidateRenderBot = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['renderbot'] });
};
