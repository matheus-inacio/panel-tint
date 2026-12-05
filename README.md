# Panel Tint

A GNOME Shell extension that paints the top bar with the colour of the
maximized window below it, and flips the bar text between light and dark so
it stays readable.

- **Event-driven:** no polling. When nothing changes, it does nothing.
- **Cheap sampling:** it captures only a 3 px strip under the panel and picks
  the dominant colour with a weighted 12-bit histogram (a few ms per sample).
- **Per-window cache:** a window's colour is re-checked twice (after 1.5 s and
  4 s, to get past splash screens) and then locked. Switching back to a known
  window reuses the cached colour without taking a new capture.
- **Animation-aware:** it waits for maximize, resize and workspace animations
  to finish before sampling, and skips the parts of the strip that other
  windows cover.
- **Compact bar:** when a maximized window sits against the panel, the bar
  drops its bottom padding so the window sits flush underneath.

Supports **GNOME Shell 51**.

## Install

Requires [`just`](https://github.com/casey/just) and `gnome-extensions`
(part of GNOME Shell).

```sh
git clone https://github.com/matheus-inacio/panel-tint.git
cd panel-tint
just install
```

GNOME Shell keeps extension code loaded for the whole session, so **log out
and back in** after installing or updating.

## Development

| Command            | What it does                                             |
| ------------------ | -------------------------------------------------------- |
| `just pack`        | Build the extension zip into `build/`                    |
| `just install`     | Pack, install and enable                                 |
| `just uninstall`   | Disable and remove the extension                         |
| `just nested`      | Run a nested GNOME Shell (devkit) with the extension     |
| `just nested-debug`| Same, with debug logging enabled                         |
| `just debug-on`    | Enable debug logging at runtime (reloads the extension)  |
| `just debug-off`   | Disable debug logging at runtime                         |
| `just logs`        | Follow GNOME Shell logs for this extension               |

### Layout

```
extension.js          enable / disable entry point
stylesheet.css        foreground, hover and compact-bar styles
lib/
  panelTint.js        ties tracking -> sampling -> painting together; colour cache and resample schedule
  windowTracker.js    compositor signals and the window currently followed
  stacking.js         top maximized window, "has it settled?", occlusion
  sampler.js          captures the strip under the panel
  dominantColor.js    weighted 12-bit histogram -> dominant colour
  painter.js          applies background / foreground / compact classes to the panel
  color.js            luminance, contrast and colour equality helpers
  constants.js        tuning values
  debug.js            opt-in logging and formatters
```

## License

[GPL-3.0-or-later](LICENSE)
