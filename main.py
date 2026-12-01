"""SaveSync Decky backend.

Runs the `savesync` agent (bin/savesync, a static Linux binary) as a background daemon and
talks to its local control API on 127.0.0.1:7284. The agent finds the saves (Steam + Proton,
Eden/Lichii/yuzu-family, Ryujinx, RetroArch, recomps, non-Steam games), syncs them with the
server and keeps watching. Its config lives in ~/.config/savesync, shared with the desktop app.
"""

import asyncio
import json
import os
import subprocess
import urllib.error
import urllib.request

import decky  # provided by Decky Loader

API = "http://127.0.0.1:7284"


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


class Plugin:
    proc = None
    log = None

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

    # ---- lifecycle ----

    async def _main(self):
        self._start_agent()

    async def _unload(self):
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
