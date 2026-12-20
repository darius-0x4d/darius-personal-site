-- Guestbook: one entry per signed-in account. Users can edit or delete
-- their own entry; the site owner can remove any entry, which also stops
-- that account from posting again.
CREATE TABLE guestbook (
  id           bigserial PRIMARY KEY,
  user_id      text        NOT NULL UNIQUE,  -- "<provider>:<provider account id>"
  name         text        NOT NULL,
  body         text        NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  edits_day    date        NOT NULL DEFAULT current_date,
  edits_today  integer     NOT NULL DEFAULT 1,
  deleted_at   timestamptz,               -- deleted by its author
  removed_at   timestamptz,               -- removed by the site owner
  CONSTRAINT guestbook_body_length CHECK (char_length(body) BETWEEN 1 AND 280),
  CONSTRAINT guestbook_name_length CHECK (char_length(name) BETWEEN 1 AND 60)
);

CREATE INDEX guestbook_visible_idx ON guestbook (created_at DESC)
  WHERE deleted_at IS NULL AND removed_at IS NULL;

-- Agent visits, aggregated: one counter per agent, day and verification
-- status. agent_id "other" collects self-declared bots not on the known list.
CREATE TABLE agent_visits (
  day       date    NOT NULL,
  agent_id  text    NOT NULL,
  status    text    NOT NULL CHECK (status IN ('verified', 'unverified', 'spoofed')),
  count     integer NOT NULL DEFAULT 0,
  PRIMARY KEY (day, agent_id, status)
);

-- Counts each agent at most once per visitor per hour. The key is an HMAC
-- of agent, IP address and hour, so raw IP addresses are never stored.
CREATE TABLE agent_visit_dedupe (
  key         text        PRIMARY KEY,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Self-declared bots that are not on the known list, for the site owner to
-- review. Names are restricted to [A-Za-z0-9._-] before they are stored.
CREATE TABLE agent_unknown (
  name        text        PRIMARY KEY CHECK (name ~ '^[A-Za-z0-9._-]{2,48}$'),
  first_seen  timestamptz NOT NULL DEFAULT now(),
  last_seen   timestamptz NOT NULL DEFAULT now(),
  hits        integer     NOT NULL DEFAULT 1
);
