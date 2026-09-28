-- AI assistant: daily usage counters and the daily spend cap. No transcripts, no personal data: one row
-- per UTC day with counts, token totals and money in units of 1e-8 USD. The public role reaches this
-- table only through the functions below.

CREATE TABLE app.chat_usage (
  day                date PRIMARY KEY,
  conversations      integer NOT NULL DEFAULT 0 CHECK (conversations >= 0),
  messages           integer NOT NULL DEFAULT 0 CHECK (messages >= 0),
  input_tokens       bigint  NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  cache_write_tokens bigint  NOT NULL DEFAULT 0 CHECK (cache_write_tokens >= 0),
  cache_read_tokens  bigint  NOT NULL DEFAULT 0 CHECK (cache_read_tokens >= 0),
  output_tokens      bigint  NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  -- Worst-case cost of requests in flight, released when each one settles.
  reserved_units     bigint  NOT NULL DEFAULT 0 CHECK (reserved_units >= 0),
  spent_units        bigint  NOT NULL DEFAULT 0 CHECK (spent_units >= 0),
  -- Error counts by code (upstream_error, timeout, blocked, cap_reached, ...). Codes only.
  errors             jsonb   NOT NULL DEFAULT '{}'
);

-- Reserves the worst-case cost of one model call against today's cap. Returns the day reserved on, or
-- NULL (and reserves nothing) when spent + reserved + this request would exceed the cap.
CREATE FUNCTION app.chat_reserve(p_units bigint, p_cap_units bigint)
RETURNS date
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  v_day date := (now() AT TIME ZONE 'UTC')::date;
BEGIN
  IF p_units < 0 OR p_cap_units < 0 THEN
    RAISE EXCEPTION 'invalid chat reservation';
  END IF;
  INSERT INTO chat_usage (day) VALUES (v_day) ON CONFLICT DO NOTHING;
  UPDATE chat_usage
     SET reserved_units = reserved_units + p_units
   WHERE day = v_day AND spent_units + reserved_units + p_units <= p_cap_units;
  RETURN CASE WHEN FOUND THEN v_day END;
END
$$;

-- Releases a reservation and records what the call actually cost. A call that started before midnight
-- UTC settles against the day it reserved on (p_day). p_answered: the visitor received a full reply.
CREATE FUNCTION app.chat_settle(p_day date, p_reserved_units bigint, p_spent_units bigint,
                                p_input bigint, p_cache_write bigint, p_cache_read bigint, p_output bigint,
                                p_answered boolean)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
BEGIN
  IF least(p_reserved_units, p_spent_units, p_input, p_cache_write, p_cache_read, p_output) < 0 THEN
    RAISE EXCEPTION 'invalid chat settlement';
  END IF;
  UPDATE chat_usage
     SET reserved_units     = greatest(reserved_units - p_reserved_units, 0),
         spent_units        = spent_units + p_spent_units,
         messages           = messages + CASE WHEN p_answered THEN 1 ELSE 0 END,
         input_tokens       = input_tokens + p_input,
         cache_write_tokens = cache_write_tokens + p_cache_write,
         cache_read_tokens  = cache_read_tokens + p_cache_read,
         output_tokens      = output_tokens + p_output
   WHERE day = p_day;
END
$$;

-- Counts a new conversation, or an error by code, for today.
CREATE FUNCTION app.chat_count(p_what text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  v_day date := (now() AT TIME ZONE 'UTC')::date;
BEGIN
  IF p_what !~ '^[a-z_]{1,40}$' THEN
    RAISE EXCEPTION 'invalid chat counter';
  END IF;
  INSERT INTO chat_usage (day) VALUES (v_day) ON CONFLICT DO NOTHING;
  IF p_what = 'conversation' THEN
    UPDATE chat_usage SET conversations = conversations + 1 WHERE day = v_day;
  ELSE
    UPDATE chat_usage
       SET errors = jsonb_set(errors, ARRAY[p_what], to_jsonb(coalesce((errors ->> p_what)::integer, 0) + 1))
     WHERE day = v_day;
  END IF;
END
$$;

-- True while today's spend (settled plus in flight) is below the cap. Used to show the assistant as
-- unavailable instead of failing after the visitor has typed a message.
CREATE FUNCTION app.chat_budget_left(p_cap_units bigint)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT coalesce((SELECT spent_units + reserved_units < p_cap_units
                     FROM chat_usage WHERE day = (now() AT TIME ZONE 'UTC')::date), true)
$$;

-- Counters are kept for 13 months (they contain no personal data), and reservations left behind by
-- a crash are released after a day. Run by the maintenance role with the retention purge.
CREATE FUNCTION app.chat_usage_maintenance(p_now timestamptz DEFAULT now())
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  v_deleted integer;
BEGIN
  UPDATE chat_usage SET reserved_units = 0
   WHERE day < (p_now AT TIME ZONE 'UTC')::date - 1 AND reserved_units > 0;
  DELETE FROM chat_usage WHERE day < (p_now AT TIME ZONE 'UTC')::date - interval '13 months';
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END
$$;

REVOKE ALL ON TABLE app.chat_usage FROM PUBLIC;
REVOKE ALL ON FUNCTION app.chat_reserve(bigint, bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION app.chat_settle(date, bigint, bigint, bigint, bigint, bigint, bigint, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION app.chat_count(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION app.chat_budget_left(bigint) FROM PUBLIC;
REVOKE ALL ON FUNCTION app.chat_usage_maintenance(timestamptz) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION app.chat_reserve(bigint, bigint) TO ae_api_public;
GRANT EXECUTE ON FUNCTION app.chat_settle(date, bigint, bigint, bigint, bigint, bigint, bigint, boolean) TO ae_api_public;
GRANT EXECUTE ON FUNCTION app.chat_count(text) TO ae_api_public;
GRANT EXECUTE ON FUNCTION app.chat_budget_left(bigint) TO ae_api_public;
GRANT EXECUTE ON FUNCTION app.chat_usage_maintenance(timestamptz) TO ae_maintenance;
-- Staff may read the counters (no personal data) for monitoring.
GRANT SELECT ON TABLE app.chat_usage TO ae_api_staff;
