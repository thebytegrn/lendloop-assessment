"use client";
import { SignInButton, UserButton } from "@clerk/nextjs";
import { Authenticated, Unauthenticated, AuthLoading, useQuery, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  Bell,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  CircleHelp,
  Drill,
  Flower2,
  HandHeart,
  Hammer,
  LayoutGrid,
  Leaf,
  ListPlus,
  Package,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  TentTree,
  Users,
  Wrench,
  X,
} from "lucide-react";

const categories = ["Power tools", "Garden", "Hand tools", "Camping", "Cleaning", "Other"] as const;
const conditions = ["Like new", "Good", "Fair"] as const;
type Category = (typeof categories)[number];
type Condition = (typeof conditions)[number];
type Listing = {
  _id: Id<"tools">;
  name: string;
  category: Category;
  condition: Condition;
  description: string;
};
type Tool = Listing & {
  mine: boolean;
  trusted: boolean;
  available: boolean;
  reserved: { start: string; end: string }[];
};
const icons = {
  "Power tools": Drill,
  Garden: Flower2,
  "Hand tools": Hammer,
  Camping: TentTree,
  Cleaning: Sparkles,
  Other: Package,
};
const statusText = {
  pending: "Awaiting approval",
  approved: "Approved",
  declined: "Declined",
  returned: "Returned",
  cancelled: "Cancelled",
};
type Loan = {
  _id: Id<"loans">;
  tool: string;
  counterparty: string;
  start: string;
  end: string;
  status: keyof typeof statusText;
  overdue: boolean;
  activity: { kind: string; state: string; time: number }[];
};
const dateLabel = (s: string) =>
  new Date(s + "T00:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
const day = () => new Date().toISOString().slice(0, 10);
const eventLabel = (kind: string) =>
  ({
    "request.created": "New borrowing request",
    "request.approved": "Request approved",
    "request.declined": "Request declined",
    "request.returned": "Tool returned",
    "request.cancelled": "Request cancelled",
    "loan.overdue": "Overdue reminder",
  })[kind] ?? kind;
function ErrorText({ error }: { error: string }) {
  return error ? (
    <p className="error" role="alert">
      {error}
    </p>
  ) : null;
}
function errText(error: unknown) {
  return error instanceof Error
    ? error.message
        .replace(/\[CONVEX[^\]]*\]/g, "")
        .split("Called by client")[0]
        .replace(/Uncaught ConvexError:\s*/, "")
        .trim()
        .slice(0, 300)
    : "Something went wrong. Try again.";
}
function Logo() {
  return (
    <div className="logo">
      <div className="logo-mark">
        <Wrench size={22} />
        <span className="logo-dot" />
      </div>
      <span>
        Lend<span>Loop</span>
        <small>NEIGHBOURHOOD SHARE</small>
      </span>
    </div>
  );
}
function IconPlate({ category }: { category: Category }) {
  const Icon = icons[category];
  return (
    <div className={"plate plate-" + categories.indexOf(category)}>
      <Icon size={34} strokeWidth={1.6} />
    </div>
  );
}
function Login({ className = "btn" }: { className?: string }) {
  return (
    <SignInButton mode="modal">
      <button className={className}>
        Sign in to lend or borrow <ArrowUpRight size={16} />
      </button>
    </SignInButton>
  );
}
function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="empty">
      <Package size={30} />
      <h3>{title}</h3>
      <p>{body}</p>
    </div>
  );
}
function Hero() {
  return (
    <section className="hero">
      <div>
        <span className="eyebrow">
          <span className="green-dot" /> GOOD THINGS ARE SHARED
        </span>
        <h1>
          Share more.
          <br />
          <em>Buy less.</em>
        </h1>
        <p>
          The tools you need are closer than you think. Borrow from your neighbours, lend what you
          have, and make every tool go further.
        </p>
        <Login />
      </div>
      <div className="hero-art" aria-hidden="true">
        <div className="orbit">
          <span className="bubble one">
            <Drill size={60} />
          </span>
          <span className="bubble two">
            <Hammer size={46} />
          </span>
          <span className="bubble three">
            <Leaf size={45} />
          </span>
          <span className="bubble four">
            <HandHeart size={44} />
          </span>
          <div className="hero-center">
            <Wrench size={72} />
            <span>Pass it on.</span>
          </div>
        </div>
      </div>
    </section>
  );
}
function PublicBoard() {
  const rows = useQuery(api.tools.publicList);
  const [filter, setFilter] = useState<Category | "All">("All");
  return (
    <>
      <Hero />
      <section className="introstrip">
        <span>
          <ShieldCheck size={20} /> Sign in securely
        </span>
        <span>
          <CalendarDays size={20} /> Reserve your dates
        </span>
        <span>
          <Users size={20} /> Lend locally
        </span>
      </section>
      <section className="section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">THE TOOL SHED</span>
            <h2>Available in your community</h2>
            <p>Sign in to see details and make a borrowing request.</p>
          </div>
          <span className="pill">{rows?.length ?? "…"} available</span>
        </div>
        <div className="filters">
          {(["All", ...categories] as const).map((c) => (
            <button
              className={filter === c ? "chip selected" : "chip"}
              key={c}
              onClick={() => setFilter(c)}
            >
              {c}
            </button>
          ))}
        </div>
        {rows === undefined ? (
          <p role="status">Loading tools…</p>
        ) : !rows.filter((r) => filter === "All" || r.category === filter).length ? (
          <Empty
            title="No tools available yet"
            body="Sign in to start sharing with your community."
          />
        ) : (
          <div className="grid">
            {rows
              .filter((r) => filter === "All" || r.category === filter)
              .map((tool, i) => (
                <article className="card" key={i}>
                  <IconPlate category={tool.category} />
                  <span className="label">{tool.category}</span>
                  <h3>{tool.name}</h3>
                  <Login className="btn outline" />
                </article>
              ))}
          </div>
        )}
      </section>
    </>
  );
}
function ListingForm({ existing, onClose }: { existing?: Listing; onClose: () => void }) {
  const create = useMutation(api.tools.create),
    update = useMutation(api.tools.update);
  const [name, setName] = useState(existing?.name ?? ""),
    [category, setCategory] = useState<Category>(existing?.category ?? "Power tools"),
    [condition, setCondition] = useState<Condition>(existing?.condition ?? "Good"),
    [description, setDescription] = useState(existing?.description ?? ""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const args = { name, category, condition, description };
      if (existing) await update({ id: existing._id, ...args });
      else await create(args);
      onClose();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="panel">
      <div className="panel-title">
        <h3>{existing ? "Edit tool" : "List a tool"}</h3>
        <button className="icon-btn" aria-label="Close tool form" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      <form onSubmit={submit}>
        <label>
          Tool name
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            minLength={2}
            maxLength={80}
            required
            placeholder="e.g. Cordless drill"
          />
        </label>
        <div className="form-row">
          <label>
            Category
            <select value={category} onChange={(e) => setCategory(e.target.value as Category)}>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Condition
            <select value={condition} onChange={(e) => setCondition(e.target.value as Condition)}>
              {conditions.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Description
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            minLength={3}
            maxLength={600}
            required
            placeholder="What should a borrower know?"
          />
        </label>
        <ErrorText error={error} />
        <button className="btn" disabled={busy}>
          {busy ? "Saving…" : "Save listing"}
        </button>
      </form>
    </div>
  );
}
function BorrowForm({ tool, onClose }: { tool: Tool; onClose: () => void }) {
  const request = useMutation(api.loans.request);
  const [start, setStart] = useState(day()),
    [end, setEnd] = useState(day()),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await request({ toolId: tool._id, start, end });
      onClose();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="panel">
      <div className="panel-title">
        <div>
          <span className="eyebrow">REQUEST A LOAN</span>
          <h3>{tool.name}</h3>
        </div>
        <button className="icon-btn" aria-label="Close borrowing form" onClick={onClose}>
          <X size={20} />
        </button>
      </div>
      {tool.reserved.length > 0 && (
        <p className="muted">
          Reserved:{" "}
          {tool.reserved.map((r) => dateLabel(r.start) + " – " + dateLabel(r.end)).join(", ")}
        </p>
      )}
      <form onSubmit={submit}>
        <div className="form-row">
          <label>
            From
            <input
              type="date"
              min={day()}
              value={start}
              onChange={(e) => {
                setStart(e.target.value);
                if (end < e.target.value) setEnd(e.target.value);
              }}
              required
            />
          </label>
          <label>
            Until
            <input
              type="date"
              min={start}
              value={end}
              onChange={(e) => setEnd(e.target.value)}
              required
            />
          </label>
        </div>
        <ErrorText error={error} />
        <button className="btn" disabled={busy}>
          {busy ? "Sending…" : "Send request"} <ArrowRight size={16} />
        </button>
      </form>
    </div>
  );
}
function Browse({ onRequest }: { onRequest: (tool: Tool) => void }) {
  const [filter, setFilter] = useState<Category | "All">("All"),
    [search, setSearch] = useState("");
  const tools = useQuery(api.tools.browse, filter === "All" ? {} : { category: filter });
  const rows = tools?.filter((t) =>
    (t.name + " " + t.description).toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <>
      <div className="section-heading">
        <div>
          <span className="eyebrow">THE TOOL SHED</span>
          <h2>Explore tools</h2>
          <p>Find what you need, pick your dates, and request a loan.</p>
        </div>
        <label className="search">
          <Search size={17} />
          <input
            aria-label="Search tools"
            placeholder="Search tools…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
      </div>
      <div className="filters">
        {(["All", ...categories] as const).map((c) => (
          <button
            key={c}
            onClick={() => setFilter(c)}
            className={c === filter ? "chip selected" : "chip"}
          >
            {c}
          </button>
        ))}
      </div>
      {rows === undefined ? (
        <p role="status">Loading tools…</p>
      ) : !rows.length ? (
        <Empty title="No matching tools" body="Try a different category or list the first tool." />
      ) : (
        <div className="grid">
          {rows.map((t) => (
            <article className="card" key={t._id}>
              <IconPlate category={t.category} />
              <div className="card-top">
                <span className="label">{t.category}</span>
                <span className={t.available ? "badge available" : "badge pending"}>
                  {t.available ? "Available" : "On loan / reserved"}
                </span>
              </div>
              <h3>{t.name}</h3>
              <p className="description">{t.description}</p>
              <div className="card-meta">
                <span>{t.condition}</span>
                {t.trusted && (
                  <span className="trusted">
                    <ShieldCheck size={15} /> Trusted lender
                  </span>
                )}
              </div>
              <button disabled={t.mine} className="btn outline" onClick={() => onRequest(t)}>
                {t.mine ? "Your tool" : "Request to borrow"} {!t.mine && <ArrowRight size={16} />}
              </button>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
function MyListings({ edit }: { edit: (t: Listing) => void }) {
  const rows = useQuery(api.tools.mine),
    remove = useMutation(api.tools.remove);
  const [error, setError] = useState(""),
    [confirm, setConfirm] = useState<Id<"tools"> | null>(null);
  async function del(id: Id<"tools">) {
    setError("");
    try {
      await remove({ id });
      setConfirm(null);
    } catch (e) {
      setError(errText(e));
    }
  }
  return (
    <>
      <div className="section-heading">
        <div>
          <span className="eyebrow">YOUR STUFF</span>
          <h2>My listings</h2>
          <p>Keep your tool shed up to date.</p>
        </div>
      </div>
      <ErrorText error={error} />
      {rows === undefined ? (
        <p>Loading…</p>
      ) : !rows.length ? (
        <Empty
          title="You haven't listed any tools"
          body="Use List a tool to share something with neighbours."
        />
      ) : (
        <div className="grid">
          {rows.map((t) => (
            <article className="card" key={t._id}>
              <IconPlate category={t.category} />
              <span className="label">{t.category}</span>
              <h3>{t.name}</h3>
              <p>{t.description}</p>
              <div className="card-meta">{t.condition}</div>
              <div className="actions">
                <button className="btn outline" onClick={() => edit(t)}>
                  Edit
                </button>
                {confirm === t._id ? (
                  <>
                    <button className="btn danger" onClick={() => del(t._id)}>
                      Confirm removal
                    </button>
                    <button className="text-btn" onClick={() => setConfirm(null)}>
                      Cancel
                    </button>
                  </>
                ) : (
                  <button className="text-btn" onClick={() => setConfirm(t._id)}>
                    Remove
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </>
  );
}
function LoanCard({ loan, incoming }: { loan: Loan; incoming: boolean }) {
  const decide = useMutation(api.loans.decide),
    returned = useMutation(api.loans.markReturned),
    cancel = useMutation(api.loans.cancel);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="loan-card">
      <div className="loan-main">
        <div className="mini-tool">
          <Wrench size={22} />
        </div>
        <div>
          <h3>{loan.tool}</h3>
          <p>
            {incoming ? "Borrower" : "Lender"}: {loan.counterparty}
          </p>
          <div className="date">
            <CalendarDays size={15} />
            {dateLabel(loan.start)} – {dateLabel(loan.end)}
          </div>
        </div>
        <span className={"badge " + (loan.overdue ? "overdue" : loan.status)}>
          {loan.overdue ? "Overdue" : statusText[loan.status]}
        </span>
      </div>
      <ErrorText error={error} />
      <div className="actions">
        {loan.status === "pending" && incoming && (
          <>
            <button
              disabled={busy}
              className="btn"
              onClick={() => act(() => decide({ id: loan._id, approve: true }))}
            >
              Approve
            </button>
            <button
              disabled={busy}
              className="btn outline"
              onClick={() => act(() => decide({ id: loan._id, approve: false }))}
            >
              Decline
            </button>
          </>
        )}
        {loan.status === "pending" && !incoming && (
          <button
            className="btn outline"
            disabled={busy}
            onClick={() => act(() => cancel({ id: loan._id }))}
          >
            Cancel request
          </button>
        )}
        {loan.status === "approved" && loan.start <= day() && (
          <button
            disabled={busy}
            className="btn outline"
            onClick={() => act(() => returned({ id: loan._id }))}
          >
            Mark returned
          </button>
        )}
      </div>
      {loan.activity.length > 0 && (
        <details>
          <summary>Recent automation activity</summary>
          <ul>
            {loan.activity.slice(-4).map((a, i) => (
              <li key={i}>
                {eventLabel(a.kind)} · {a.state} · {new Date(a.time).toLocaleDateString()}
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}
function Requests({ incoming }: { incoming: boolean }) {
  const rows = useQuery(incoming ? api.loans.incoming : api.loans.outgoing);
  return (
    <>
      <div className="section-heading">
        <div>
          <span className="eyebrow">BORROW &amp; LEND</span>
          <h2>{incoming ? "Incoming requests" : "My requests"}</h2>
          <p>
            {incoming ? "Review requests from neighbours." : "Track the tools you've requested."}
          </p>
        </div>
      </div>
      {rows === undefined ? (
        <p>Loading requests…</p>
      ) : !rows.length ? (
        <Empty
          title="No requests yet"
          body={
            incoming
              ? "Incoming borrowing requests will appear here."
              : "Browse the tool shed to request a loan."
          }
        />
      ) : (
        <div className="loan-list">
          {rows.map((l) => (
            <LoanCard key={l._id} loan={l} incoming={incoming} />
          ))}
        </div>
      )}
    </>
  );
}
function Notifications() {
  const rows = useQuery(api.automation.notifications);
  return (
    <>
      <div className="section-heading">
        <div>
          <span className="eyebrow">UPDATES</span>
          <h2>Notifications</h2>
          <p>Updates from the LendLoop automation system.</p>
        </div>
      </div>
      {rows === undefined ? (
        <p>Loading notifications…</p>
      ) : !rows.length ? (
        <Empty
          title="You're all caught up"
          body="Borrowing and reminder updates will appear here."
        />
      ) : (
        <div className="loan-list">
          {rows.map((r) => (
            <div key={r.key} className="loan-card">
              <div className="loan-main">
                <div className="mini-tool">
                  <Bell size={20} />
                </div>
                <div>
                  <h3>{eventLabel(r.kind)}</h3>
                  <p>{r.time ? new Date(r.time).toLocaleString() : ""}</p>
                </div>
                <CheckCircle2 size={20} />
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
function AdminPanel() {
  const tools = useQuery(api.tools.adminList),
    loans = useQuery(api.loans.adminLoans),
    failures = useQuery(api.automation.failures);
  const trust = useMutation(api.members.markTrusted),
    remove = useMutation(api.tools.remove),
    retry = useMutation(api.automation.retry);
  const [error, setError] = useState(""),
    [confirm, setConfirm] = useState<Id<"tools"> | null>(null);
  async function act(fn: () => Promise<unknown>) {
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errText(e));
    }
  }
  return (
    <>
      <div className="section-heading">
        <div>
          <span className="eyebrow">ADMINISTRATION</span>
          <h2>Community oversight</h2>
          <p>Moderate listings, review loans and recover failed automations.</p>
        </div>
      </div>
      <ErrorText error={error} />
      <h3>Listings</h3>
      <div className="loan-list">
        {tools?.map((t) => (
          <article className="loan-card" key={t._id}>
            <h3>
              {t.name} · {t.lender}
            </h3>
            <p>
              {t.category} · {t.archived ? "Removed" : "Active"} ·{" "}
              {t.trusted ? "Trusted lender" : "Unverified lender"}
            </p>
            <div className="actions">
              <button
                className="btn outline"
                onClick={() => act(() => trust({ toolId: t._id, trusted: !t.trusted }))}
              >
                {t.trusted ? "Revoke trusted" : "Mark trusted"}
              </button>
              {!t.archived &&
                (confirm === t._id ? (
                  <button
                    className="btn danger"
                    onClick={() =>
                      act(async () => {
                        await remove({ id: t._id });
                        setConfirm(null);
                      })
                    }
                  >
                    Confirm removal
                  </button>
                ) : (
                  <button className="text-btn" onClick={() => setConfirm(t._id)}>
                    Remove
                  </button>
                ))}
            </div>
          </article>
        ))}
      </div>
      <h3>All loans</h3>
      <div className="loan-list">
        {loans?.map((l) => (
          <article className="loan-card" key={l._id}>
            <h3>{l.tool}</h3>
            <p>
              {l.lender} → {l.borrower} · {dateLabel(l.start)} – {dateLabel(l.end)}
            </p>
            <span className={"badge " + l.status}>{statusText[l.status]}</span>
          </article>
        ))}
      </div>
      <h3>Failed deliveries</h3>
      {failures?.length ? (
        <div className="loan-list">
          {failures.map((f) => (
            <article className="loan-card" key={f._id}>
              <p>
                {f.key} · {f.attempts} attempts
              </p>
              <p>{f.lastError}</p>
              <button className="btn outline" onClick={() => act(() => retry({ id: f._id }))}>
                Retry
              </button>
            </article>
          ))}
        </div>
      ) : (
        <p className="muted">No failed deliveries.</p>
      )}
    </>
  );
}
const nav = [
  { id: "browse", name: "Explore", icon: LayoutGrid },
  { id: "listings", name: "My listings", icon: Package },
  { id: "outgoing", name: "My requests", icon: CalendarDays },
  { id: "incoming", name: "Incoming requests", icon: HandHeart },
  { id: "notifications", name: "Notifications", icon: Bell },
] as const;
type Tab = (typeof nav)[number]["id"] | "admin";
function Dashboard() {
  const member = useQuery(api.members.me),
    register = useMutation(api.members.register);
  const [tab, setTab] = useState<Tab>("browse"),
    [listing, setListing] = useState<Listing | true | null>(null),
    [borrow, setBorrow] = useState<Tool | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    void register({}).catch((e) => setError(errText(e)));
  }, [register]);
  const changeTab = (tab: Tab) => {
    setTab(tab);
    setBorrow(null);
    setListing(null);
  };
  return (
    <>
      <div className="dash-head">
        <div>
          <span className="eyebrow">
            <span className="green-dot" /> YOUR NEIGHBOURHOOD
          </span>
          <h1>Hello, {member?.displayName?.split(" ")[0] ?? "neighbour"}.</h1>
          <p>Make sharing part of everyday life.</p>
        </div>
        <button
          className="btn"
          onClick={() => {
            setBorrow(null);
            setListing(true);
          }}
        >
          <Plus size={19} /> List a tool
        </button>
      </div>
      <div className="workspace">
        <aside>
          <nav aria-label="Workspace navigation">
            {nav.map((n) => (
              <button
                key={n.id}
                className={tab === n.id ? "nav active" : "nav"}
                onClick={() => changeTab(n.id)}
              >
                <n.icon size={19} />
                {n.name}
              </button>
            ))}
            {member?.admin && (
              <button
                className={tab === "admin" ? "nav active" : "nav"}
                onClick={() => changeTab("admin")}
              >
                <ShieldCheck size={19} />
                Admin
              </button>
            )}
          </nav>
          <div className="aside-note">
            <Leaf size={25} />
            <h4>Small acts. Big impact.</h4>
            <p>Every shared tool is one less thing to buy.</p>
          </div>
        </aside>
        <section className="workspace-content">
          <ErrorText error={error} />
          {listing && (
            <ListingForm
              key={listing === true ? "new" : listing._id}
              existing={listing === true ? undefined : listing}
              onClose={() => {
                setListing(null);
                setTab("listings");
              }}
            />
          )}
          {borrow && (
            <BorrowForm
              key={borrow._id}
              tool={borrow}
              onClose={() => {
                setBorrow(null);
              }}
            />
          )}
          {tab === "browse" && (
            <Browse
              onRequest={(t) => {
                setBorrow(t);
                setListing(null);
              }}
            />
          )}
          {tab === "listings" && <MyListings edit={(t) => setListing(t)} />}
          {tab === "outgoing" && <Requests incoming={false} />}
          {tab === "incoming" && <Requests incoming />}
          {tab === "notifications" && <Notifications />}
          {tab === "admin" && member?.admin && <AdminPanel />}
        </section>
      </div>
    </>
  );
}
export function LendLoop() {
  return (
    <>
      <header>
        <div className="shell header-inner">
          <Logo />
          <nav aria-label="Account">
            <Unauthenticated>
              <Login className="btn outline" />
            </Unauthenticated>
            <Authenticated>
              <span className="account-label">
                <ShieldCheck size={17} /> Secure workspace
              </span>
              <UserButton />
            </Authenticated>
            <AuthLoading>
              <span className="muted">Connecting…</span>
            </AuthLoading>
          </nav>
        </div>
      </header>
      <main className="shell">
        <AuthLoading>
          <div className="empty">
            <Wrench size={32} />
            <p role="status">Connecting to LendLoop…</p>
          </div>
        </AuthLoading>
        <Unauthenticated>
          <PublicBoard />
        </Unauthenticated>
        <Authenticated>
          <Dashboard />
        </Authenticated>
      </main>
      <footer className="shell footer">
        <Logo />
        <span>Made for neighbours, not landfills.</span>
        <span>
          <CircleHelp size={16} /> Borrow responsibly.
        </span>
      </footer>
    </>
  );
}
