import ImportDocuments from './ImportDocuments';
/**
 * Integrations.
 *
 * v1 is Notion-only and says so. The available integration and the coming-soon
 * ones are now visually distinct by weight rather than only by a badge — they
 * previously used two different surface recipes on the same page and carried
 * identical visual weight. Connection metadata is a definition list with
 * formatted dates rather than four bare paragraphs.
 */
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { ArrowRight, Plug, RefreshCw } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { useAuth } from "@/app/auth/AuthContext";
import { getApiClient, type NotionConnection } from "@/lib/api";
import {
  ensureNotionLoaded,
  getCachedNotionConnection,
  invalidateNotionConnectionCache,
  setCachedNotionConnection,
} from "@/lib/dashboard-cache";
import { useActionFeedback } from "@/app/hooks/useActionFeedback";
import { Pill, SkeletonRows, StatusMessage, Surface, Telemetry } from "@/app/components/primitives";
import { cn } from "@/app/components/ui/utils";
import { PageHeader } from "./PageHeader";

const COMING_SOON = ["Airtable", "Salesforce", "HubSpot"];

export default function IntegrationsPage() {
  const [params]=useSearchParams();
  return params.get('from')==='onboarding' || params.has('notion') ? <LegacyNotion/> : <ImportDocuments/>;
}
function LegacyNotion() {
  const { getAccessToken, session } = useAuth();
  const owner = session?.user.id ?? "local";
  const [params] = useSearchParams();
  const notionStatusParam = params.get("notion");
  const initialCached = notionStatusParam ? undefined : getCachedNotionConnection(owner);
  const action = useActionFeedback();
  const [loadError, setLoadError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [connection, setConnection] = useState<NotionConnection | null>(initialCached?.value ?? null);
  const [loaded, setLoaded] = useState(Boolean(initialCached?.loaded));
  const [syncing, setSyncing] = useState(false);
  const navigate = useNavigate();
  const fromOnboarding = params.get("from") === "onboarding";

  useEffect(() => {
    const force = retry > 0 || Boolean(notionStatusParam);
    if (!force) {
      const cached = getCachedNotionConnection(owner);
      if (cached?.loaded) {
        setConnection(cached.value);
        setLoaded(true);
        return;
      }
    }
    let active = true;
    setLoaded(false);
    setLoadError(false);
    const api = getApiClient(getAccessToken);
    ensureNotionLoaded(owner, api, force)
      .then((next) => {
        if (!active) return;
        setConnection(next);
      })
      .catch(() => {
        if (active) setLoadError(true);
      })
      .finally(() => {
        if (active) setLoaded(true);
      });
    return () => { active = false; };
  }, [getAccessToken, owner, retry, notionStatusParam]);

  async function handleConnect() {
    await action.run("connect", async () => {
      invalidateNotionConnectionCache(owner);
      const { url } = await getApiClient(getAccessToken).notionAuthorize();
      window.location.href = url;
    }, "Could not open the Notion connection. Try again.");
  }

  async function handleResync() {
    setSyncing(true);
    await action.run("sync", async () => {
      const api = getApiClient(getAccessToken);
      await api.notionSync("default");
      const next = await api.getNotionConnection();
      setCachedNotionConnection(owner, next);
      setConnection(next);
    }, "Could not sync Notion. Your connection has been kept; try again.");
    setSyncing(false);
  }

  async function handleDisconnect() {
    await action.run("disconnect", async () => {
      await getApiClient(getAccessToken).deleteNotionConnection();
      setCachedNotionConnection(owner, null);
      setConnection(null);
    }, "Could not disconnect Notion. Try again.");
  }

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Connections"
        title="Integrations"
        description="Orumi reads from the tools you already keep your numbers in, so the overlay always shows current data."
        actions={
          connection && (
            <>
              <Button variant="outline" size="sm" disabled={action.pending !== null} onClick={handleResync}>
                <RefreshCw className={cn("size-3.5", syncing && "animate-spin")} strokeWidth={2} aria-hidden />
                {syncing ? "Syncing…" : "Resync now"}
              </Button>
              <Button variant="ghost" size="sm" disabled={action.pending !== null} onClick={handleDisconnect}>
                Disconnect
              </Button>
            </>
          )
        }
      />

      {action.error && <StatusMessage tone="danger">{action.error}</StatusMessage>}
      {loadError && <StatusMessage tone="danger">Could not check your Notion connection. <button type="button" className="underline" onClick={() => setRetry((n) => n + 1)}>Try again</button></StatusMessage>}
      {!loaded && <SkeletonRows count={1} />}
      {fromOnboarding && (
        <Surface tone="brand" className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm leading-relaxed text-foreground">
            Connect Notion now, or skip — you can always do this later.
          </p>
          <Button variant="outline" size="sm" onClick={() => navigate("/meet")} className="shrink-0">
            Skip to next step
          </Button>
        </Surface>
      )}

      {/* ── Available ── */}
      <section aria-labelledby="available-heading" className="space-y-4">
        <h2 id="available-heading" className="eyebrow">
          Available now
        </h2>

        <Surface className="dashboard-panel overflow-hidden">
          <div className="flex flex-col gap-4 p-6 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-4">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-background">
                <svg viewBox="0 0 24 24" fill="currentColor" className="size-5 text-foreground" aria-hidden>
                  <path d="M4.6 2h14.8c1.4 0 2.6 1.2 2.6 2.6v14.8c0 1.4-1.2 2.6-2.6 2.6H4.6C3.2 22 2 20.8 2 19.4V4.6C2 3.2 3.2 2 4.6 2zm1.6 3.6v12.8h2.3V7.2l5.6 9.2h2.3V5.6h-2.3v9.2L8.5 5.6H6.2z" />
                </svg>
              </span>
              <div>
                <h3 className="text-lg font-semibold tracking-[-0.02em] text-foreground">Notion</h3>
                <p className="mt-1 max-w-[42ch] text-sm leading-relaxed text-muted-foreground">
                  Sync database records and workspace tables so Orumi can infer cards from what
                  you already maintain.
                </p>
              </div>
            </div>

            <div className="shrink-0">
              {connection ? (
                <Pill tone="success">Connected</Pill>
              ) : (
                <Pill>{!loaded ? "Checking…" : loadError ? "Status unavailable" : "Not connected"}</Pill>
              )}
            </div>
          </div>

          {connection && (
            <dl className="grid gap-x-8 gap-y-4 border-t border-border bg-background-sunken/60 px-6 py-5 sm:grid-cols-3">
              <div>
                <dt className="text-xs uppercase tracking-wider text-muted-subtle">Workspace</dt>
                <dd className="mt-1 truncate text-sm text-foreground">
                  {connection.workspaceName}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wider text-muted-subtle">Sources</dt>
                <dd className="mt-1 text-sm text-foreground">
                  {connection.selectedSources.length > 0 ? (
                    connection.selectedSources.join(", ")
                  ) : (
                    <span className="text-muted-subtle">None selected</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wider text-muted-subtle">Last synced</dt>
                <dd className="mt-1">
                  {connection.lastSyncedAt ? (
                    <Telemetry className="text-xs text-foreground">
                      {new Date(connection.lastSyncedAt).toLocaleString(undefined, {
                        day: "numeric",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </Telemetry>
                  ) : (
                    <span className="text-sm text-muted-subtle">Never</span>
                  )}
                </dd>
              </div>
            </dl>
          )}

          {connection?.syncError && (
            <div className="border-t border-border px-6 py-4">
              <StatusMessage tone="danger">{connection.syncError}</StatusMessage>
            </div>
          )}

          {!connection && loaded && !loadError && (
            <div className="border-t border-border px-6 py-5">
              <Button className="dashboard-action" disabled={action.pending !== null} onClick={handleConnect}>
                {action.pending === "connect" ? "Connecting…" : "Connect Notion"}
                <ArrowRight className="size-3.5" strokeWidth={2} aria-hidden />
              </Button>
            </div>
          )}
        </Surface>
      </section>

      {/* ── Coming soon ── */}
      <section aria-labelledby="soon-heading" className="space-y-4">
        <div className="flex items-baseline justify-between gap-4">
          <h2 id="soon-heading" className="eyebrow">
            On the roadmap
          </h2>
          <p className="text-xs text-muted-subtle">Additional sources</p>
        </div>

        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {COMING_SOON.map((name) => (
            <li
              key={name}
             className="flex items-center justify-between gap-3 rounded-card border border-dashed border-border bg-accent/25 px-4 py-4"
            >
              <span className="text-sm text-muted-foreground">{name}</span>
              <Plug className="size-3.5 shrink-0 text-muted-subtle" strokeWidth={1.8} aria-hidden />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
