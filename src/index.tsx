// SaveSync for the Steam Deck (Decky Loader).
//
// The Python backend runs the same `savesync` agent as on Linux desktops; this panel shows its
// status, pairs the Deck with the server, and syncs when a game starts and when it closes.

import { callable, definePlugin, toaster } from "@decky/api";
import {
  ButtonItem,
  Field,
  PanelSection,
  PanelSectionRow,
  Spinner,
  TextField,
  ToggleField,
  staticClasses,
} from "@decky/ui";
import { useEffect, useState } from "react";
import { FaSyncAlt } from "react-icons/fa";

declare const SteamClient: any;

type Phase = "idle" | "syncing" | "offline" | "unpaired" | "paused" | "error";

interface SourceStatus {
  id: string;
  title: string;
  label: string;
  state: string;
  last_sync: number | null;
  message: string | null;
}

interface Status {
  error?: string;
  phase: Phase;
  paired: boolean;
  paused: boolean;
  server_url: string | null;
  server_name: string | null;
  device_name: string;
  last_run: number | null;
  last_error: string | null;
  progress: string | null;
  sources: SourceStatus[];
}

interface Report {
  uploaded: number;
  downloaded: number;
  conflicts: number;
  errors: number;
}

const getStatus = callable<[], Status>("status");
const syncNow = callable<[gameId: string | null], { report?: Report; error?: string }>("sync");
const pair = callable<[server: string, secret: string, name: string], { server_name?: string; error?: string }>("pair");
const setPaused = callable<[paused: boolean], { error?: string }>("set_paused");
const unpair = callable<[], { error?: string }>("unpair");

const STATE_LABEL: Record<string, string> = {
  synced: "Up to date",
  uploaded: "Uploaded",
  downloaded: "Downloaded",
  conflict: "Conflict resolved",
  behind: "Newer save available",
  empty: "No save yet",
  off: "Off",
  paused: "Paused",
  error: "Error",
};

function timeAgo(ms: number | null): string {
  if (!ms) return "never";
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

function toastReport(r: Report | undefined, quietWhenUnchanged: boolean) {
  if (!r) return;
  const changed = r.uploaded + r.downloaded + r.conflicts;
  if (r.errors > 0) {
    toaster.toast({ title: "SaveSync", body: `${r.errors} save location(s) failed to sync` });
  } else if (changed > 0) {
    const parts = [];
    if (r.uploaded) parts.push(`${r.uploaded} uploaded`);
    if (r.downloaded) parts.push(`${r.downloaded} downloaded`);
    if (r.conflicts) parts.push(`${r.conflicts} conflict(s) resolved`);
    toaster.toast({ title: "SaveSync", body: parts.join(" · ") });
  } else if (!quietWhenUnchanged) {
    toaster.toast({ title: "SaveSync", body: "Everything is up to date" });
  }
}

function PairForm({ onDone }: { onDone: () => void }) {
  const [server, setServer] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("Steam Deck");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    const r = await pair(server, code, name);
    setBusy(false);
    if (r.error) setError(r.error);
    else {
      toaster.toast({ title: "SaveSync", body: `Connected to ${r.server_name}` });
      onDone();
    }
  };

  return (
    <PanelSection title="Connect">
      <PanelSectionRow>
        <Field description="Address of your SaveSync server, e.g. nas.local or 192.168.1.10. Get a pairing code in its web console under Devices → Add device." />
      </PanelSectionRow>
      <PanelSectionRow>
        <TextField label="Server" value={server} onChange={(e) => setServer(e.target.value)} />
      </PanelSectionRow>
      <PanelSectionRow>
        <TextField label="Pairing code" value={code} onChange={(e) => setCode(e.target.value)} />
      </PanelSectionRow>
      <PanelSectionRow>
        <TextField label="Device name" value={name} onChange={(e) => setName(e.target.value)} />
      </PanelSectionRow>
      {error && (
        <PanelSectionRow>
          <Field label="Could not connect" description={error} />
        </PanelSectionRow>
      )}
      <PanelSectionRow>
        <ButtonItem layout="below" disabled={busy || !server || !code} onClick={submit}>
          {busy ? "Connecting…" : "Connect"}
        </ButtonItem>
      </PanelSectionRow>
    </PanelSection>
  );
}

function Content() {
  const [status, setStatus] = useState<Status | null>(null);
  const [syncing, setSyncing] = useState(false);

  const refresh = async () => {
    try {
      setStatus(await getStatus());
    } catch (e) {
      setStatus({ error: String(e) } as Status);
    }
  };

  useEffect(() => {
    void refresh();
    const t = setInterval(refresh, 2500);
    return () => clearInterval(t);
  }, []);

  if (!status) {
    return (
      <PanelSection>
        <PanelSectionRow>
          <Spinner />
        </PanelSectionRow>
      </PanelSection>
    );
  }
  if (status.error) {
    return (
      <PanelSection title="SaveSync">
        <PanelSectionRow>
          <Field label="The sync service is starting…" description={status.error} />
        </PanelSectionRow>
      </PanelSection>
    );
  }
  if (!status.paired) return <PairForm onDone={refresh} />;

  const busy = syncing || status.phase === "syncing";
  const headline =
    status.phase === "syncing"
      ? status.progress ?? "Syncing…"
      : status.phase === "offline"
        ? "Server not reachable"
        : status.phase === "error"
          ? status.last_error ?? "Sync failed"
          : status.paused
            ? "Paused"
            : `Synced ${timeAgo(status.last_run)}`;
  const recent = [...status.sources]
    .filter((s) => s.state !== "empty")
    .sort((a, b) => (b.last_sync ?? 0) - (a.last_sync ?? 0))
    .slice(0, 8);

  return (
    <>
      <PanelSection title={status.server_name ?? "SaveSync"}>
        <PanelSectionRow>
          <Field label={headline} description={`${status.sources.length} save locations on this Deck`} />
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem
            layout="below"
            disabled={busy}
            onClick={async () => {
              setSyncing(true);
              const r = await syncNow(null);
              setSyncing(false);
              if (r.error) toaster.toast({ title: "SaveSync", body: r.error });
              else toastReport(r.report, false);
              void refresh();
            }}
          >
            {busy ? "Syncing…" : "Sync now"}
          </ButtonItem>
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label="Pause syncing"
            checked={status.paused}
            onChange={async (v: boolean) => {
              await setPaused(v);
              void refresh();
            }}
          />
        </PanelSectionRow>
      </PanelSection>
      <PanelSection title="Recent">
        {recent.length === 0 && (
          <PanelSectionRow>
            <Field description="No saves found yet. Play a game and SaveSync picks it up." />
          </PanelSectionRow>
        )}
        {recent.map((s) => (
          <PanelSectionRow key={s.id}>
            <Field label={s.title} description={`${s.label} · ${STATE_LABEL[s.state] ?? s.state} · ${timeAgo(s.last_sync)}`} />
          </PanelSectionRow>
        ))}
      </PanelSection>
      <PanelSection title="Device">
        <PanelSectionRow>
          <Field label={status.device_name} description={status.server_url ?? ""} />
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem
            layout="below"
            onClick={async () => {
              await unpair();
              void refresh();
            }}
          >
            Disconnect
          </ButtonItem>
        </PanelSectionRow>
      </PanelSection>
    </>
  );
}

export default definePlugin(() => {
  // Sync when a game starts (to get the newest save) and when it exits (to upload it).
  let registration: { unregister: () => void } | null = null;
  try {
    registration = SteamClient.GameSessions.RegisterForAppLifetimeNotifications(
      async (update: { unAppID: number; bRunning: boolean }) => {
        const r = await syncNow(null);
        if (!update.bRunning) toastReport(r.report, true);
      },
    );
  } catch (e) {
    console.warn("SaveSync: game lifecycle hooks unavailable", e);
  }

  return {
    name: "SaveSync",
    titleView: <div className={staticClasses.Title}>SaveSync</div>,
    content: <Content />,
    icon: <FaSyncAlt />,
    onDismount() {
      registration?.unregister();
    },
  };
});
