<p align="center">
  <img src="com.narlei.muse.avatar.ulanziPlugin/assets/icons/icon.png" alt="Plugin logo" width="128">
</p>

# Muse Avatar - Ulanzi Deck Plugin

[![Available on Ulanzi Community Store](https://raw.githubusercontent.com/narlei/ulanzicommunitystore/main/docs/badges/ulanzi-community-store.svg)](https://ulanzicommunitystore.narlei.com/plugins/?plugin=narlei/ulanzideck-muse-avatar)

**See Muse think, on a key.**

Your Muse avatar, live on an Ulanzi Deck button. When Muse starts working on a conversation — from your phone, the web or anywhere else — the key switches to the avatar's thinking clip and shows what Muse is doing right now (*processing*, *waiting for an answer*, *replying*). When it is done, the avatar goes back to idle.

> Unofficial and not affiliated with Meta. There is no public API for the avatar, so the plugin reads the Muse website with your own login. A change on their side can break it until the plugin is updated.

## How it works

```
Ulanzi Studio ──ws── plugin/app.js (Ulanzi Studio's own Node)
                        └─ plugin/muse-browser.js ── Google Chrome (hidden, profile used only by the plugin)
                                                        └─ plugin/capture-script.js, inside the Muse page:
                                                             opens the thread Muse is busy with,
                                                             draws the avatar <video> + status caption
                                                             into a 196×196 canvas → button image
```

- Muse only animates the avatar for the conversation open in the page. When a thread gets activity (its row in the thread list jumps to "just now"), the plugin opens it.
- The status caption is the text Muse shows under the avatar, in the language of your Muse account.
- Capture runs only while a key with the action is on screen. Chrome closes a minute after the last key goes away.
- Everything stays on your computer: login, logs and settings live in `~/.muse-avatar-ulanzi`.

## Requirements

- macOS with Ulanzi Studio 2.1.4+
- Google Chrome (or another Chrome/Chromium set in the key's *Chrome* field)
- A Muse account

## Usage

1. Drag **Muse Avatar → Live avatar** onto a key.
2. The key shows **Log in**: press it. A Chrome window opens; sign in to Muse. It closes by itself once your avatar shows up.
3. From then on the key mirrors your avatar. Press it to open Muse in your browser.

Settings (Property Inspector): start URL, frame rate, hidden or visible browser, and the Chrome path.

## Development

Requires Node 20+ for the `make` commands (Ulanzi Studio runs the plugin with its own Node).

```bash
make login       # sign in to Muse in the plugin's Chrome profile
make dev         # capture without Ulanzi Studio; logs [status], [VIDEO], [caption] and thread follows
make install     # symlink the plugin into Ulanzi Studio and restart it
make logs        # follow ~/.muse-avatar-ulanzi/muse-avatar.log
make bump_patch  # bump the version; merging it to main publishes a release
node tools/gen-icons.mjs    # regenerate the plugin icons (after make deps)
node tools/gen-banners.mjs  # regenerate the store art in resources/
```

`make dev ARGS="--visible"` shows the window, `ARGS="--url=https://..."` opens another start page, `ARGS="--chrome=/path"` uses another browser. `make dev` also saves every avatar clip once to `~/.muse-avatar-ulanzi/videos/state-<sha1>.mp4` and the latest frame to `~/.muse-avatar-ulanzi/last-frame.png`.

## License

MIT
