"use client";
import { useEffect, useState, useRef } from "react";
const base = "/apps/hookguard/api",
  uuid = () => crypto.randomUUID(),
  stamp = (s: string) =>
    new Date(s).toISOString().replace("T", " · ").slice(0, 25) + " UTC";
async function api(path: string, body?: unknown, method?: string) {
  const r = await fetch(base + path, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "progression",
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const j = await r.json();
  if (!r.ok) throw Error(j.error ?? "REQUEST_FAILED");
  return j;
}
function download(data: any) {
  const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
    ),
    a = document.createElement("a");
  a.href = url;
  a.download = "hookguard-" + data.event_id + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}
export default function Page() {
  const [user, setUser] = useState<any>(null),
    [loginId, setLoginId] = useState("sam"),
    [password, setPassword] = useState("demo-progress2023"),
    [w, setW] = useState<any>(null),
    [detail, setDetail] = useState<any>(null),
    [selected, setSelected] = useState<{ provider: string; id: string } | null>(
      null,
    ),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [last, setLast] = useState<any>(null),
    [bench, setBench] = useState<any>(null),
    [provider, setProvider] = useState("momo-sim"),
    [reference, setReference] = useState("demo-transfer-001"),
    [eventId, setEventId] = useState("demo-event-001"),
    [sequence, setSequence] = useState(1),
    [state, setState] = useState("FUNDED"),
    [amount, setAmount] = useState(125000),
    [reason, setReason] = useState(
      "Missing predecessor events have now been committed.",
    );
  const fixture = useRef<any>(null);
  async function load() {
    const data = await api("/workspace");
    setW(data);
    if (selected)
      setDetail(await api("/events/" + selected.provider + "/" + selected.id));
    return data;
  }
  useEffect(() => {
    void api("/me")
      .then(async (d) => {
        setUser(d.user);
        setW(await api("/workspace"));
        setBench(await api("/benchmark"));
      })
      .catch(() => {});
  }, []);
  useEffect(() => {
    if (!user) return;
    let active = true,
      running = false;
    async function refresh() {
      if (running) return;
      running = true;
      try {
        const data = await api("/workspace");
        const d = selected
          ? await api("/events/" + selected.provider + "/" + selected.id)
          : null;
        if (active) {
          setW(data);
          setDetail(d);
        }
      } catch {
      } finally {
        running = false;
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 1200);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [user?.id, selected?.id, selected?.provider]);
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await fn();
    } catch (e) {
      setMessage((e as Error).message.replaceAll("_", " "));
    } finally {
      setBusy(false);
    }
  }
  const event = () => ({
    eventId,
    reference,
    sequence,
    state,
    amount,
    currency: "RWF",
  });
  async function sendFixture(f: any) {
    const r = await fetch(base + "/hooks/" + f.provider, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Hook-Timestamp": f.timestamp,
        "X-Hook-Key-Id": f.keyId,
        "X-Hook-Signature": f.signature,
      },
      body: f.raw,
    });
    const response = await r.json();
    setLast({
      httpStatus: r.status,
      authenticationTiming: r.headers.get("Server-Timing"),
      response,
      provider: f.provider,
      body: JSON.parse(f.raw),
    });
    if (r.status === 202) {
      const e = JSON.parse(f.raw);
      setSelected({ provider: f.provider, id: e.eventId });
      setDetail(await api("/events/" + f.provider + "/" + e.eventId));
    }
    await load();
    return r.status;
  }
  async function signed(payload: any, scenario = "VALID", p = provider) {
    return api("/simulator", { provider: p, scenario, event: payload });
  }
  async function send(scenario: string) {
    const f = await signed(event(), scenario);
    if (scenario === "VALID") fixture.current = f;
    const status = await sendFixture(f);
    setMessage(
      status === 202
        ? "Authenticated bytes committed. Acceptance is not processing completion."
        : `HTTP ${status}: request rejected before inbox storage.`,
    );
  }
  async function waitProcessed(p: string, id: string) {
    for (let n = 0; n < 100; n++) {
      const d = await api("/events/" + p + "/" + id);
      if (d.status === "PROCESSED") return;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw Error("WORKER_PROGRESS_TIMEOUT");
  }
  const ops = user?.role === "OPS",
    inbox: any[] = w?.inbox ?? [],
    processed = inbox.filter((x) => x.status === "PROCESSED").length,
    dead = inbox.filter((x) => x.status === "DEAD").length;
  return (
    <>
      <a className="skip" href="#main">
        Skip to gateway
      </a>
      <header>
        <a className="brand" href="#">
          <span className="brandmark">⌁</span>HookGuard
        </a>
        <span className="tagline">
          Authenticate the bytes. Preserve the intent.
        </span>
        <div className="headerRight">
          <span className="environment">
            <i />
            Owned provider fixtures
          </span>
          {user && (
            <button
              className="quiet"
              onClick={() =>
                void run(async () => {
                  await api("/session", undefined, "DELETE");
                  setUser(null);
                  setW(null);
                  setDetail(null);
                  setSelected(null);
                  fixture.current = null;
                })
              }
            >
              Sign out
            </button>
          )}
        </div>
      </header>
      <main id="main">
        <div className="eyebrowLine">
          <span>Sam Divin / Integration security</span>
          <span>02 / Trust stops at the boundary</span>
        </div>
        <section className="hero">
          <div>
            <p className="overline">An event is a claim. Not an instruction.</p>
            <h1>
              Verify first.
              <br />
              Move money never blindly.
            </h1>
            <p className="intro">
              Exact-byte signatures. A bounded replay window. A durable inbox
              that separates “accepted” from “applied”—and makes every recovery
              decision inspectable.
            </p>
          </div>
          <aside>
            <span className="pill">HMAC-SHA256 / ±300 seconds</span>
            <p>
              A provider-scoped gateway with explicit sequencing and a
              dead-letter replay path. Fictitious events only. No live bank rail
              or external account.
            </p>
          </aside>
        </section>
        <div className="notice">
          THE AUTHENTICATION BOUNDARY{" "}
          <span>
            The public hook authenticates original bytes before JSON parsing or
            SQL. The operator fixture signs only synthetic events for this
            gateway. No secret or arbitrary target URL is exposed.
          </span>
        </div>
        {!user ? (
          <section className="loginGrid">
            <div className="panel login">
              <p className="overline">Inspect the gateway</p>
              <h2>
                Trusted operations.
                <br />
                Untrusted delivery.
              </h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void run(async () => {
                    const d = await api("/session", {
                      userId: loginId,
                      password,
                    });
                    setUser(d.user);
                    setW(await api("/workspace"));
                    setBench(await api("/benchmark"));
                  });
                }}
              >
                <label>
                  Demo identity
                  <select
                    value={loginId}
                    onChange={(e) => setLoginId(e.target.value)}
                  >
                    <option value="sam">Sam Divin · operations</option>
                    <option value="ines">Inès Keza · read-only observer</option>
                  </select>
                </label>
                <label>
                  Password
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
                <button className="primary" disabled={busy}>
                  Enter gateway <span>↗</span>
                </button>
              </form>
              <p className="small">
                Operators can send fixed-target signed fixtures, dispatch work
                and replay dead letters. Observers can inspect evidence, never
                alter recovery.
              </p>
            </div>
            <section className="panel dark contract">
              <p className="overline">One receipt. Two distinct guarantees.</p>
              <h2>
                Accepted is durable.
                <br />
                Applied is conditional.
              </h2>
              <ol className="boundaryFlow">
                <li>
                  <b>01 / Authenticate</b>
                  <span>
                    Exact timestamp + original bytes, constant-time digest
                    comparison.
                  </span>
                </li>
                <li>
                  <b>02 / Commit inbox</b>
                  <span>
                    Provider + event ID + payload digest. Return HTTP 202.
                  </span>
                </li>
                <li>
                  <b>03 / Apply asynchronously</b>
                  <span>
                    Ordered, state-checked projection. At most one local effect.
                  </span>
                </li>
                <li>
                  <b>04 / Recover deliberately</b>
                  <span>
                    Bounded retries, immutable attempt evidence and operator
                    replay.
                  </span>
                </li>
              </ol>
            </section>
          </section>
        ) : (
          <>
            <section className="stats" aria-label="Visible inbox summary">
              <div>
                <span className="overline">Durable inbox</span>
                <strong>{String(inbox.length).padStart(2, "0")}</strong>
                <small>Most recent 100 accepted events</small>
              </div>
              <div>
                <span className="overline">Applied effects</span>
                <strong>{String(processed).padStart(2, "0")}</strong>
                <small>Unique provider/event projection</small>
              </div>
              <div>
                <span className="overline">Dead letters</span>
                <strong>{String(dead).padStart(2, "0")}</strong>
                <small>Preserved, not silently discarded</small>
              </div>
              <div>
                <span className="overline">Verifier p99 / local</span>
                <strong>
                  {bench?.executed
                    ? bench.authDecision.forged.p99_ms.toFixed(3)
                    : "—"}
                  <em>ms</em>
                </strong>
                <small>Authentication only; not total HTTP</small>
              </div>
            </section>
            <div className="workspaceHeading">
              <div>
                <span className="overline">
                  {user.name} / {ops ? "Operations desk" : "Read-only observer"}
                </span>
                <h2>The delivery is not the decision.</h2>
              </div>
              <button
                className="quiet"
                disabled={busy}
                onClick={() => void run(load)}
              >
                Refresh snapshot ↻
              </button>
            </div>
            <section className="gateway">
              <aside className="sidebar">
                {ops && w?.simulator && (
                  <section className="panel fixture">
                    <p className="overline">01 / Owned provider fixture</p>
                    <h3>Exercise the boundary.</h3>
                    <label>
                      Provider
                      <select
                        value={provider}
                        onChange={(e) => setProvider(e.target.value)}
                      >
                        <option value="momo-sim">
                          Mobile money · simulation
                        </option>
                        <option value="bank-sim">Bank rail · simulation</option>
                      </select>
                    </label>
                    <label>
                      Provider event ID
                      <input
                        value={eventId}
                        onChange={(e) => setEventId(e.target.value)}
                        maxLength={80}
                      />
                    </label>
                    <label>
                      Transfer reference
                      <input
                        value={reference}
                        onChange={(e) => setReference(e.target.value)}
                        maxLength={80}
                      />
                    </label>
                    <div className="twoFields">
                      <label>
                        Sequence
                        <input
                          type="number"
                          min={1}
                          max={100000}
                          value={sequence}
                          onChange={(e) => setSequence(Number(e.target.value))}
                        />
                      </label>
                      <label>
                        State
                        <select
                          value={state}
                          onChange={(e) => setState(e.target.value)}
                        >
                          <option>FUNDED</option>
                          <option>DISPATCHED</option>
                          <option>SETTLED</option>
                          <option>FAILED</option>
                        </select>
                      </label>
                    </div>
                    <label>
                      Principal · whole RWF
                      <input
                        type="number"
                        min={1}
                        max={1000000000}
                        value={amount}
                        onChange={(e) => setAmount(Number(e.target.value))}
                      />
                    </label>
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() => void run(() => send("VALID"))}
                    >
                      Send valid event ↗
                    </button>
                    <div className="probeButtons">
                      <button
                        className="quiet"
                        disabled={busy}
                        onClick={() => void run(() => send("FORGED"))}
                      >
                        Send forged signature
                      </button>
                      <button
                        className="quiet"
                        disabled={busy}
                        onClick={() => void run(() => send("EXPIRED"))}
                      >
                        Send expired timestamp
                      </button>
                    </div>
                    <button
                      className="quiet"
                      disabled={busy || !fixture.current}
                      onClick={() =>
                        void run(async () => {
                          const status = await sendFixture(fixture.current);
                          setMessage(
                            status === 202
                              ? "Exact duplicate acknowledged; no second inbox row was created."
                              : "Delivery rejected. Even duplicate requests must authenticate inside the current window.",
                          );
                        })
                      }
                    >
                      Repeat exact delivery ↻
                    </button>
                    <p className="small">
                      No real provider keys, recipients or money. The signing
                      fixture is disabled by default in production.
                    </p>
                  </section>
                )}
                <section className="panel dark">
                  <p className="overline">A reproducible failure path</p>
                  <h3>
                    Out of order.
                    <br />
                    Not out of evidence.
                  </h3>
                  <p className="small">
                    Send sequence three before one and two. After bounded
                    retries it becomes a dead letter. Commit its predecessors,
                    then replay the original envelope.
                  </p>
                  {ops && w?.simulator && (
                    <button
                      className="lightButton"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          const ref = "case-" + uuid().slice(0, 12),
                            e = {
                              eventId: "evt-" + uuid(),
                              reference: ref,
                              sequence: 3,
                              state: "SETTLED",
                              amount: 125000,
                              currency: "RWF",
                            };
                          setReference(ref);
                          setEventId(e.eventId);
                          setSequence(3);
                          setState("SETTLED");
                          const f = await signed(e);
                          fixture.current = f;
                          await sendFixture(f);
                          setMessage(
                            "Sequence three accepted durably. Dispatch to inspect its missing-predecessor failure.",
                          );
                        })
                      }
                    >
                      Send out-of-order settlement ↗
                    </button>
                  )}
                </section>
                <section className="panel">
                  <p className="overline">Transport is not truth</p>
                  <h3>{w?.worker.mode}</h3>
                  <p className="small">
                    The SQL inbox is the recovery source. Redis is an execution
                    transport, never the sole record of accepted intent.
                  </p>
                  {ops && (
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await api("/dispatch", {});
                          await load();
                          setMessage(
                            "Committed inbox dispatched. Check event status and attempt evidence for the outcome.",
                          );
                        })
                      }
                    >
                      Dispatch pending events ↗
                    </button>
                  )}
                </section>
              </aside>
              <div className="detailColumn">
                {last && (
                  <section
                    className={
                      "panel delivery " +
                      (last.httpStatus === 401 ? "blocked" : "")
                    }
                    aria-label="Last delivery response"
                  >
                    <div className="split">
                      <p className="overline">Last actual HTTP delivery</p>
                      <strong>HTTP {last.httpStatus}</strong>
                    </div>
                    <div className="responseBody">
                      <code>{JSON.stringify(last.response, null, 2)}</code>
                    </div>
                    <p className="small">
                      {last.authenticationTiming ??
                        "No authentication timing for parser rejection"}
                      . Server authentication decision only; excludes body
                      reception, JSON, storage and network.
                    </p>
                  </section>
                )}
                <section className="panel">
                  <div className="split">
                    <div>
                      <p className="overline">02 / Provider-scoped inbox</p>
                      <h3>Accepted bytes. Preserved intent.</h3>
                    </div>
                    <span className="pill">Auto-refresh / 1.2s</span>
                  </div>
                  {inbox.length === 0 ? (
                    <p className="emptyText">
                      The inbox is empty. Send a valid signed fixture; rejected
                      requests never enter this list.
                    </p>
                  ) : (
                    <div className="inboxList">
                      {inbox.map((e) => (
                        <button
                          key={e.provider + e.event_id}
                          className={
                            "inboxRow " +
                            (selected?.id === e.event_id &&
                            selected?.provider === e.provider
                              ? "active"
                              : "")
                          }
                          onClick={() =>
                            setSelected({
                              provider: e.provider,
                              id: e.event_id,
                            })
                          }
                        >
                          <span>
                            <b>{e.event_id}</b>
                            <small>
                              {e.provider} / {e.payload.reference} / seq{" "}
                              {e.payload.sequence}
                            </small>
                          </span>
                          <span className={"state " + e.status.toLowerCase()}>
                            {e.status}
                          </span>
                          <code>
                            g{e.generation} · {e.attempts} attempts
                          </code>
                        </button>
                      ))}
                    </div>
                  )}
                </section>
                {detail && (
                  <>
                    <section className="panel">
                      <div className="split">
                        <div>
                          <p className="overline">
                            03 / Original signed envelope
                          </p>
                          <h3>One identity. One payload.</h3>
                        </div>
                        <button
                          className="quiet"
                          onClick={() => download(detail)}
                        >
                          Export event evidence ↗
                        </button>
                      </div>
                      <div className="metadata">
                        <span>
                          Provider / event
                          <code>
                            {detail.provider} / {detail.event_id}
                          </code>
                        </span>
                        <span>
                          Received at<b>{stamp(detail.received_at)}</b>
                        </span>
                        <span>
                          Signing key identifier
                          <b>
                            {detail.key_id} · timestamp {detail.signed_at}
                          </b>
                        </span>
                        <span className="fullWidth">
                          SHA-256 of original bytes<code>{detail.digest}</code>
                        </span>
                      </div>
                      <pre className="payload">
                        {JSON.stringify(detail.payload, null, 2)}
                      </pre>
                      {detail.last_error && (
                        <div className="reason">
                          <span className="overline">Processing decision</span>
                          <p>
                            {detail.last_error} · Generation {detail.generation}
                          </p>
                        </div>
                      )}
                      {ops && detail.status === "DEAD" && (
                        <section className="actions">
                          <p className="overline">
                            Explicit recovery / current generation required
                          </p>
                          {w?.simulator && detail.payload.sequence === 3 && (
                            <button
                              className="quiet"
                              disabled={busy}
                              onClick={() =>
                                void run(async () => {
                                  const p = detail.provider,
                                    ref = detail.payload.reference;
                                  for (const [n, s] of [
                                    [1, "FUNDED"],
                                    [2, "DISPATCHED"],
                                  ] as const) {
                                    const e = {
                                        eventId: "pre-" + uuid(),
                                        reference: ref,
                                        sequence: n,
                                        state: s,
                                        amount: detail.payload.amount,
                                        currency: "RWF",
                                      },
                                      f = await signed(e, "VALID", p);
                                    const code = await sendFixture(f);
                                    if (code !== 202)
                                      throw Error("PREDECESSOR_REJECTED");
                                    await api("/dispatch", {});
                                    await waitProcessed(p, e.eventId);
                                  }
                                  setSelected({
                                    provider: p,
                                    id: detail.event_id,
                                  });
                                  setDetail(
