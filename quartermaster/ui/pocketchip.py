"""PocketCHIP's 480×272 display, keyboard and resistive touch controls."""

from collections import deque
from datetime import datetime, timezone
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import time

from . import icons, screens
from .gfx import AMBER, GOLD, GREEN, H, LINE, MUTED, POCKET_COLORS, POCKET_CONTENT, SURFACE, SURFACE_2, TEXT, Canvas, font
from .keys import EVENT, EV_KEY, Key

WIDTH, HEIGHT = 480, 272
BAR = POCKET_CONTENT[1]
CONTROLS = (("Back", "ESC"), ("Left", "LEFT"), ("Up", "UP"), ("Down", "DOWN"),
            ("Right", "RIGHT"), ("Open", "ENTER"))
SPECIAL_KEYS = {"Escape": "ESC", "BackSpace": "BACKSPACE", "Return": "ENTER", "KP_Enter": "ENTER",
                "space": "SPACE", "Prior": "PAGEUP", "Next": "PAGEDOWN"}

def detail_frame(frame):
    canvas = Canvas((WIDTH, HEIGHT), palette=POCKET_COLORS)
    canvas.paste(frame, ((WIDTH - POCKET_CONTENT[0]) // 2, 0))
    canvas.rect((0, BAR, WIDTH, HEIGHT), fill=SURFACE)
    for i, (label, _) in enumerate(CONTROLS):
        x = i * 80
        canvas.rect((x, BAR, x + 79, HEIGHT), fill=SURFACE, outline=LINE)
        canvas.text_center(x + 40, BAR + 10, label, font("bold", 14), TEXT)
    return canvas.image


def tile_bounds(index):
    row, column = divmod(index, 5)
    x, y = 12 + column * 92, 56 + row * 83
    return x, y, x + 87, y + 76


def touch_action(start, end, tiles=()):
    x, y = start
    dx, dy = end[0] - x, end[1] - y
    if max(abs(dx), abs(dy)) >= 24:
        if y >= BAR and not tiles:
            return None
        if abs(dy) >= abs(dx):
            return "UP" if dy > 0 else "DOWN"
        return "LEFT" if dx > 0 else "RIGHT"
    if tiles:
        for index, (key, _, _) in enumerate(tiles):
            left, top, right, bottom = tile_bounds(index)
            if left <= x <= right and top <= y <= bottom:
                return key
    elif BAR <= y < HEIGHT and 0 <= x < WIDTH:
        return CONTROLS[x // (WIDTH // len(CONTROLS))][1]
    return None


class PocketHome(screens.Home):
    COLUMNS = 5
    TILES = screens.Home.TILES[:7] + [("A", "About", "anchor"), ("D", "USB disk", "folder"),
                                      ("T", "Terminal", "chip")]

    def __init__(self, display):
        super().__init__()
        self.display = display

    def render(self, canvas, app):
        pass

    def native(self, app):
        canvas = Canvas((WIDTH, HEIGHT), palette=POCKET_COLORS)
        canvas.rect((0, 0, WIDTH, 43), fill=SURFACE)
        canvas.asset("quartermaster-logo-dark.png", (37, 33), (11, 5))
        canvas.text((58, 6), "QUARTERMASTER", font("display", 22), GOLD)
        canvas.text_right(468, 5, "PocketCHIP", font("monob", 13), MUTED)
        canvas.text_right(468, 23, datetime.now(timezone.utc).strftime("%H:%M UTC"), font("mono", 11), TEXT)
        canvas.line((0, 43, WIDTH, 43), LINE)
        for index, (key, label, icon) in enumerate(self.TILES):
            x, y, right, bottom = tile_bounds(index)
            selected = self.index == index
            color = GOLD if selected else TEXT
            canvas.rect((x, y, right, bottom), fill=SURFACE_2 if selected else SURFACE,
                        outline=GOLD if selected else LINE, radius=7)
            icons.draw(canvas, icon, x + 9, y + 8, 23, color)
            canvas.text_right(right - 8, y + 8, key, font("monob", 11), color if selected else MUTED)
            canvas.text((x + 8, y + 39), label, font("bold", 14), TEXT, width=73)
            detail, tone = {"USB disk": ("Transfer files", MUTED),
                            "Terminal": ("Linux shell", MUTED)}.get(label, ("", MUTED))
            if not detail:
                detail, tone = self.subtitle(label, app)
            canvas.text((x + 8, y + 59), detail, font("ui", 10), tone, width=73)
        canvas.line((12, 222, 467, 222), LINE)
        note = "Tap an app or use the arrow keys and Enter"
        tone = MUTED
        if time.monotonic() < app.toast_until:
            note, tone = app.toast_text, app.toast_color
        elif app.banners():
            note, tone = "Open Recon to view current alerts", AMBER
        canvas.text((12, 239), note, font("ui", 13), tone, width=385)
        battery = app.hw.battery
        if battery:
            canvas.text_right(468, 239, "%d%%" % battery["percent"], font("monob", 13),
                              GREEN if battery["charging"] else MUTED)
        return canvas.image

    def handle(self, key, app):
        if key.name in ("UP", "DOWN"):
            self.index = (self.index + self.COLUMNS) % len(self.TILES)
            return True
        tile = next((i for i, entry in enumerate(self.TILES) if entry[0] == key.name), self.index)
        if key.name in ("D", "T", "ENTER") and tile >= 8:
            self.index = tile
            if tile == 8:
                app.push(Disk())
            else:
                self.display.terminal()
            return True
        return super().handle(key, app)


def disk_active():
    return subprocess.run(["systemctl", "is-active", "--quiet", "quartermaster-usb-disk.service"],
                          check=False).returncode == 0


class Disk(screens.Screen):
    title = "USB DISK"

    def render(self, canvas, app):
        active = disk_active()
        canvas.text((12, 28), "Connected to computer" if active else "Files on this PocketCHIP",
                    font("bold", 17), GOLD)
        message = ("Eject QMTRANSFER on the computer before disconnecting it here." if active else
                   "Copy files into ~/Transfer, or copy completed Quartermaster logs below. Your computer will see QMTRANSFER.")
        for i, line in enumerate(canvas.wrap(message, 292, font("ui", 12))):
            canvas.text((12, 56 + i * 16), line, font("ui", 12), TEXT)
        canvas.text((12, 111), "Enter  " + ("Disconnect disk" if active else "Connect USB disk"), font("bold", 12), GOLD)
        if not active:
            canvas.text((12, 131), "C  Copy saved logs to Transfer", font("bold", 12), TEXT)

    def hints(self, app):
        return [("Esc", "Back"), ("OK", "Toggle disk"), ("C", "Copy logs")]

    def handle(self, key, app):
        if key == "ENTER":
            active = disk_active()
            if active:
                app.confirm("Disconnect USB disk?", "Eject QMTRANSFER on the computer first.",
                            "Disconnect", lambda: self.toggle(app, "stop"))
            else:
                self.toggle(app, "start")
            return True
        if key == "C":
            if disk_active():
                app.toast("Disconnect USB disk first", AMBER)
            else:
                self.copy_logs(app)
            return True
        return super().handle(key, app)

    def toggle(self, app, action):
        try:
            subprocess.run(["sudo", "-n", "/usr/bin/systemctl", action, "quartermaster-usb-disk.service"],
                           check=True, capture_output=True, timeout=25)
        except (OSError, subprocess.SubprocessError):
            app.toast("USB disk could not change mode", AMBER)

    def copy_logs(self, app):
        transfer = Path("/var/lib/quartermaster/transfer")
        if not transfer.is_mount():
            app.toast("The transfer drive is unavailable", AMBER)
            return
        count = 0
        try:
            for entry in app.log_files(refresh=True):
                if entry["active"]:
                    continue
                target = transfer / entry["name"]
                if target.exists():
                    continue
                temporary = None
                try:
                    with tempfile.NamedTemporaryFile(dir=transfer, prefix=".quartermaster-", delete=False) as output:
                        temporary = Path(output.name)
                        with entry["path"].open("rb") as source:
                            shutil.copyfileobj(source, output)
                    temporary.replace(target)
                finally:
                    if temporary:
                        temporary.unlink(missing_ok=True)
                count += 1
        except OSError:
            app.toast("Transfer stopped. %d files copied." % count, AMBER)
            return
        app.toast("%d files copied to Transfer" % count, GREEN)


class PocketDisplay:
    profile, width, height = "pocketchip", WIDTH, HEIGHT

    def __init__(self):
        import tkinter as tk

        self.queue = deque()
        self.app = self.photo = self.shell = self.touch = None
        self.shell_visible = False
        self.control = set()
        self.input_fds = []
        self.home = PocketHome(self)
        self.window = tk.Tk(className="Quartermaster")
        self.window.overrideredirect(True)
        self.window.geometry(f"{WIDTH}x{HEIGHT}+0+0")
        self.frame = tk.Label(self.window, borderwidth=0, highlightthickness=0, cursor="none", bg="#04070a")
        self.frame.pack(fill="both", expand=True)
        self.terminal_frame = tk.Frame(self.window, container=True, bg="#04070a")
        self.window.bind("<KeyPress>", self.keypress)
        self.window.bind("<ButtonPress-1>", self.press)
        self.window.bind("<ButtonRelease-1>", self.release)
        self.window.protocol("WM_DELETE_WINDOW", lambda: self.queue.append(Key("ESC")))
        self.window.focus_force()
        for path in ("/dev/input/pocketchip-keyboard", "/dev/input/pocketchip-home"):
            try:
                fd = os.open(path, os.O_RDONLY | os.O_NONBLOCK)
            except OSError:
                continue
            self.window.createfilehandler(fd, tk.READABLE, self.shortcuts)
            self.input_fds.append(fd)

    def keypress(self, event):
        name = SPECIAL_KEYS.get(event.keysym, event.keysym.upper())
        if event.state & 4 and name in ("TAB", "Q"):
            return
        char = event.char if event.char.isprintable() else ""
        if name in {"LEFT", "RIGHT", "UP", "DOWN", "ESC", "BACKSPACE", "ENTER", "SPACE", "TAB",
                    "PAGEUP", "PAGEDOWN", "HOME", "END", "DELETE"} or char:
            self.queue.append(Key(char.upper() if char and name not in SPECIAL_KEYS.values() else name, char))

    def shortcuts(self, fd, _):
        try:
            events = os.read(fd, EVENT.size * 16)
        except BlockingIOError:
            return
        except OSError:
            events = b""
        if not events:
            self.window.deletefilehandler(fd)
            self.input_fds.remove(fd)
            os.close(fd)
        for _, _, kind, code, value in EVENT.iter_unpack(events):
            if kind != EV_KEY:
                continue
            if code in (29, 97):
                (self.control.add if value else self.control.discard)(code)
            elif value == 1 and self.app:
                if code == 116:
                    self.show_application()
                    self.app.home()
                elif self.control and code == 15 and self.shell:
                    self.show_application() if self.shell_visible else self.terminal()
                elif self.control and code == 16:
                    if self.shell_visible:
                        self.shell.terminate()
                        self.show_application()
                    else:
                        self.app.ask_quit()

    def press(self, event):
        self.touch = event.x, event.y

    def release(self, event):
        if self.touch is None or self.app is None:
            return
        screen = self.app.screen
        tiles = self.home.TILES if screen is self.home else ()
        action = touch_action(self.touch, (event.x, event.y), tiles)
        self.touch = None
        if isinstance(screen, Disk) and action is None and 35 <= event.x < 440:
            logical_y = event.y * H // BAR
            if 108 <= logical_y < 149:
                action = "C" if logical_y >= 129 else "ENTER"
        if action:
            self.queue.append(Key(action))

    def terminal(self):
        self.frame.pack_forget()
        self.terminal_frame.pack(fill="both", expand=True)
        self.terminal_frame.update_idletasks()
        if not self.shell:
            try:
                self.shell = subprocess.Popen(["xterm", "-into", str(self.terminal_frame.winfo_id()),
                                               "-geometry", "79x26+0+0", "-fn", "6x10", "-bw", "0",
                                               "-b", "2", "-bg", "#04070a", "-fg", "#eaf1ed",
                                               "-T", "PocketCHIP Terminal", "-e", "/bin/bash", "-i"])
            except OSError:
                self.show_application()
                self.app.toast("Terminal could not open", AMBER)
                return
        self.shell_visible = True
        self.terminal_frame.focus_set()

    def show_application(self):
        self.shell_visible = False
        self.terminal_frame.pack_forget()
        if not self.frame.winfo_ismapped():
            self.frame.pack(fill="both", expand=True)
        self.window.focus_force()
        self.app.dirty = True

    def show(self, frame):
        if self.shell_visible:
            return
        if self.app and self.app.screen is self.home:
            picture = self.home.native(self.app)
        else:
            picture = detail_frame(frame)
        if self.photo is None:
            from PIL import ImageTk

            self.photo = ImageTk.PhotoImage(picture, master=self.window)
            self.frame.configure(image=self.photo)
        else:
            self.photo.paste(picture)

    def poll(self, timeout):
        if self.shell and self.shell.poll() is not None:
            self.shell = None
            self.show_application()
        self.window.update()
        if not self.queue:
            time.sleep(timeout)
            self.window.update()
        keys = list(self.queue)
        self.queue.clear()
        return keys

    def flush(self):
        self.window.update()
        self.queue.clear()

    def close(self):
        if self.shell:
            self.shell.terminate()
        for fd in self.input_fds:
            self.window.deletefilehandler(fd)
            os.close(fd)
        self.window.destroy()
