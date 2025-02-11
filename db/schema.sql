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
