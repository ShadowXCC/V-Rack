import type { AuditEntry } from "@/db/schema";

/**
 * The audit trail.
 *
 * On a box exposed to the internet this is often the only way to answer "did
 * anything happen while I was away", so it records every administrative write
 * including the ones that failed to authenticate.
 */
export function AuditLog({ entries }: { entries: AuditEntry[] }) {
  return (
    <section>
      <h2 className="text-sm font-semibold text-ink mb-1">Activity log</h2>
      <p className="text-xs text-ink-muted mb-4">
        Every administrative action, newest first.
      </p>

      {entries.length === 0 ? (
        <p className="text-xs text-ink-muted">Nothing recorded yet.</p>
      ) : (
        <div className="rounded-lg border border-hairline overflow-hidden">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-surface-2 text-ink-secondary">
                <th className="text-left font-medium px-3 py-2">When</th>
                <th className="text-left font-medium px-3 py-2">Action</th>
                <th className="text-left font-medium px-3 py-2">Detail</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id} className="border-t border-hairline">
                  <td className="px-3 py-1.5 font-mono text-[10px] text-ink-muted whitespace-nowrap">
                    {entry.createdAt.toLocaleString()}
                  </td>
                  <td className="px-3 py-1.5 font-mono text-[10px] text-ink-secondary whitespace-nowrap">
                    {entry.action}
                  </td>
                  <td className="px-3 py-1.5 text-ink-muted">
                    {entry.summary ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
