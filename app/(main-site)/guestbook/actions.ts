"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "lib/db";
import { checkMessage, displayName } from "lib/guestbook-message";
import { EDIT_COOLDOWN_SECONDS, deleteOwnEntry, removeEntry, saveEntry } from "lib/guestbook-store";
import { getViewer } from "lib/session";

export type FormState = { error?: string; saved?: boolean };

const SAVE_ERRORS = {
  "too-soon": `You just updated your message. Try again in ${EDIT_COOLDOWN_SECONDS} seconds.`,
  "daily-limit": "You've edited your message a lot today. Try again tomorrow.",
  removed: "Your entry was removed by the site owner.",
} as const;

// Server actions get Next.js's built-in origin check against cross-site
// requests. Identity always comes from the session, never from the form.
export async function signGuestbook(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await getViewer();
  if (!viewer) return { error: "Please sign in again to sign the guestbook." };
  const db = getDb();
  if (!db) return { error: "The guestbook is unavailable right now." };

  const check = checkMessage(formData.get("message"));
  if (!check.ok) return { error: check.error };

  const result = await saveEntry(db, viewer.id, displayName(viewer.name), check.message);
  if (result !== "saved") return { error: SAVE_ERRORS[result] };
  revalidatePath("/guestbook");
  return { saved: true };
}

export async function deleteMyEntry(): Promise<void> {
  const viewer = await getViewer();
  const db = getDb();
  if (!viewer || !db) return;
  await deleteOwnEntry(db, viewer.id);
  revalidatePath("/guestbook");
}

export async function removeEntryAsOwner(formData: FormData): Promise<void> {
  const viewer = await getViewer();
  const db = getDb();
  if (!viewer?.isOwner || !db) return;
  const id = formData.get("id");
  if (typeof id === "string") await removeEntry(db, id);
  revalidatePath("/guestbook");
}
