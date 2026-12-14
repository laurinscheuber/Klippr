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
  assets?: GitHubAsset[];
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  downloadUrl: string;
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

export async function checkForLatestRelease(): Promise<UpdateCheckResult> {
  const currentVersion = await getAppVersion();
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
  };
}
