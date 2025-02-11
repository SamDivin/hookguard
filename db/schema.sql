CREATE TABLE IF NOT EXISTS hook_providers(id text PRIMARY KEY);
INSERT INTO hook_providers VALUES('momo-sim'),('bank-sim') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS hook_inbox(
 provider text NOT NULL REFERENCES hook_providers(id),event_id text NOT NULL,digest text NOT NULL,raw_base64 text NOT NULL,payload jsonb NOT NULL,
 signed_at bigint NOT NULL,key_id text NOT NULL,received_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 status text NOT NULL DEFAULT 'PENDING' CHECK(status IN('PENDING','RETRYING','PROCESSED','DEAD')),
 generation integer NOT NULL DEFAULT 1 CHECK(generation>0),attempts integer NOT NULL DEFAULT 0 CHECK(attempts>=0),last_error text,
 processed_at timestamptz,PRIMARY KEY(provider,event_id)
);
CREATE TABLE IF NOT EXISTS hook_streams(
 provider text NOT NULL,reference text NOT NULL,sequence integer NOT NULL,state text NOT NULL,amount bigint NOT NULL CHECK(amount>0),currency text NOT NULL,
 PRIMARY KEY(provider,reference)
);
CREATE TABLE IF NOT EXISTS hook_effects(
 provider text NOT NULL,event_id text NOT NULL,reference text NOT NULL,sequence integer NOT NULL,state text NOT NULL,amount bigint NOT NULL,currency text NOT NULL,
 applied_at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(provider,event_id),UNIQUE(provider,reference,sequence),FOREIGN KEY(provider,event_id) REFERENCES hook_inbox(provider,event_id)
);
CREATE TABLE IF NOT EXISTS hook_attempts(
 provider text NOT NULL,event_id text NOT NULL,generation integer NOT NULL,attempt integer NOT NULL,outcome text NOT NULL,error text,
 at timestamptz NOT NULL DEFAULT clock_timestamp(),PRIMARY KEY(provider,event_id,generation,attempt),FOREIGN KEY(provider,event_id) REFERENCES hook_inbox(provider,event_id)
);
CREATE TABLE IF NOT EXISTS hook_replays(
 id text PRIMARY KEY,provider text NOT NULL,event_id text NOT NULL,from_generation integer NOT NULL,to_generation integer NOT NULL,actor text NOT NULL,
 reason text NOT NULL,at timestamptz NOT NULL DEFAULT clock_timestamp(),UNIQUE(provider,event_id,to_generation)
);
CREATE OR REPLACE FUNCTION hook_immutable() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'HOOK_EVIDENCE_IMMUTABLE';END;$$;
DROP TRIGGER IF EXISTS hook_effect_no_mutation ON hook_effects;
CREATE TRIGGER hook_effect_no_mutation BEFORE UPDATE OR DELETE ON hook_effects FOR EACH ROW EXECUTE FUNCTION hook_immutable();
DROP TRIGGER IF EXISTS hook_attempt_no_mutation ON hook_attempts;
CREATE TRIGGER hook_attempt_no_mutation BEFORE UPDATE OR DELETE ON hook_attempts FOR EACH ROW EXECUTE FUNCTION hook_immutable();
DROP TRIGGER IF EXISTS hook_replay_no_mutation ON hook_replays;
CREATE TRIGGER hook_replay_no_mutation BEFORE UPDATE OR DELETE ON hook_replays FOR EACH ROW EXECUTE FUNCTION hook_immutable();
CREATE OR REPLACE FUNCTION hook_inbox_guard() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'HOOK_INBOX_IMMUTABLE';END IF;
 IF NEW.provider<>OLD.provider OR NEW.event_id<>OLD.event_id OR NEW.digest<>OLD.digest OR NEW.raw_base64<>OLD.raw_base64 OR NEW.payload<>OLD.payload OR NEW.signed_at<>OLD.signed_at OR NEW.key_id<>OLD.key_id OR NEW.received_at<>OLD.received_at THEN RAISE EXCEPTION 'HOOK_ENVELOPE_IMMUTABLE';END IF;
 IF OLD.status='PROCESSED' THEN RAISE EXCEPTION 'HOOK_PROCESSED_TERMINAL';END IF;
 IF NEW.generation<>OLD.generation AND NOT(OLD.status='DEAD' AND NEW.status='PENDING' AND NEW.generation=OLD.generation+1 AND NEW.attempts=0) THEN RAISE EXCEPTION 'HOOK_REPLAY_CONTRACT';END IF;
 RETURN NEW;END;$$;
DROP TRIGGER IF EXISTS hook_inbox_contract ON hook_inbox;
CREATE TRIGGER hook_inbox_contract BEFORE UPDATE OR DELETE ON hook_inbox FOR EACH ROW EXECUTE FUNCTION hook_inbox_guard();
