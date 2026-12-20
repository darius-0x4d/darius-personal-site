// Shared by the form (instant feedback) and the server (the real check).

export const MAX_MESSAGE_LENGTH = 280;
export const MAX_NAME_LENGTH = 60;

// Control and invisible formatting characters (zero-width spaces, bidi
// overrides that can visually reverse text, etc.). U+200D (zero-width
// joiner) is kept so combined emoji survive.
const HIDDEN_CHARACTERS = /(?!\u200D)[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;

/** Normalizes text for display: NFC, no hidden characters, single spaces. */
export function cleanText(input: string): string {
  return input
    .normalize("NFC")
    .replace(HIDDEN_CHARACTERS, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// (Flat shape rather than a union: the project compiles without strictNullChecks,
// which disables union narrowing.)
export type MessageCheck = { ok: boolean; message: string; error: string };

export function checkMessage(input: unknown): MessageCheck {
  if (typeof input !== "string") return { ok: false, message: "", error: "Your message must be text." };
  const message = cleanText(input);
  if (!message) return { ok: false, message: "", error: "Your message must not be empty." };
  if ([...message].length > MAX_MESSAGE_LENGTH) {
    return { ok: false, message: "", error: `Keep it under ${MAX_MESSAGE_LENGTH} characters.` };
  }
  return { ok: true, message, error: "" };
}

/** The name shown next to an entry, from the sign-in provider's profile. */
export function displayName(input: unknown): string {
  const name = typeof input === "string" ? cleanText(input) : "";
  return [...name].slice(0, MAX_NAME_LENGTH).join("") || "Anonymous";
}
