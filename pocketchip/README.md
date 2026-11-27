# Quartermaster for PocketCHIP

## Before you install

- You need a Next Thing Co. PocketCHIP, a micro-USB **data** cable, a short jumper, and a computer running desktop Chrome or Edge.
- **Flashing erases the PocketCHIP’s internal NAND**, including files, settings and logs. Back up anything you want to keep from the existing installation.
- This is a preview. An earlier image booted from internal NAND on a physical PocketCHIP after a USB recovery install. The browser install and the updated touchscreen, UART GPS and Alfa adapter support still need end-to-end hardware checks.

## Install with the web flasher

1. Download the firmware ZIP under **Assets**, then extract it. The extracted folder contains `pocketchip.json`. Open the flasher in Chrome or Edge and select that folder. [Firmware downloads](https://github.com/valleytechsolutions/Quartermaster-PocketCHIP/releases) · [Web flasher](https://valleytechsolutions.github.io/Quartermaster-PocketCHIP/)
2. Shut down the PocketCHIP and unplug micro-USB. With the screen facing you and the keyboard below it, bridge the two rightmost holes in the top breakout row. The last hole is **FEL** and the one beside it is **GROUND**. Reconnect the micro-USB data cable. A blank screen is normal in FEL mode. [PocketCHIP board files](https://github.com/NextThingCo/PocketCHIP-PCB/tree/master/v1_0)
3. Choose **Check FEL connection**. If Windows cannot open the board, run Zadig, choose **Options → List All Devices**, and select the entry with USB ID **1F3A:EFE8**. Confirm the ID before installing **WinUSB**, then retry the connection check. [Zadig](https://zadig.akeo.ie/)
4. Choose **Start RAM installer**. Wait for the PocketCHIP USB serial device, then choose **Check NAND** and select that port. The flasher checks compatibility before enabling a write.
5. Choose **Write filesystem** and confirm the erase. Leave USB connected until the flasher reports **Filesystem verified and saved**. Keep the flasher tab open for the next step.
6. With the jumper still fitted, power the PocketCHIP off and reconnect it in FEL mode. Choose **Install bootloader** and wait for the first-boot password prompt. After setup, shut down from Terminal with `sudo poweroff`, unplug the cable, remove the jumper and power on again to verify it boots from internal NAND.

If the filesystem write times out, power off and re-enter FEL, then start again at **Start RAM installer**. Wait for the saved confirmation before installing the bootloader.

## First boot and updates

The local account is **`pocket`**. Its temporary first-boot password is **`chip`**. At the first boot, enter that password if asked for the current password, then enter and confirm a new password. Linux hides the characters as you type. The launcher opens after the password change and starts automatically on later boots.

Open **Terminal** with **T**. Use the password you chose with `sudo`, including `sudo -i` for a root shell. Builds before this preview used a locked `pocket` account and have no usable local administrator password.

To join Wi-Fi, run `sudo nmtui` in Terminal and choose **Activate a connection**. SSH starts automatically after you change the first-boot password. Run `hostname -I` on the handheld for its network address. From a computer on the same network, run `ssh pocket@<address>` with the address you found and the password you chose. The handheld generates its own SSH host keys. For a root shell over SSH, sign in as `pocket` and run `sudo -i`.

Once online, update Debian packages with the commands below. **Settings → Check for updates** checks for a newer Quartermaster release on GitHub. New preview images are listed on the firmware download page.

```sh
sudo apt update
sudo apt upgrade
```

## Controls

| Control | Action |
| --- | --- |
| D-pad arrows | Move through menus, lists and selections |
| Enter / Esc | Open or confirm / go back |
| Tap a launcher tile | Open the app |
| Swipe on a detail screen | Move the current selection |
| Touch controls at the bottom | Back, horizontal moves, up/down and open |
| Fn + number, minus or equals | F1–F12 |
| Fn + D-pad | Home, End, Page Up and Page Down |
| Fn + letter keys | PocketCHIP’s original symbol layer |
| Short Home/Power press | Return to Quartermaster home |
| Ctrl+Tab | Switch between Quartermaster and an open terminal |
| Ctrl+Q | Quit the foreground application |
| T / D on the launcher | Terminal / USB disk |

Use **Terminal** for a local Bash shell as `pocket`. Type `exit` to close it, or press Home to leave it open in the background. `systemctl poweroff` requests a clean system shutdown from the local session.

Open **USB disk** to copy completed logs to `~/Transfer` or expose that folder as **QMTRANSFER** on a computer. Eject QMTRANSFER on the computer before disconnecting it in Quartermaster. The PocketCHIP and the computer take turns mounting one 64 MiB FAT volume. Live recordings and configuration files remain outside that volume.

## Solder in a GPS receiver

Use a receiver that outputs NMEA over **3.3 V UART**. Shut the handheld down and disconnect USB and the battery before soldering. The labels below are on the top breakout row with the screen facing you. [Next Thing Co. PocketCHIP schematic and board](https://github.com/NextThingCo/PocketCHIP-PCB/tree/master/v1_0)

| GPS breakout | PocketCHIP pad |
| --- | --- |
| TX / TXD | **UART:RX**, the third pad to the left of FEL |
| GND | **GROUND**, next to FEL |
| VCC / VIN | **3 VOLTS** if the breakout is rated to run from 3.3 V and its current draw is within the supply’s limit. Otherwise use a suitable regulated supply with common ground. |
| PPS / TIMEPULSE (optional, 3.3 V) | **SPI:SCK**, immediately to the right of **GPIO 6**. This is R8 **PE1 / EINT15**. |

Leave GPS **RX** disconnected for receive-only NMEA. For a module that needs configuration commands, its RX connects to **UART:TX**. The bootloader can still send serial output on that line. Keep 5 V signals off the UART and PPS pads.

In Quartermaster, leave **Settings → GPS source** on **Auto** or choose **Wired / gpsd**, then look for a fix in **Hardware** with the antenna facing open sky. The UART is `/dev/ttyS0`. [Linux PPS binding](https://github.com/torvalds/linux/blob/v6.12/Documentation/devicetree/bindings/pps/pps-gpio.yaml)

### GPS time

The launcher shows the Linux clock in UTC. With a wired GPS, gpsd supplies the receiver’s UTC date and time to chrony even while offline. If you connect PPS, chrony can use it to align the clock to the start of each second. Before the first sync, the display shows the system’s current estimate.

Use `chronyc sources -v` in Terminal. A `#*` entry marks the selected reference. **NMEA** is serial GPS time and **PPS** is the pulse input aligned to NMEA. Run `sudo ppstest /dev/pps0` to see incoming pulses. You can press **Ctrl+C** to exit that test. [Chrony GPS and PPS configuration](https://chrony-project.org/doc/4.6/chrony.conf.html#refclock)

For clock sync from a USB GPS, add the receiver’s device to the `DEVICES` line in `/etc/default/gpsd` with `sudoedit /etc/default/gpsd`. For a receiver on `/dev/ttyUSB0`, use `DEVICES="/dev/ttyS0 /dev/ttyUSB0"`. The image also has a time source for `/dev/ttyACM0`. Run `sudo systemctl restart gpsd` and use **Auto** or **Wired / gpsd** for position. Selecting a USB port directly in Quartermaster uses it for position and leaves clock sync unconfigured.

## Alfa tri-band USB adapters

The **AWUS036AXM** and **AWUS036AXML** use MediaTek’s MT7921AUN. The preview includes the `mt7921u` kernel module and Debian’s `firmware-mediatek` package. Unplug and reconnect the adapter, then open **Hardware** to check whether it appears. If it keeps disconnecting or reports a power fault, try a powered USB hub. [ALFA AWUS036AXM](https://www.alfa.com.tw/products/awus036axm) · [ALFA AWUS036AXML](https://www.alfa.com.tw/products/awus036axml) · [Debian firmware files](https://packages.debian.org/trixie/all/firmware-mediatek/filelist)

If **v1.2.10-preview.1** shows **No usable bands reported**, check `command -v iw` in Terminal. If it prints nothing, run `sudo ln -s /usr/sbin/iw /usr/local/bin/iw`, then return to **Hardware**. This lets the running launcher find the Wi-Fi utility without reflashing.

If you already have administrator access and the adapter reports missing firmware, run `sudo apt update` and `sudo apt install firmware-mediatek`, then reconnect the adapter. Check the sticker on the adapter for the model if the error persists.

## Build on Linux

The build verifies the official Armbian Community Trixie minimal image `26.11.0-trunk.137` dated November 21, 2026. The PocketCHIP boots from its internal NAND using Linux `6.12.107+deb13-chip` and CHIP U-Boot. The installed image records the exact source and hash in `/etc/quartermaster-image`. [Armbian catalog](https://armbian.com/boards/pocketchip-sd) · [Source and attribution](SOURCES.md)

On an Ubuntu 24.04 build host, install `qemu-user-static`, `binfmt-support`, `u-boot-tools`, `device-tree-compiler`, `rsync`, `cpio`, `make` and a host C compiler. Enable the ARM binfmt handler, then build the verified bundle.

```sh
sudo update-binfmts --enable qemu-arm
sudo bash pocketchip/build-image.sh
```

The output is under `build/pocketchip/`. It includes the original Armbian release metadata, the unpacked-firmware manifest and a checksum file. [Build workflow](../.github/workflows/pocketchip.yml)
