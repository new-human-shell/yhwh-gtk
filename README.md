# YHWH GTK

YHWH GTK is the YHWH workspace and shell in a standalone GTK 3 app for Linux.
The native window uses Cinnamon's CJS JavaScript runtime and GObject
Introspection. WebKitGTK displays the shared YHWH HTML, JavaScript, and CSS.
The shell, filesystem, settings, and PTY operations use the same Node backend
as the Electron and Three interfaces.

## Install and open

```sh
make install-desktop           # adds YHWH GTK to the current user's desktop menu
bin/yhwh-gtk README.md          # opens from the terminal
yhwh gtk .                     # from the checkout root
make check                     # checks runtime, build, bridge and installer
```

YHWH GTK needs **CJS**, **GTK 3**, **WebKitGTK 4.1** (WebKitGTK 2.40 or newer),
and the checkout's Node dependencies. GStreamer plugins provide video codecs.
On NixOS, the launcher can find CJS and WebKitGTK in an existing Nix store.
Use `SINAMMON_CJS` or `GI_TYPELIB_PATH` to select a custom installation.
`bin/yhwh-gtk --check-runtime` checks those dependencies without a display.
The title-bar song player streams in the background using `mpv` and `yt-dlp`
on the launcher’s `PATH`.

The menu entry lives in `$XDG_DATA_HOME/applications` (default
`~/.local/share/applications`) and follows this checkout. It opens the
**Default directory** from YHWH's settings. A command-line launch uses the
calling directory or the supplied path. Calling `yhwh open FILE` inside
YHWH GTK's integrated terminal opens the file in that terminal's tab.
Standalone GTK uses the same window controls as El. The command palette's
**Reload app without saving** uses the shared confirmation and session reset.

## Change the shell and its interface

YHWH GTK inherits the launcher environment, sources `~/.rc`, and uses the same
[YHWH prefix and keyboard files](https://github.com/new-human-shell/yhwh-el/blob/master/doc/keys.md) as the desktop app.
For example, create these two files in a workspace to give that directory and
its children a different interface stylesheet.

```text
.yhwh/etc/profile
.yhwh/interface.css
```

```sh
# .yhwh/etc/profile
yhwh_stylesheet=interface.css
```

Use **Settings → Advanced → Reload** after editing the profile or stylesheet.
The same prefix can hold `etc/keys`, Bash startup and completion files, and
folder actions. Executables, shell functions, and aliases from the live shell
are available in the Initial. Shared configuration is separate from local
window and reading state, which lives in `state-sinammon` under the YHWH
configuration directory. Set `SINAMMON_DATA_DIR` to choose another state
directory.

Changes to shared features, styles, and built-in content reach YHWH GTK the
next time it starts. The launcher rebuilds its web bundle from the checkout
when shared inputs change. The Android and iOS build hooks package those same
shared sources during a device build. Installed phones and tablets receive
changes when they install a fresh build. Their Initial runs inside app storage,
with in-app commands, local CSS, and [mobile host capabilities](https://github.com/the-third-mountain/yhwh-adam).

Install with `yhwh install gtk` or `make install PREFIX=~/.global`.
Develop against a local El checkout with `make check YHWH_EL_SOURCE=/path/to/yhwh-el`.
The installed launcher uses `yhwh-el --runtime-root` for the shared renderer
and session backend. With Benammon, YHWH GTK can supply the GTK workspace
inside the Cinnamon session when requested through El's runtime settings.
Use `yhwh gtk --session` to start that X11 session.

YHWH GTK was split from
[the YHWH monorepo](https://github.com/yhwhs-sacred-landfill/yhwh-monolith/tree/e1df310/src/yhwh-sinammon).
