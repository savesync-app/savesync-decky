<p align="center">
  <img src="assets/logo.svg" width="88" alt="">
</p>

<h1 align="center">SaveSync for Steam Deck</h1>

<p align="center">
  Decky-Loader-Plugin für <a href="https://github.com/savesync-app/savesync">SaveSync</a>:
  Cloud-Saves mit Versionsverlauf für alle Spiele auf deinem Deck.
</p>

---

Das Plugin startet den `savesync`-Agent im Hintergrund. Er findet die Saves auf deinem Deck (Steam und Proton,
Eden, Lichii und die anderen yuzu-Forks, Ryujinx, RetroArch, Recomps, Nicht-Steam-Spiele) und hält sie mit deinem
SaveSync-Server synchron.

## Installation

1. Den [SaveSync-Server](https://github.com/savesync-app/savesync#1-server-starten) per Docker Compose starten.
2. [Decky Loader](https://decky.xyz) installieren.
3. `SaveSync-decky.zip` aus den [Releases](https://github.com/savesync-app/savesync-decky/releases) laden und über
   **Decky → Einstellungen → Entwickler → Plugin aus ZIP installieren** einspielen.
4. Plugin im Schnellzugriffsmenü öffnen → Serveradresse und Pairing-Code aus der Web-Konsole
   (**Devices → Add device**) eingeben.

## Was das Plugin macht

- Synct, wenn ein Spiel startet und wenn es beendet wird, ein paar Sekunden nachdem ein Save geschrieben wurde und
  alle 15 Minuten.
- Zeigt im Schnellzugriffsmenü den Status, die zuletzt gesyncten Spiele und einen „Sync now“-Knopf.
- Teilt die Konfiguration mit der [Desktop-App](https://github.com/savesync-app/savesync-desktop) und dem CLI-Agent:
  `~/.config/savesync/config.toml`. Einmal verbinden reicht.
- Agent-Log: Decky-Plugin-Logordner, Datei `agent.log`.

## Bauen

```bash
scripts/build.sh        # → build/SaveSync-decky.zip
```

Das Skript baut den Agent als statisches Linux-Binary per Docker aus dem
[Server-Repo](https://github.com/savesync-app/savesync), dann die Plugin-Oberfläche, und packt alles in eine ZIP.
Liegt das Server-Repo als `../savesync` daneben, nimmt es deinen lokalen Stand, sonst klont es `main`.
Mit `SAVESYNC_SRC=<pfad>` oder `SAVESYNC_REF=<tag>` wählst du die Quelle selbst.

Voraussetzungen: Docker (mit Buildx) und Node 22.

MIT-Lizenz.
