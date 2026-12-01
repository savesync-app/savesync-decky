"""SaveSync Decky backend.

Runs the `savesync` agent (bin/savesync, a static Linux binary) as a background daemon and
talks to its local control API on 127.0.0.1:7284. The agent finds the saves (Steam + Proton,
Eden/Lichii/yuzu-family, Ryujinx, RetroArch, recomps, non-Steam games), syncs them with the
server and keeps watching. Its config lives in ~/.config/savesync, shared with the desktop app.
"""

import asyncio
import hashlib
import io
import json
import os
import ssl
import subprocess
import time
import urllib.error
import urllib.request
import zipfile

import decky  # provided by Decky Loader

API = "http://127.0.0.1:7284"

# Updates come only from the releases of this repository.
RELEASES = os.environ.get(
    "SAVESYNC_DECKY_RELEASES", "https://api.github.com/repos/savesync-app/savesync-decky/releases/latest"
)
DOWNLOADS = os.environ.get(
    "SAVESYNC_DECKY_DOWNLOADS", "https://github.com/savesync-app/savesync-decky/releases/download/"
)
ASSET = "SaveSync-decky.zip"
CHECK_EVERY = 6 * 3600
MAX_ZIP = 200 * 1024 * 1024


def _request(method, path, body=None, timeout=10.0):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(API + path, data=data, method=method)
    if data is not None:
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        try:
            return {"error": json.loads(e.read()).get("error", str(e))}
        except Exception:
            return {"error": str(e)}
    except Exception as e:  # agent not up yet, connection refused, timeout …
        return {"error": str(e)}


# ---- updates ----


def own_version():
    v = getattr(decky, "DECKY_PLUGIN_VERSION", "") or ""
    if not v:
        try:
            with open(os.path.join(decky.DECKY_PLUGIN_DIR, "package.json"), encoding="utf-8") as f:
                v = json.load(f).get("version", "")
        except Exception:
            pass
    return v or "0.0.0"


def version_key(v):
    """'v1.10.2' -> (1, 10, 2). Parts that are not numbers count as 0."""
    parts = [int(p) if p.isdigit() else 0 for p in str(v).strip().lstrip("vV").split("-")[0].split(".")]
    return tuple(parts + [0] * (3 - len(parts)))


def _ssl_context():
    # Decky's Python may not find the system certificates; certifi comes with Decky.
    try:
        import certifi

        return ssl.create_default_context(cafile=certifi.where())
    except Exception:
        return ssl.create_default_context()


def _get(url, timeout, limit=None):
    req = urllib.request.Request(
        url, headers={"User-Agent": f"SaveSync-decky/{own_version()}", "Accept": "application/vnd.github+json"}
    )
    ctx = _ssl_context() if url.startswith("https:") else None
    with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
        data = resp.read(limit + 1) if limit else resp.read()
    if limit and len(data) > limit:
        raise ValueError("the download is too big")
    return data


def latest_release():
    """The newest release: its version, the zip and the zip's SHA-256 as GitHub keeps it."""
    rel = json.loads(_get(RELEASES, 20))
    if rel.get("draft") or rel.get("prerelease"):
        raise ValueError("no release yet")
    asset = next((a for a in rel.get("assets", []) if a.get("name") == ASSET), None)
    if not asset:
        raise ValueError(f"the release has no {ASSET}")
    url = str(asset.get("browser_download_url") or "")
    if not url.startswith(DOWNLOADS):
        raise ValueError("the release links somewhere else")
    digest = (asset.get("digest") or "").lower()
    if not digest.startswith("sha256:") or len(digest) != 71:
        raise ValueError("the release has no checksum")
    return {"version": str(rel["tag_name"]).lstrip("vV"), "url": url, "sha256": digest[7:]}


def verify_zip(data, release):
    """Checks a plugin zip before Decky installs it. Decky removes the old plugin before it checks
    the checksum, so a bad download must never get that far."""
    if hashlib.sha256(data).hexdigest() != release["sha256"]:
        raise ValueError("the checksum does not match")
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        names = set(z.namelist())
        if any(n.startswith("/") or ".." in n.split("/") for n in names):
            raise ValueError("the zip has an unsafe path")
        for need in ("plugin.json", "package.json", "main.py", "dist/index.js", "bin/savesync"):
            if f"SaveSync/{need}" not in names:
                raise ValueError(f"the zip has no {need}")
        plugin = json.loads(z.read("SaveSync/plugin.json"))
        package = json.loads(z.read("SaveSync/package.json"))
    if plugin.get("name") != "SaveSync":
        raise ValueError("it is not the SaveSync plugin")
    if "root" in plugin.get("flags", []):
        raise ValueError("it asks for root rights")
    if version_key(package.get("version", "")) != version_key(release["version"]):
        raise ValueError("its version does not match the release")


def check_update():
    current = own_version()
    info = {"current": current, "latest": None, "available": False, "checked": time.time(), "error": None}
    try:
        latest = latest_release()["version"]
        info.update(latest=latest, available=version_key(latest) > version_key(current))
    except Exception as e:
        info["error"] = str(e)
    return info


def prepare_update():
    """Downloads and checks the update. Returns what Decky needs to install it."""
    rel = latest_release()
    if version_key(rel["version"]) <= version_key(own_version()):
        return {"error": "SaveSync is up to date"}
    verify_zip(_get(rel["url"], 300, MAX_ZIP), rel)
    return rel


class Plugin:
    proc = None
    log = None
    update = None
    update_task = None

    def _start_agent(self):
        if self.proc is not None and self.proc.poll() is None:
            return
        binary = os.path.join(decky.DECKY_PLUGIN_DIR, "bin", "savesync")
        if not os.path.exists(binary):
            decky.logger.error("agent binary missing at %s", binary)
            return
        try:
            os.chmod(binary, 0o755)
        except OSError:
            pass
        env = dict(os.environ)
        env["HOME"] = decky.DECKY_USER_HOME
        env.setdefault("SAVESYNC_LOG", "info")
        # Decky's own environment may point XDG dirs elsewhere; use the user's.
        for key in ("XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME"):
            env.pop(key, None)
        log_path = os.path.join(decky.DECKY_PLUGIN_LOG_DIR, "agent.log")
        # One log at a time, and not forever: above 5 MB the old one becomes agent.log.old.
        if self.log:
            self.log.close()
        try:
            if os.path.getsize(log_path) > 5 * 1024 * 1024:
                os.replace(log_path, log_path + ".old")
        except OSError:
            pass
        self.log = open(log_path, "a", buffering=1)
        self.proc = subprocess.Popen(
            [binary, "daemon"], env=env, stdout=self.log, stderr=self.log, start_new_session=True
        )
        decky.logger.info("SaveSync agent started (pid %s)", self.proc.pid)

    async def _call(self, method, path, body=None, timeout=10.0):
        self._start_agent()  # restarts it if it ever died
        loop = asyncio.get_running_loop()
        return await loop.run_in_executor(None, _request, method, path, body, timeout)

    # ---- methods callable from the frontend ----

    async def status(self):
        return await self._call("GET", "/status")

    async def sync(self, game_id=None):
        body = {"game_id": game_id} if game_id else {}
        return await self._call("POST", "/sync", body, timeout=600.0)

    async def pair(self, server, secret, name="Steam Deck"):
        return await self._call("POST", "/pair", {"server": server, "secret": secret, "name": name}, timeout=30.0)

    async def unpair(self):
        return await self._call("POST", "/unpair", {})

    async def set_paused(self, paused):
        return await self._call("PATCH", "/config", {"paused": bool(paused)})

    async def check_update(self, force=False):
        stale = self.update is None or time.time() - self.update["checked"] > CHECK_EVERY
        if force or stale:
            self.update = await asyncio.get_running_loop().run_in_executor(None, check_update)
        return self.update

    async def prepare_update(self):
        try:
            return await asyncio.get_running_loop().run_in_executor(None, prepare_update)
        except Exception as e:
            decky.logger.warning("update not ready: %s", e)
            return {"error": f"Could not get the update: {e}"}

    async def _check_updates(self):
        await asyncio.sleep(60)
        while True:
            await self.check_update(force=True)
            if self.update.get("available"):
                decky.logger.info("SaveSync %s is available", self.update["latest"])
            await asyncio.sleep(CHECK_EVERY)

    # ---- lifecycle ----

    async def _main(self):
        self._start_agent()
        self.update_task = asyncio.get_running_loop().create_task(self._check_updates())

    async def _unload(self):
        if self.update_task is not None:
            self.update_task.cancel()
        if self.proc is not None and self.proc.poll() is None:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                self.proc.kill()
        if self.log:
            self.log.close()
        decky.logger.info("SaveSync agent stopped")

    async def _uninstall(self):
        pass
