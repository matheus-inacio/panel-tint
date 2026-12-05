uuid := "panel-tint@matheus-inacio.com"
zip := "build" / uuid + ".shell-extension.zip"
debug_flag := "/tmp/panel-tint-debug"

default:
    @just --list

# Build the extension zip into build/
pack:
    mkdir -p build
    gnome-extensions pack --out-dir=build --force --extra-source=lib .

# Pack, install and enable
install: pack
    gnome-extensions install --force {{zip}}
    gnome-extensions enable {{uuid}} || echo "Log out and back in, then run: just install"

# Disable and remove the extension
uninstall:
    -gnome-extensions disable {{uuid}}
    gnome-extensions uninstall {{uuid}}

# Enable debug logging at runtime (reloads extension)
debug-on:
    touch {{debug_flag}}
    -gnome-extensions disable {{uuid}}
    gnome-extensions enable {{uuid}}

# Disable debug logging at runtime (reloads extension)
debug-off:
    rm -f {{debug_flag}}
    -gnome-extensions disable {{uuid}}
    gnome-extensions enable {{uuid}}

# Run a nested GNOME Shell (devkit) with the extension for testing
nested: install
    dbus-run-session gnome-shell --devkit --wayland

# Run a nested GNOME Shell with debug logs enabled
nested-debug: install
    PANEL_TINT_DEBUG=1 dbus-run-session gnome-shell --devkit --wayland

# Follow GNOME Shell logs for this extension
logs:
    journalctl -f -o cat /usr/bin/gnome-shell | grep --line-buffered -i "panel-tint"
