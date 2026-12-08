"use client";

import { useMemo, useState } from "react";
import { SiteShell } from "@/components/site-shell";
import "./internal.css";

type Status = "open" | "late" | "check";
type Kind = "faculty" | "postdoc";
type Opportunity = {
  id: string; type: Kind; institution: string; country: string; role: string;
  group: string; status: Status; deadline: string | null; deadlineNote: string;
  salary: string; fit: string; score: number; stage: string; why: string;
  next: string; url: string;
};
type Database = {
  version: number; updated: string; nextCheck: string; overview: string;
  note: string; opportunities: Opportunity[];
};
type Package = { v: number; compression: string; iterations: number; salt: string; iv: string; data: string };

const fromBase64 = (value: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(value), character => character.charCodeAt(0));

async function openVault(passcode: string): Promise<Database> {
  const request = await fetch("/internal/opportunities.enc.json", { cache: "no-store" });
  if (!request.ok) throw new Error("The opportunities archive is unavailable.");
  const packet = (await request.json()) as Package;
  if (packet.v !== 2 || packet.compression !== "gzip") throw new Error("Unsupported archive version.");
  const material = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(passcode), "PBKDF2", false, ["deriveKey"]
  );
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: fromBase64(packet.salt), iterations: packet.iterations, hash: "SHA-256" },
    material, { name: "AES-GCM", length: 256 }, false, ["decrypt"]
  );
  const uncompressed = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(packet.iv) }, key, fromBase64(packet.data)
  );
  const expanded = new Blob([uncompressed]).stream().pipeThrough(new DecompressionStream("gzip"));
  return JSON.parse(await new Response(expanded).text()) as Database;
}

const filters = [
  { id: "all", text: "All opportunities" },
  { id: "faculty", text: "Faculty" },
  { id: "postdoc", text: "Postdocs" },
] as const;
const states: Record<Status, { label: string; short: string; desc: string }> = {
  open: { label: "Advertised / currently listed", short: "Listed", desc: "An active employer or recruitment listing was found; hiring is not guaranteed." },
  late: { label: "Priority date passed", short: "Past review", desc: "A priority or listed closing date passed, but final closure is not confirmed." },
  check: { label: "Status needs verification", short: "Check status", desc: "Secondary, conflicting, or older evidence; contact the employer before applying." },
};
const dateDisplay = (v: string) =>
  new Date(v + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const daysUntil = (v: string) => Math.round((Date.parse(v + "T12:00:00Z") - Date.now()) / 86400000);

export default function Internal() {
  const [pin, setPin] = useState("");
  const [database, setDatabase] = useState<Database | null>(null);
  const [unlocking, setUnlocking] = useState(false);
  const [error, setError] = useState("");
  const [kind, setKind] = useState<"all" | Kind>("all");
  const [status, setStatus] = useState<"all" | Status>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"fit" | "deadline">("fit");

  const opportunities = database?.opportunities ?? [];
  const visible = useMemo(() => opportunities.filter(item =>
    (kind === "all" || item.type === kind) &&
    (status === "all" || item.status === status) &&
    [item.institution, item.role, item.group, item.country, item.why].join(" ").toLowerCase().includes(query.toLowerCase())
  ).sort((a, b) => sort === "fit"
    ? b.score - a.score
    : (a.deadline ?? "9999").localeCompare(b.deadline ?? "9999")
  ), [opportunities, kind, status, query, sort]);

  async function unlock(event: React.FormEvent) {
    event.preventDefault();
    if (!/^[0-9]{6}$/.test(pin)) { setError("Enter the six-digit access code."); return; }
    setUnlocking(true);
    setError("");
    try {
      const decoded = await openVault(pin);
      if (!Array.isArray(decoded.opportunities)) throw new Error("Invalid archive.");
      setDatabase(decoded);
      setPin("");
    } catch {
      setError("Incorrect passcode, or the encrypted archive could not be opened.");
    } finally { setUnlocking(false); }
  }

  return (
    <SiteShell active="Internal">
      <meta name="robots" content="noindex,nofollow,noarchive" />
      {!database ? (
        <section className="int-gate">
          <div className="int-gate-icon" aria-hidden="true">✦</div>
          <p className="int-eyebrow">PERSONAL RESEARCH DESK / ACCESS RESTRICTED</p>
          <h1>Internal<span className="int-red">.</span></h1>
          <p className="int-gate-sub">A private-looking workspace for academic opportunities, applications, and career planning. The opportunity archive is encrypted before publication.</p>
          <form onSubmit={unlock} className="int-gate-form">
            <label htmlFor="private-pin">Six-digit passcode</label>
            <div className="int-pin-row">
              <input id="private-pin" type="password" autoComplete="off" inputMode="numeric" pattern="[0-9]*" maxLength={6} placeholder="••••••" value={pin} onChange={event => setPin(event.target.value.replace(/\D/g, "").slice(0, 6))} />
              <button type="submit" disabled={unlocking}>{unlocking ? "Opening…" : "Unlock archive →"}</button>
            </div>
            {error && <p className="int-error" role="alert">{error}</p>}
          </form>
          <p className="int-gate-note">This site uses browser-side encryption, not server authentication. A six-digit PIN provides limited protection against determined attackers. Do not store highly sensitive information here.</p>
        </section>
      ) : (
        <div className="int-desk">
          <div className="int-topline"><span>RESEARCH & CAREER / INTERNAL</span><button type="button" onClick={() => { setDatabase(null); setPin(""); setQuery(""); }}>↗ Lock archive</button></div>
          <header className="int-header">
            <div>
              <p className="int-eyebrow">THE OPPORTUNITY INTELLIGENCE DESK</p>
              <h1>Career <em>pipeline.</em></h1>
              <p>One place for faculty searches, postdoctoral positions, rolling vacancies and opportunities worth revisiting.</p>
            </div>
            <div className="int-aside">
              <span>LAST CHECKED</span><strong>{dateDisplay(database.updated)}</strong>
              <span>NEXT WEEKLY REVIEW</span><strong>{dateDisplay(database.nextCheck)}</strong>
            </div>
          </header>

          <div className="int-stat-grid" aria-label="Opportunity summary">
            <div><small>TRACKED OPPORTUNITIES</small><strong>{opportunities.length.toString().padStart(2, "0")}</strong><span>cumulative shortlist</span></div>
            <div><small>FACULTY SEARCHES</small><strong>{opportunities.filter(x => x.type === "faculty").length.toString().padStart(2, "0")}</strong><span>tenure-track & tenure-line</span></div>
            <div><small>POSTDOC POSITIONS</small><strong>{opportunities.filter(x => x.type === "postdoc").length.toString().padStart(2, "0")}</strong><span>fellowships & research roles</span></div>
            <div><small>CURRENTLY LISTED</small><strong>{opportunities.filter(x => x.status === "open").length.toString().padStart(2, "0")}</strong><span>verification still advised</span></div>
          </div>

          <section className="int-brief">
            <div><span className="int-section-num">01 / STRATEGY</span><h2>Focus this week</h2></div>
            <p>Prioritize <strong>Chalmers’ optical microcavities postdoc</strong> (December 12), <strong>McMaster nano-optical biosensing</strong> (deadline needs confirmation), and <strong>Koç’s experimental physics searches</strong> (December 15). <strong>Dartmouth</strong> remains an interesting January faculty target; <strong>Cornell</strong> has passed its full-consideration date but may still merit an inquiry.</p>
          </section>

          <section className="int-section" aria-labelledby="pipeline-heading">
            <div className="int-heading-row">
              <div><p className="int-section-num">02 / PIPELINE</p><h2 id="pipeline-heading">Opportunities <span className="int-count">{visible.length}</span></h2></div>
              <p className="int-muted">Research-fit ranked · includes earlier leads</p>
            </div>
            <div className="int-filterbar">
              <div className="int-pills" role="group" aria-label="Opportunity type">
                {filters.map(item => <button key={item.id} type="button" className={kind === item.id ? "is-active" : ""} onClick={() => setKind(item.id)}>{item.text}</button>)}
              </div>
              <input aria-label="Search opportunities" placeholder="Search role, institution, method…" value={query} onChange={event => setQuery(event.target.value)} />
              <select aria-label="Filter by status" value={status} onChange={event => setStatus(event.target.value as "all" | Status)}>
                <option value="all">Any recruitment status</option>
                <option value="open">Currently listed</option>
                <option value="late">Past review deadline</option>
                <option value="check">Needs verification</option>
              </select>
              <select aria-label="Sort opportunities" value={sort} onChange={event => setSort(event.target.value as "fit" | "deadline")}>
                <option value="fit">Sort: research fit</option>
                <option value="deadline">Sort: deadline</option>
              </select>
            </div>

            <div className="int-opportunities">
              {visible.length === 0 && <div className="int-empty">No opportunities match these filters.</div>}
              {visible.map((item, index) => {
                const remaining = item.deadline ? daysUntil(item.deadline) : null;
                return <article className="int-job" key={item.id}>
                  <div className="int-job-rank">{String(index + 1).padStart(2, "0")}</div>
                  <div className="int-job-main">
                    <div className="int-chips"><span className={item.type === "faculty" ? "int-chip int-chip-faculty" : "int-chip"}>{item.type === "faculty" ? "FACULTY" : "POSTDOC"}</span><span className={"int-status int-status-" + item.status}>{states[item.status].short}</span>{item.stage === "Newly added" && <span className="int-chip-new">NEWLY IDENTIFIED</span>}</div>
                    <h3>{item.institution}</h3>
                    <p className="int-role">{item.role}</p>
                    <p className="int-meta">{item.group} · {item.country}</p>
                    <p className="int-why">{item.why}</p>
                    <p className="int-next"><strong>Next step</strong> {item.next}</p>
                    <a className="int-apply" href={item.url} target="_blank" rel="noopener noreferrer">View application / source <span aria-hidden="true">↗</span></a>
                  </div>
                  <div className="int-job-side">
                    <span>RESEARCH FIT</span><strong className="int-fit">{item.fit}</strong>
                    <span>DEADLINE / STATUS</span><strong>{item.deadline ? dateDisplay(item.deadline) : "Rolling / unlisted"}</strong>
                    <small>{remaining !== null && remaining >= 0 && remaining <= 10 && item.status === "open" ? remaining + " days remaining · " : ""}{item.deadlineNote}</small>
                    <span>SALARY / SUPPORT</span><strong className="int-salary">{item.salary}</strong>
                  </div>
                </article>;
              })}
            </div>
          </section>

          <section className="int-footer-grid">
            <div><p className="int-section-num">03 / TRACKING METHOD</p><h2>Signal, not noise.</h2><p>{database.overview}</p></div>
            <div className="int-legend">
              {(["open", "late", "check"] as Status[]).map(key => <div key={key}><span className={"int-status int-status-" + key}>{states[key].short}</span><p>{states[key].desc}</p></div>)}
            </div>
          </section>
          <p className="int-disclaimer">{database.note} This site is public hosting with encrypted client-side data, not a fully private application. Do not use the six-digit code to protect sensitive or confidential records.</p>
        </div>
      )}
    </SiteShell>
  );
}
