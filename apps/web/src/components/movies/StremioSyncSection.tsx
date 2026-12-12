import React from "react";
import { Check, Copy, ExternalLink, RefreshCw } from "lucide-react";
import { ToastContext } from "@/app/providers/ToastProvider";
import { UserContext } from "@/app/providers/UserProvider";
import {
  buildStremioInstallUrl,
  buildStremioManifestUrl,
  describeStremioSync,
  requestStremioSync,
} from "@/utils/stremioSync";

/** Settings → Preferences section: Stremio add-on URL + one-tap library sync (signed-in only). */
export const StremioSyncSection: React.FC = () => {
  const user = React.useContext(UserContext);
  const toast = React.useContext(ToastContext);
  const [isSyncing, setIsSyncing] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [status, setStatus] = React.useState<string | null>(null);

  const manifestUrl = React.useMemo(
    () =>
      buildStremioManifestUrl(
        typeof window === "undefined" ? "https://electron.alw.lol" : window.location.origin,
      ),
    [],
  );

  if (!user?.hasAccess || !user.currentUser) {
    return null;
  }

  const notify = (message: string, type: "success" | "error" | "info") => {
    setStatus(message);
    toast?.showToast({ message, type });
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(manifestUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      notify("Couldn't copy. Long-press the URL to copy it.", "error");
    }
  };

  const handleSync = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    setStatus("Syncing your Electron list to Stremio…");
    try {
      const result = await requestStremioSync();
      notify(describeStremioSync(result), "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Stremio sync failed.", "error");
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <section className="settings-menu__section" aria-labelledby="settings-menu-stremio">
      <h3 id="settings-menu-stremio" className="settings-menu__label">Stremio</h3>
      <div className="settings-menu__stremio">
        <label className="settings-menu__stremio-field">
          <span>Add-on URL</span>
          <input
            type="text"
            readOnly
            value={manifestUrl}
            aria-label="Stremio add-on manifest URL"
            onFocus={(event) => event.currentTarget.select()}
          />
        </label>
        <div className="settings-menu__stremio-actions">
          <button type="button" className="settings-menu__opt" onClick={handleCopy}>
            {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
            <span>{copied ? "Copied" : "Copy URL"}</span>
          </button>
          <a className="settings-menu__opt" href={buildStremioInstallUrl(manifestUrl)}>
            <ExternalLink size={12} aria-hidden="true" />
            <span>Install add-on</span>
          </a>
          <button
            type="button"
            className="settings-menu__opt"
            onClick={handleSync}
            disabled={isSyncing}
            aria-busy={isSyncing}
          >
            <RefreshCw size={12} aria-hidden="true" className={isSyncing ? "is-spinning" : undefined} />
            <span>{isSyncing ? "Syncing…" : "Sync Library to Stremio"}</span>
          </button>
        </div>
        {status ? (
          <p className="settings-menu__stremio-status" role="status">
            {status}
          </p>
        ) : null}
      </div>
    </section>
  );
};

export default StremioSyncSection;
