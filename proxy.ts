import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { classifyUserAgent, recordVisit } from "lib/agents";
import { getDb } from "lib/db";

// Counts crawler and AI-agent visits to real pages. Browsers and scripts
// pass straight through; only a recognized agent triggers any work, and
// that work runs after the response is sent.
export function proxy(request: NextRequest, event: NextFetchEvent) {
  const classification = classifyUserAgent(request.headers.get("user-agent"));
  const db = classification ? getDb() : null;
  const secret = process.env.NEXTAUTH_SECRET;
  if (classification && db && secret) {
    // On Vercel x-real-ip is set by the platform, not the client.
    const ip = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
    event.waitUntil(
      recordVisit(db, classification, ip, secret).catch((e) => console.error("agent visit not recorded:", e?.message))
    );
  }
  return NextResponse.next();
}

// Only pages that exist. Scanners probing paths like /wp-admin never match,
// so they are never counted.
export const config = {
  matcher: ["/", "/blog", "/blog/:slug", "/guestbook", "/robots.txt", "/sitemap.xml"],
};
