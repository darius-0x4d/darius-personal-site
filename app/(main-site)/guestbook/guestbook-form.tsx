"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MAX_MESSAGE_LENGTH, checkMessage } from "lib/guestbook-message";
import { deleteMyEntry, signGuestbook, type FormState } from "./actions";

export default function GuestbookForm({ existing }: { existing?: string }) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(signGuestbook, {});
  const [localError, setLocalError] = useState<string>();
  const error = localError ?? state.error;

  return (
    <div className="py-8 space-y-3">
      <form
        action={formAction}
        onSubmit={(e) => {
          // Instant feedback only; the server checks again.
          const check = checkMessage(new FormData(e.currentTarget).get("message"));
          setLocalError(check.ok ? undefined : check.error);
          if (!check.ok) e.preventDefault();
        }}
        className="space-y-3"
      >
        <label htmlFor="guestbook-message" className="text-sm font-medium">
          {existing ? "Update your message" : "Sign the Guestbook"}
        </label>
        <Input
          id="guestbook-message"
          name="message"
          defaultValue={existing}
          placeholder="Hello!"
          maxLength={MAX_MESSAGE_LENGTH}
          autoComplete="off"
          disabled={pending}
          aria-invalid={Boolean(error)}
          aria-describedby="guestbook-help"
        />
        <p id="guestbook-help" className="text-sm text-muted-foreground">
          {error ? (
            <span role="alert" className="text-destructive">{error}</span>
          ) : state.saved ? (
            "Saved. Thanks for stopping by!"
          ) : (
            "One message per person, up to 280 characters. You can edit or delete it later."
          )}
        </p>
        <div className="flex flex-row-reverse gap-2">
          <Button type="submit" disabled={pending}>
            {existing ? "Update Message" : "Submit Message"}
          </Button>
        </div>
      </form>
      {existing ? (
        <form action={deleteMyEntry} className="flex flex-row-reverse">
          <Button type="submit" variant="ghost" disabled={pending}>
            Delete my message
          </Button>
        </form>
      ) : null}
    </div>
  );
}
