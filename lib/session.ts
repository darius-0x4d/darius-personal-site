import "server-only";
import { getServerSession } from "next-auth/next";
import { authOptions } from "pages/api/auth/[...nextauth]";

// The site owner's GitHub account (public numeric ID for darius-0x4d).
const OWNER_IDS = new Set(["github:121631245"]);

export type Viewer = { id: string; name: string | null | undefined; isOwner: boolean };

/** The signed-in account, read from the server-side session only. */
export async function getViewer(): Promise<Viewer | null> {
  const session = await getServerSession(authOptions);
  const id = session?.user?.id;
  if (!id) return null; // signed out, or a session from before IDs were added
  return { id, name: session.user.name, isOwner: OWNER_IDS.has(id) };
}
