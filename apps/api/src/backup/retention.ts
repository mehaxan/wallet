/**
 * Backup retention (NFR-BKP-1): keep the newest `daily` backups, plus the
 * first backup of each of the newest `monthly` months. Everything else is
 * deleted. Files are named wallet-YYYY-MM-DD[THHMMZ].sql.gz.age.
 */
export interface BackupFile {
  id: string;
  name: string;
}

export function backupDate(name: string): string | null {
  const m = /^wallet-(\d{4}-\d{2}-\d{2})/.exec(name);
  return m ? m[1] : null;
}

export function filesToDelete(files: BackupFile[], daily: number, monthly: number): BackupFile[] {
  const dated = files.map((f) => ({ f, d: backupDate(f.name) })).filter((x): x is { f: BackupFile; d: string } => !!x.d);
  dated.sort((a, b) => (a.f.name < b.f.name ? 1 : -1)); // newest first
  const keep = new Set<string>();
  for (const x of dated.slice(0, daily)) keep.add(x.f.id);
  const months = new Map<string, BackupFile>();
  // Oldest-first pass so each month keeps its first backup.
  for (const x of [...dated].reverse()) {
    const month = x.d.slice(0, 7);
    if (!months.has(month)) months.set(month, x.f);
  }
  const newestMonths = [...months.keys()].sort().reverse().slice(0, monthly);
  for (const m of newestMonths) keep.add(months.get(m)!.id);
  return dated.filter((x) => !keep.has(x.f.id)).map((x) => x.f);
}
