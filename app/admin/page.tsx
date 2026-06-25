"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AppNav } from "@/src/components/AppNav";
import { MetricBars } from "@/src/components/charts/MetricBars";
import { Sparkline } from "@/src/components/charts/Sparkline";
import type { MetricsSummary } from "@/src/telemetry/aggregate";

type MetricsResponse = MetricsSummary & { rangeLabel: string; generatedAt: string };

const RANGES: Array<{ value: string; label: string }> = [
  { value: "1h", label: "1h" },
  { value: "24h", label: "24h" },
  { value: "7d", label: "7d" },
  { value: "30d", label: "30d" },
  { value: "90d", label: "90d" }
];

const SERIES: Array<{ key: "requests" | "totalTokens" | "costUsd" | "errors"; label: string; color: string }> = [
  { key: "requests", label: "Requests", color: "#3867f4" },
  { key: "totalTokens", label: "LLM tokens", color: "#137a5a" },
  { key: "costUsd", label: "Cost (USD)", color: "#b06a00" },
  { key: "errors", label: "Errors", color: "#b42318" }
];

const usd = (value: number): string => `$${value.toFixed(value < 1 ? 4 : 2)}`;
const num = (value: number): string => value.toLocaleString();
const shortTime = (iso: string): string => (iso ? new Date(iso).toLocaleString() : "—");

function StatCard({ label, value, hint }: { label: string; value: string; hint?: string }): React.ReactElement {
  return (
    <div className="admin-stat">
      <span className="eyebrow">{label}</span>
      <strong>{value}</strong>
      {hint && <small>{hint}</small>}
    </div>
  );
}

export default function AdminPage(): React.ReactElement {
  const [range, setRange] = useState("7d");
  const [data, setData] = useState<MetricsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [series, setSeries] = useState<(typeof SERIES)[number]["key"]>("requests");

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/metrics?range=${range}`, { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) {
        const adminGate = body?.code === "ADMIN_REQUIRED" || body?.code === "ADMIN_NOT_CONFIGURED";
        throw new Error(adminGate ? "ADMIN_GATE" : body?.error ?? "Failed to load metrics.");
      }
      setData(body as MetricsResponse);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Failed to load metrics.");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    void load();
  }, [load]);

  const sparkPoints = useMemo(
    () => (data?.byDay ?? []).map((day) => ({ label: day.date, value: day[series] })),
    [data, series]
  );

  const featureRows = useMemo(() => {
    const rows = data?.byFeature ?? [];
    const max = Math.max(1, ...rows.map((row) => row.requests));
    return rows.slice(0, 10).map((row) => ({
      label: row.feature,
      score: Math.round((row.requests / max) * 100),
      level: row.errors > 0 ? "high" : "low",
      hint: `${num(row.requests)} req · ${num(row.totalTokens)} tok · ${usd(row.costUsd)} · ${row.avgLatencyMs}ms avg${row.errors ? ` · ${row.errors} err` : ""}`
    }));
  }, [data]);

  return (
    <div className="app-shell">
      <AppNav />
      <div className="admin-page">
        <header className="admin-header">
          <div>
            <span className="eyebrow">Maintainer</span>
            <h1>Observability</h1>
            <p className="admin-sub">
              API usage, LLM tokens &amp; cost, geography, features, and errors.
              {data ? ` Updated ${shortTime(data.generatedAt)}.` : ""}
            </p>
          </div>
          <div className="admin-controls">
            <div className="segmented-control">
              {RANGES.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={range === option.value ? "active" : ""}
                  onClick={() => setRange(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
            <button type="button" className="primary-action" onClick={() => void load()} disabled={loading}>
              {loading ? "Loading…" : "Refresh"}
            </button>
          </div>
        </header>

        {error === "ADMIN_GATE" ? (
          <div className="card empty-state">
            <h2>Admin access required</h2>
            <p>
              Set <code>ADMIN_EMAILS</code> (a comma-separated allow-list including your account email) or{" "}
              <code>ADMIN_API_TOKEN</code> in <code>.env.local</code>, then sign in (or send the{" "}
              <code>x-admin-token</code> header) and reload. The dashboard stays disabled until one is set — it is never
              opened automatically.
            </p>
          </div>
        ) : error ? (
          <div className="global-error">
            <span>⚠</span>
            <p>{error}</p>
          </div>
        ) : null}

        {data && !error && (
          <>
            <section className="admin-stats">
              <StatCard label="API requests" value={num(data.totals.requests)} hint={`${data.totals.uniqueSessions} sessions`} />
              <StatCard label="Unique users" value={num(data.totals.uniqueUsers)} hint={`${data.totals.uniqueCountries} countries`} />
              <StatCard label="LLM calls" value={num(data.totals.llmCalls)} hint={`${data.totals.externalCalls} external API calls`} />
              <StatCard label="LLM tokens" value={num(data.totals.totalTokens)} hint={`${num(data.totals.promptTokens)} in / ${num(data.totals.completionTokens)} out`} />
              <StatCard label="Est. cost" value={usd(data.totals.costUsd)} hint="LLM + external (approx.)" />
              <StatCard label="Errors" value={num(data.totals.errors)} hint={`${Math.round(data.totals.errorRate * 100)}% error rate · ${num(data.totals.warnings)} warnings`} />
              <StatCard label="Avg latency" value={`${data.totals.avgLatencyMs} ms`} hint={`p95 ${data.totals.p95LatencyMs} ms`} />
            </section>

            <section className="card">
              <div className="section-heading">
                <h3>Activity over time</h3>
                <div className="segmented-control">
                  {SERIES.map((option) => (
                    <button
                      key={option.key}
                      type="button"
                      className={series === option.key ? "active" : ""}
                      onClick={() => setSeries(option.key)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
              {sparkPoints.length ? (
                <Sparkline
                  points={sparkPoints}
                  color={SERIES.find((option) => option.key === series)?.color}
                  formatValue={(value) => (series === "costUsd" ? usd(value) : num(value))}
                />
              ) : (
                <p>No activity recorded in this window yet.</p>
              )}
            </section>

            <div className="admin-grid">
              <section className="card">
                <h3>Top features</h3>
                {featureRows.length ? <MetricBars rows={featureRows} /> : <p>No feature activity yet.</p>}
              </section>

              <section className="card">
                <h3>By country</h3>
                <table className="admin-table">
                  <thead>
                    <tr><th>Country</th><th>Requests</th><th>Users</th></tr>
                  </thead>
                  <tbody>
                    {data.byCountry.length ? data.byCountry.slice(0, 12).map((row) => (
                      <tr key={row.country}><td>{row.country}</td><td>{num(row.requests)}</td><td>{num(row.users)}</td></tr>
                    )) : <tr><td colSpan={3}>No geography captured.</td></tr>}
                  </tbody>
                </table>
              </section>

              <section className="card">
                <h3>LLM models &amp; cost</h3>
                <table className="admin-table">
                  <thead>
                    <tr><th>Model</th><th>Calls</th><th>Tokens</th><th>Cost</th></tr>
                  </thead>
                  <tbody>
                    {data.byModel.length ? data.byModel.map((row) => (
                      <tr key={`${row.provider}:${row.model}`}>
                        <td><span className="admin-tag">{row.provider}</span> {row.model}</td>
                        <td>{num(row.calls)}</td>
                        <td>{num(row.totalTokens)}</td>
                        <td>{usd(row.costUsd)}</td>
                      </tr>
                    )) : <tr><td colSpan={4}>No LLM calls yet.</td></tr>}
                  </tbody>
                </table>
              </section>

              <section className="card">
                <h3>External APIs</h3>
                <table className="admin-table">
                  <thead>
                    <tr><th>System</th><th>Calls</th><th>Failures</th></tr>
                  </thead>
                  <tbody>
                    {data.byExternal.length ? data.byExternal.map((row) => (
                      <tr key={row.system}>
                        <td>{row.system}</td>
                        <td>{num(row.calls)}</td>
                        <td className={row.failures ? "admin-bad" : ""}>{num(row.failures)}</td>
                      </tr>
                    )) : <tr><td colSpan={3}>No external calls yet.</td></tr>}
                  </tbody>
                </table>
              </section>
            </div>

            <section className="card">
              <h3>Top users</h3>
              <table className="admin-table">
                <thead>
                  <tr><th>User</th><th>Requests</th><th>LLM calls</th><th>Tokens</th><th>Cost</th><th>Errors</th><th>Countries</th><th>Last seen</th></tr>
                </thead>
                <tbody>
                  {data.byUser.length ? data.byUser.slice(0, 25).map((row) => (
                    <tr key={row.userId}>
                      <td title={row.userId}>{row.email ?? row.userId}</td>
                      <td>{num(row.requests)}</td>
                      <td>{num(row.llmCalls)}</td>
                      <td>{num(row.totalTokens)}</td>
                      <td>{usd(row.costUsd)}</td>
                      <td className={row.errors ? "admin-bad" : ""}>{num(row.errors)}</td>
                      <td>{row.countries.join(", ") || "—"}</td>
                      <td>{shortTime(row.lastSeen)}</td>
                    </tr>
                  )) : <tr><td colSpan={8}>No user activity yet.</td></tr>}
                </tbody>
              </table>
            </section>

            <section className="card">
              <div className="section-heading">
                <h3>Recent errors</h3>
                <span className="admin-sub">{data.recentErrors.length} shown</span>
              </div>
              {data.recentErrors.length ? (
                <ul className="admin-errors">
                  {data.recentErrors.map((event) => (
                    <li key={event.id}>
                      <div className="admin-error-head">
                        <span className={`admin-badge ${event.level}`}>{event.level}</span>
                        {event.code && <span className="admin-tag">{event.code}</span>}
                        <span className="admin-error-msg">{event.message}</span>
                        <span className="admin-error-meta">{shortTime(event.ts)}</span>
                      </div>
                      {event.explanation && <p className="admin-error-explain">{event.explanation}</p>}
                      {event.hint && <p className="admin-error-hint">↳ {event.hint}</p>}
                      {event.details && (
                        <div className="admin-error-detail">
                          <span className="admin-error-detail-label">Upstream detail</span>
                          <code>{event.details}</code>
                        </div>
                      )}
                      <div className="admin-error-meta">
                        {event.method} {event.route}
                        {event.feature ? ` · ${event.feature}` : ""}
                        {event.userEmail ? ` · ${event.userEmail}` : ""}
                        {event.country ? ` · ${event.country}` : ""}
                        {typeof event.status === "number" ? ` · HTTP ${event.status}` : ""}
                      </div>
                      {event.context && Object.keys(event.context).length > 0 && (
                        <div className="admin-ctx">
                          {Object.entries(event.context).map(([key, value]) => (
                            <span key={key} className="admin-ctx-item">
                              <b>{key}</b>: {typeof value === "object" ? JSON.stringify(value) : String(value)}
                            </span>
                          ))}
                        </div>
                      )}
                      {event.stack && (
                        <details>
                          <summary>Stack trace</summary>
                          <pre>{event.stack}</pre>
                        </details>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No errors recorded in this window. 🎉</p>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  );
}
