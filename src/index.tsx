// SaveSync for the Steam Deck (Decky Loader).
//
// The Python backend runs the same `savesync` agent as on Linux desktops; this panel shows its
// status, pairs the Deck with the server, and syncs when a game starts and when it closes.
// It also checks for a new version of itself and lets Decky install it.

import { callable, definePlugin, toaster } from "@decky/api";
import {
  ButtonItem,
  DropdownItem,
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
import { LANGUAGES, languageSetting, msg, setLanguage, steamLanguage, t, tn } from "./i18n";

declare const SteamClient: any;

interface UpdateInfo {
  current: string;
  latest: string | null;
  available: boolean;
  error: string | null;
}

interface Prepared {
  version?: string;
  url?: string;
  sha256?: string;
  error?: string;
}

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
const checkUpdate = callable<[force: boolean], UpdateInfo>("check_update");
const prepareUpdate = callable<[], Prepared>("prepare_update");

/** Hands a checked update to Decky. It asks to confirm, checks the SHA-256 again and installs it
 * the same way as a plugin from its store. */
async function installUpdate(): Promise<string | null> {
  const r = await prepareUpdate();
  if (r.error || !r.url || !r.version || !r.sha256) return msg(r.error) || t("The update is not ready.");
  const backend = (window as any).DeckyBackend;
  if (typeof backend?.call !== "function") {
    return t("This Decky version cannot install updates for SaveSync. Update Decky Loader, or install the plugin from the SaveSync app in desktop mode.");
  }
  // 2 = update, in Decky's install types.
  await backend.call("utilities/install_plugin", r.url, "SaveSync", r.version, r.sha256, 2);
  return null;
}

function Updates() {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void checkUpdate(false).then(setInfo);
  }, []);

  if (!info) return null;
  const description = info.available
    ? t("Version {v} is available.", { v: info.latest ?? "" })
    : info.error
      ? t("Could not check for updates: {error}", { error: msg(info.error) })
      : t("Up to date.");

  return (
    <PanelSection title={t("Updates")}>
      <PanelSectionRow>
        <Field label={`SaveSync ${info.current}`} description={description} />
      </PanelSectionRow>
      <PanelSectionRow>
        {info.available ? (
          <ButtonItem
            layout="below"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const error = await installUpdate();
              setBusy(false);
              if (error) toaster.toast({ title: "SaveSync", body: error });
            }}
          >
            {busy ? t("Getting the update…") : t("Update to {v}", { v: info.latest ?? "" })}
          </ButtonItem>
        ) : (
          <ButtonItem
            layout="below"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setInfo(await checkUpdate(true));
              setBusy(false);
            }}
          >
            {busy ? t("Checking…") : t("Check for updates")}
          </ButtonItem>
        )}
      </PanelSectionRow>
    </PanelSection>
  );
}

function stateLabel(state: string): string {
  const labels: Record<string, string> = {
    synced: t("Up to date"),
    uploaded: t("Uploaded"),
    downloaded: t("Downloaded"),
    conflict: t("Conflict resolved"),
    behind: t("Newer save available"),
    empty: t("No save yet"),
    off: t("Off"),
    paused: t("Paused"),
    error: t("Error"),
  };
  return labels[state] ?? state;
}

function timeAgo(ms: number | null): string {
  if (!ms) return t("never");
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 45) return t("just now");
  if (s < 3600) return tn(Math.round(s / 60), "{n} minute ago", "{n} minutes ago");
  if (s < 86400) return tn(Math.round(s / 3600), "{n} hour ago", "{n} hours ago");
  return tn(Math.round(s / 86400), "{n} day ago", "{n} days ago");
}

function toastReport(r: Report | undefined, quietWhenUnchanged: boolean) {
  if (!r) return;
  const changed = r.uploaded + r.downloaded + r.conflicts;
  if (r.errors > 0) {
    toaster.toast({ title: "SaveSync", body: tn(r.errors, "{n} save location failed to sync", "{n} save locations failed to sync") });
  } else if (changed > 0) {
    const parts = [];
    if (r.uploaded) parts.push(tn(r.uploaded, "{n} uploaded", "{n} uploaded"));
    if (r.downloaded) parts.push(tn(r.downloaded, "{n} downloaded", "{n} downloaded"));
    if (r.conflicts) parts.push(tn(r.conflicts, "{n} conflict resolved", "{n} conflicts resolved"));
    toaster.toast({ title: "SaveSync", body: parts.join(" · ") });
  } else if (!quietWhenUnchanged) {
    toaster.toast({ title: "SaveSync", body: t("Everything is up to date") });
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
    if (r.error) setError(msg(r.error));
    else {
      toaster.toast({ title: "SaveSync", body: t("Connected to {server}", { server: r.server_name ?? "" }) });
      onDone();
    }
  };

  return (
    <PanelSection title={t("Connect")}>
      <PanelSectionRow>
        <Field description={t("Address of your SaveSync server, e.g. nas.local, 192.168.1.10 or saves.example.com. Get a pairing code in its web console under Devices → Add device.")} />
      </PanelSectionRow>
      <PanelSectionRow>
        <TextField label={t("Server")} value={server} onChange={(e) => setServer(e.target.value)} />
      </PanelSectionRow>
      <PanelSectionRow>
        <TextField label={t("Pairing code")} value={code} onChange={(e) => setCode(e.target.value)} />
      </PanelSectionRow>
      <PanelSectionRow>
        <TextField label={t("Device name")} value={name} onChange={(e) => setName(e.target.value)} />
      </PanelSectionRow>
      {error && (
        <PanelSectionRow>
          <Field label={t("Could not connect")} description={error} />
        </PanelSectionRow>
      )}
      <PanelSectionRow>
        <ButtonItem layout="below" disabled={busy || !server || !code} onClick={submit}>
          {busy ? t("Connecting…") : t("Connect")}
        </ButtonItem>
      </PanelSectionRow>
    </PanelSection>
  );
}

/** The panel's language: Steam's, or one picked here. */
function Language({ onChange }: { onChange: () => void }) {
  const steam = LANGUAGES.find((l) => l.code === steamLanguage())?.name ?? "English";
  const options = [
    { data: "", label: t("Automatic ({language})", { language: steam }) },
    ...LANGUAGES.map((l) => ({ data: l.code, label: l.name })),
  ];
  return (
    <PanelSection title={t("Language")}>
      <PanelSectionRow>
        <DropdownItem
          label={t("Language")}
          description={t("Automatic follows the language of Steam.")}
          rgOptions={options}
          selectedOption={languageSetting() ?? ""}
          onChange={(o: { data: string }) => {
            setLanguage(o.data || null);
            onChange();
          }}
        />
      </PanelSectionRow>
    </PanelSection>
  );
}

function Content() {
  const [, setLanguageTick] = useState(0);
  const relang = () => setLanguageTick((n) => n + 1);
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
      <>
        <PanelSection title="SaveSync">
          <PanelSectionRow>
            <Field label={t("The sync service is starting…")} description={status.error} />
          </PanelSectionRow>
        </PanelSection>
        <Updates />
        <Language onChange={relang} />
      </>
    );
  }
  if (!status.paired) {
    return (
      <>
        <PairForm onDone={refresh} />
        <Updates />
        <Language onChange={relang} />
      </>
    );
  }

  const busy = syncing || status.phase === "syncing";
  const headline =
    status.phase === "syncing"
      ? (msg(status.progress) || t("Syncing…"))
      : status.phase === "offline"
        ? t("Server not reachable")
        : status.phase === "error"
          ? (msg(status.last_error) || t("Sync failed"))
          : status.paused
            ? t("Paused")
            : t("Synced {when}", { when: timeAgo(status.last_run) });
  const recent = [...status.sources]
    .filter((s) => s.state !== "empty")
    .sort((a, b) => (b.last_sync ?? 0) - (a.last_sync ?? 0))
    .slice(0, 8);

  return (
    <>
      <PanelSection title={status.server_name ?? "SaveSync"}>
        <PanelSectionRow>
          <Field label={headline} description={tn(status.sources.length, "{n} save location on this Deck", "{n} save locations on this Deck")} />
        </PanelSectionRow>
        <PanelSectionRow>
          <ButtonItem
            layout="below"
            disabled={busy}
            onClick={async () => {
              setSyncing(true);
              const r = await syncNow(null);
              setSyncing(false);
              if (r.error) toaster.toast({ title: "SaveSync", body: msg(r.error) });
              else toastReport(r.report, false);
              void refresh();
            }}
          >
            {busy ? t("Syncing…") : t("Sync now")}
          </ButtonItem>
        </PanelSectionRow>
        <PanelSectionRow>
          <ToggleField
            label={t("Pause syncing")}
            checked={status.paused}
            onChange={async (v: boolean) => {
              await setPaused(v);
              void refresh();
            }}
          />
        </PanelSectionRow>
      </PanelSection>
      <PanelSection title={t("Recent")}>
        {recent.length === 0 && (
          <PanelSectionRow>
            <Field description={t("No saves found yet. Play a game and SaveSync picks it up.")} />
          </PanelSectionRow>
        )}
        {recent.map((s) => (
          <PanelSectionRow key={s.id}>
            <Field label={s.title} description={`${s.label} · ${stateLabel(s.state)} · ${timeAgo(s.last_sync)}`} />
          </PanelSectionRow>
        ))}
      </PanelSection>
      <PanelSection title={t("Device")}>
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
            {t("Disconnect")}
          </ButtonItem>
        </PanelSectionRow>
      </PanelSection>
      <Updates />
      <Language onChange={relang} />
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

  // Standby: upload before the Deck sleeps, and get the newest saves when it wakes up. The agent
  // also notices a wake-up by itself and retries until the Wi-Fi is back.
  const power: { unregister: () => void }[] = [];
  try {
    power.push(
      SteamClient.System.RegisterForOnSuspendRequest(() => {
        void syncNow(null).catch(() => {});
      }),
    );
    power.push(
      SteamClient.System.RegisterForOnResumeFromSuspend(() => {
        setTimeout(() => {
          void syncNow(null)
            .then((r) => toastReport(r.report, true))
            .catch(() => {});
        }, 3000);
      }),
    );
  } catch (e) {
    console.warn("SaveSync: standby hooks unavailable", e);
  }

  // Say once when a new version is out. The backend checks a minute after start, then every 6 hours.
  let told: string | null = null;
  const tellAboutUpdate = async () => {
    const info = await checkUpdate(false);
    if (info.available && info.latest !== told) {
      told = info.latest;
      toaster.toast({ title: "SaveSync", body: t("Version {v} is available. Open SaveSync to update.", { v: info.latest ?? "" }) });
    }
  };
  const updateTimer = setInterval(() => void tellAboutUpdate().catch(() => {}), 30 * 60 * 1000);
  setTimeout(() => void tellAboutUpdate().catch(() => {}), 90 * 1000);

  return {
    name: "SaveSync",
    titleView: <div className={staticClasses.Title}>SaveSync</div>,
    content: <Content />,
    icon: <FaSyncAlt />,
    onDismount() {
      registration?.unregister();
      power.forEach((p) => p.unregister());
      clearInterval(updateTimer);
    },
  };
});
