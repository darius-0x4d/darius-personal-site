import type { AgentSummaryRow } from "lib/agents";

// Read-only summary of crawler and AI-agent visits. Unknown agents only
// appear as one combined number; their names stay in the owner's review list.
export default function AgentPanel({ rows, other }: { rows: AgentSummaryRow[]; other: number }) {
  return (
    <section aria-labelledby="agents-heading" className="mt-12 rounded-lg border p-4">
      <h2 id="agents-heading" className="font-bold text-xl">
        Agents reading this site
      </h2>
      <p className="text-sm text-muted-foreground mt-1">
        Crawler and AI-agent visits over the last 7 days, counted once per agent per visitor per hour.
      </p>
      {rows.length === 0 && other === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">No agent visits recorded yet.</p>
      ) : (
        <table className="mt-4 w-full text-sm">
          <thead className="sr-only">
            <tr>
              <th>Agent</th>
              <th>Visits</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="py-1.5">
                  <span className="font-medium">{r.name}</span>
                  <span className="text-muted-foreground"> · {r.operator}</span>
                  {r.verifiable ? (
                    <span className="ml-2 text-xs text-sky-600 dark:text-cyan-400" title="Checked against the operator's published addresses">
                      verified
                    </span>
                  ) : (
                    <span className="ml-2 text-xs text-muted-foreground" title="This operator publishes no way to check its traffic">
                      unverified
                    </span>
                  )}
                </td>
                <td className="py-1.5 text-right tabular-nums">{r.count.toLocaleString("en-US")}</td>
              </tr>
            ))}
            {other > 0 ? (
              <tr className="border-t">
                <td className="py-1.5 text-muted-foreground">Other bots</td>
                <td className="py-1.5 text-right tabular-nums">{other.toLocaleString("en-US")}</td>
              </tr>
            ) : null}
          </tbody>
        </table>
      )}
    </section>
  );
}
