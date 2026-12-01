<p align="center">
  <img width="160" src="res/logo.svg" alt="SaveSync">
</p>

<h1 align="center">SaveSync for Steam Deck</h1>

<h3 align="center">Your saves, on your Deck.</h3>

<p align="center">
  A <a href="https://decky.xyz">Decky Loader</a> plugin for <a href="https://github.com/savesync-app/savesync">SaveSync</a>.<br>
  Syncs Steam, Proton, Switch emulators, RetroArch, recomps and non-Steam games.
</p>

<h5 align="center">
  <a href="#install">Install</a> |
  <a href="#how-to-use">How to use</a> |
  <a href="https://github.com/savesync-app/savesync-decky/issues">Report a bug</a>
</h5>

<p align="center">
  <a href="https://ko-fi.com/felitendo"><img src="https://storage.ko-fi.com/cdn/kofi5.png?v=6" alt="Buy me a coffee on Ko-fi" height="48"></a>
</p>

## Install

You need a [SaveSync server](https://github.com/savesync-app/savesync#install) and
[Decky Loader](https://decky.xyz).

The easy way: install the [SaveSync app](https://github.com/savesync-app/savesync-desktop#install)
in desktop mode and open **Settings → Game Mode → Install**. The app also syncs your saves in
desktop mode.

<details>
<summary>Without the app</summary>

1. Get `SaveSync-decky.zip` from the [releases](https://github.com/savesync-app/savesync-decky/releases).
2. In **Decky → Settings → Developer**, choose **Install plugin from ZIP**.

</details>

## How to use

Open SaveSync in the Quick Access menu. Type the address of your server and a pairing code from
the web console (**Devices → Add device**).

It syncs when a game starts and when it closes, a few seconds after a game saves, and every 15
minutes. Also when the Deck starts, before it goes to sleep and when it wakes up. With no Wi-Fi yet,
it tries again after a few seconds. If you also use the SaveSync app in desktop mode, it shares the
connection.

**Language:** the panel speaks English, German, Spanish, French, Italian and Portuguese (Brazil), in
the language of Steam. Change it under **Language**.

**Updates:** the plugin looks for new versions by itself. When one is out, it tells you once, and
**Update** under **Updates** installs it through Decky. The SaveSync app can update it too.

## Is it safe?

Updates only come from the releases of this project on GitHub, and their SHA-256 is checked
before Decky installs them. The plugin runs as you, not as root.

## More

<details>
<summary>How it works</summary>

The plugin runs the `savesync` agent from [savesync](https://github.com/savesync-app/savesync) in
the background. It keeps its settings in `~/.config/savesync` and its log in Decky's log folder,
`agent.log`.

</details>

<details>
<summary>Build from source</summary>

```bash
scripts/build.sh
```

Needs Docker and Node 22. Gives `build/SaveSync-decky.zip`.

</details>

MIT.
