import React from 'react';
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  XCircle,
  Eye,
  RotateCcw,
  UserCheck,
  CircleDashed,
} from 'lucide-react';

export function StatusText({ status }: { status: string }) {
  const map: Record<string, { color: string; Icon: React.FC<{ className?: string }> }> = {
    Approved: { color: 'text-emerald-700 dark:text-emerald-400', Icon: CheckCircle2 },
    Clean: { color: 'text-emerald-700 dark:text-emerald-400', Icon: CheckCircle2 },
    Completed: { color: 'text-emerald-700 dark:text-emerald-400', Icon: CheckCircle2 },
    Published: { color: 'text-emerald-700 dark:text-emerald-400', Icon: CheckCircle2 },
    Active: { color: 'text-emerald-700 dark:text-emerald-400', Icon: CheckCircle2 },
    Submitted: { color: 'text-blue-700 dark:text-blue-400', Icon: Clock },
    'Under Review': { color: 'text-indigo-700 dark:text-indigo-400', Icon: Eye },
    Assigned: { color: 'text-sky-700 dark:text-sky-400', Icon: UserCheck },
    'In Progress': { color: 'text-amber-700 dark:text-amber-400', Icon: Clock },
    'Revision Required': { color: 'text-amber-700 dark:text-amber-400', Icon: RotateCcw },
    Pending: { color: 'text-slate-600 dark:text-slate-400', Icon: CircleDashed },
    Unchecked: { color: 'text-slate-600 dark:text-slate-400', Icon: CircleDashed },
    Draft: { color: 'text-slate-600 dark:text-slate-400', Icon: CircleDashed },
    Archived: { color: 'text-slate-500 dark:text-slate-400', Icon: CircleDashed },
    Rejected: { color: 'text-red-700 dark:text-red-400', Icon: XCircle },
    Corrupt: { color: 'text-red-700 dark:text-red-400', Icon: XCircle },
    Failed: { color: 'text-red-700 dark:text-red-400', Icon: XCircle },
    Profane: { color: 'text-red-700 dark:text-red-400', Icon: AlertCircle },
    'Difficult vocabulary': { color: 'text-amber-700 dark:text-amber-400', Icon: AlertCircle },
    'Ambiguous sentence': { color: 'text-amber-700 dark:text-amber-400', Icon: AlertCircle },
    'Context incomplete': { color: 'text-amber-700 dark:text-amber-400', Icon: AlertCircle },
  };

  const entry = map[status] || {
    color: 'text-slate-700 dark:text-slate-300',
    Icon: CircleDashed,
  };
  const Icon = entry.Icon;

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${entry.color}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{status}</span>
    </span>
  );
}
