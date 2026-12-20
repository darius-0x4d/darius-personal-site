import { agentReview, agentSummary } from "lib/agents";
import { getDb } from "lib/db";
import { getOwnEntry, listEntries } from "lib/guestbook-store";
import { getViewer } from "lib/session";
import { prettyPrintDate } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { removeEntryAsOwner } from "./actions";
import AgentPanel from "./agent-panel";
import { SignIn, SignOut } from "./auth-buttons";
import GuestbookForm from "./guestbook-form";

export const metadata = {
  title: "Guestbook",
  description: "Leave your message for everyone in the guestbook!",
  openGraph: {
    title: "Guestbook | Darius McFarland",
    description: "Leave your message for everyone in the guestbook!",
    url: "https://www.dariusmcfarland.com/guestbook",
    siteName: "Darius McFarland",
    images: [
      {
        url: "https://www.dariusmcfarland.com/og.jpg",
        width: 1920,
        height: 1080,
      },
    ],
    locale: "en-US",
    type: "website",
  },
  twitter: {
    title: "Guestbook | Darius McFarland",
    creator: "@darius_0x4d",
    site: "@darius_0x4d",
  },
};

export const dynamic = "force-dynamic";

async function load() {
  const db = getDb();
  const viewer = await getViewer().catch(() => null);
  if (!db) return { viewer, available: false as const };
  try {
    const [entries, agents, own, review] = await Promise.all([
      listEntries(db),
      agentSummary(db),
      viewer ? getOwnEntry(db, viewer.id) : null,
      viewer?.isOwner ? agentReview(db) : null,
    ]);
    return { viewer, available: true as const, entries, agents, own, review };
  } catch (e) {
    console.error("guestbook unavailable:", (e as Error).message);
    return { viewer, available: false as const };
  }
}

export default async function GuestbookPage() {
  const data = await load();
  const { viewer } = data;

  return (
    <section>
      <div className="flex flex-row">
        <h1 className="font-bold text-3xl mb-5 text-sky-500 dark:text-cyan-500 flex-auto">Guestbook</h1>
        {viewer ? <SignOut /> : null}
      </div>

      {!data.available ? (
        <p className="text-muted-foreground mb-8">The guestbook is unavailable right now. Please check back soon.</p>
      ) : viewer ? (
        <GuestbookForm existing={data.own?.body} />
      ) : (
        <SignIn />
      )}

      {data.available ? (
        <>
          <ul className="space-y-4">
            {data.entries.map((entry) => (
              <li key={entry.id} className="flex flex-col">
                {/* Plain text only: React escapes it, nothing is parsed as HTML or links. */}
                <p className="break-words">
                  <span className="text-muted-foreground mr-1 font-bold">{entry.name}:</span>
                  {entry.body}
                </p>
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <time dateTime={entry.createdAt.toISOString()}>{prettyPrintDate(entry.createdAt.toISOString())}</time>
                  {viewer?.isOwner ? (
                    <form action={removeEntryAsOwner}>
                      <input type="hidden" name="id" value={entry.id} />
                      <Button type="submit" variant="ghost" className="h-6 px-2 text-xs">
                        Remove
                      </Button>
                    </form>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>

          <AgentPanel rows={data.agents.rows} other={data.agents.other} />

          {data.review ? (
            <section aria-labelledby="review-heading" className="mt-8 rounded-lg border border-dashed p-4 text-sm">
              <h2 id="review-heading" className="font-bold">Owner only: agent review</h2>
              <p className="text-muted-foreground mt-1">
                Unknown self-declared bots (up to 500 names kept). Add one to the known list in lib/agents.ts to give it its own row.
              </p>
              <ul className="mt-2 space-y-1">
                {data.review.unknown.map((u) => (
                  <li key={u.name} className="tabular-nums">
                    {u.name}: {u.hits} hits, last seen {new Date(u.last_seen).toISOString().slice(0, 10)}
                  </li>
                ))}
                {data.review.unknown.length === 0 ? <li className="text-muted-foreground">None yet.</li> : null}
              </ul>
              {data.review.spoofed.length ? (
                <p className="mt-3">
                  Impostors (failed verification, last 7 days):{" "}
                  {data.review.spoofed.map((s) => `${s.agent_id} ${s.total}`).join(", ")}
                </p>
              ) : null}
            </section>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
