import { relaunch } from "@tauri-apps/plugin-process";
import { check, type DownloadEvent, type Update } from "@tauri-apps/plugin-updater";
import { getAppVersion } from "./ipc";

const GITHUB_RELEASES_API =
  "https://api.github.com/repos/laurinscheuber/Klippr/releases/latest";
const FALLBACK_DOWNLOAD_URL = "https://klippr.scheuber.dev";

interface GitHubAsset {
  name: string;
  browser_download_url: string;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  html_url?: string;
  body?: string;
  assets?: GitHubAsset[];
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  downloadUrl: string;
  releaseNotes: string | null;
  /** Present when a signed native `tauri-plugin-updater` artifact (`latest.json`) is available for 1-click install. */
  nativeUpdate: Update | null;
}

function parseSemver(version: string): [number, number, number] {
  const clean = version.trim().replace(/^v/i, "").split("-")[0] ?? "0.0.0";
  const parts = clean.split(".").map((n) => Number.parseInt(n, 10) || 0);
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

function isNewerVersion(latest: string, current: string): boolean {
  const [lMaj, lMin, lPat] = parseSemver(latest);
  const [cMaj, cMin, cPat] = parseSemver(current);
  if (lMaj !== cMaj) return lMaj > cMaj;
  if (lMin !== cMin) return lMin > cMin;
  return lPat > cPat;
}

function formatVersionTag(version: string): string {
  const clean = version.trim();
  return clean.startsWith("v") ? clean : `v${clean}`;
}

function pickPlatformDownloadUrl(release: GitHubReleaseResponse): string {
  const assets = release.assets ?? [];
  const platform =
    typeof navigator !== "undefined" ? navigator.platform.toUpperCase() : "";
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const isMac = platform.includes("MAC") || /Macintosh/i.test(ua);
  const isWin = platform.includes("WIN") || /Windows/i.test(ua);

  if (isMac) {
    const armDmg = assets.find((a) => /aarch64\.dmg$/i.test(a.name));
    if (armDmg) return armDmg.browser_download_url;
    const anyDmg = assets.find((a) => /\.dmg$/i.test(a.name));
    if (anyDmg) return anyDmg.browser_download_url;
  }

  if (isWin) {
    const exe = assets.find((a) => /setup\.exe$/i.test(a.name));
    if (exe) return exe.browser_download_url;
    const msi = assets.find((a) => /\.msi$/i.test(a.name));
    if (msi) return msi.browser_download_url;
  }

  return release.html_url || FALLBACK_DOWNLOAD_URL;
}

/**
 * Checks for updates using Tauri's signed native updater (`latest.json`) first,
 * falling back seamlessly to GitHub Releases metadata when `latest.json` isn't present.
 */
export async function checkForLatestRelease(): Promise<UpdateCheckResult> {
  const currentVersion = await getAppVersion();

  // 1. Prefer native signed 1-click updater (`tauri-plugin-updater`).
  try {
    const native = await check();
    if (native) {
      return {
        currentVersion,
        latestVersion: formatVersionTag(native.version),
        updateAvailable: true,
        downloadUrl: `https://github.com/laurinscheuber/Klippr/releases/tag/${formatVersionTag(native.version)}`,
        releaseNotes: native.body?.trim() || null,
        nativeUpdate: native,
      };
    }
  } catch (err) {
    // Expected when `latest.json` isn't published yet on GitHub Releases; fall back cleanly.
    console.info("[klippr] native updater endpoint unavailable, falling back to GitHub Releases API:", err);
  }

  // 2. Fallback: GitHub Releases latest API check.
  const response = await fetch(GITHUB_RELEASES_API, {
    headers: { Accept: "application/vnd.github+json" },
  });

  if (!response.ok) {
    throw new Error(`GitHub API returned HTTP ${response.status}`);
  }

  const release = (await response.json()) as GitHubReleaseResponse;
  const latestTag = release.tag_name || `v${currentVersion}`;
  const updateAvailable = isNewerVersion(latestTag, currentVersion);
  const downloadUrl = pickPlatformDownloadUrl(release);

  return {
    currentVersion,
    latestVersion: latestTag,
    updateAvailable,
    downloadUrl,
    releaseNotes: release.body?.trim() || null,
    nativeUpdate: null,
  };
}

/**
 * Downloads, cryptographically verifies, installs the signed update in-place,
 * and relaunches Klippr automatically.
 */
export async function installNativeUpdate(
  update: Update,
  onProgress: (percent: number | null, stage: "downloading" | "installing") => void,
): Promise<void> {
  let downloaded = 0;
  let total = 0;

  onProgress(0, "downloading");

  await update.downloadAndInstall((event: DownloadEvent) => {
    switch (event.event) {
      case "Started":
        total = event.data.contentLength ?? 0;
        downloaded = 0;
        onProgress(total > 0 ? 0 : null, "downloading");
        break;
      case "Progress":
        downloaded += event.data.chunkLength;
        if (total > 0) {
          const pct = Math.min(99, Math.round((downloaded / total) * 100));
          onProgress(pct, "downloading");
        } else {
          onProgress(null, "downloading");
        }
        break;
      case "Finished":
        onProgress(100, "installing");
        break;
    }
  });

  onProgress(100, "installing");
  await relaunch();
}
