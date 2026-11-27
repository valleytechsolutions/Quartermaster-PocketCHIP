# Quartermaster for PocketCHIP

## Build and hardware status

The source build verifies the official Armbian Community Trixie minimal image, release `26.11.0-trunk.137` dated November 21, 2026. It replaces the SD/MMC storage kernel and boot path with the CHIP NAND stack, currently Linux `6.12.107+deb13-chip` and CHIP U-Boot. The image uses the PocketCHIP display, resistive touch, keyboard and backlight device tree. The build records its exact base in `/etc/quartermaster-image`. [Armbian catalog](https://armbian.com/boards/pocketchip-sd) · [Source and attribution](SOURCES.md)

This is a hardware test build. Booting from NAND, touch calibration, key combinations, terminal focus, USB transfer and power behavior need verification on a physical PocketCHIP. Save anything you want to keep from the factory system before beginning.

## Enter FEL and install

1. Download the **pocketchip-nand-candidate** artifact from a successful firmware build and extract it. The folder should contain `pocketchip.json` and the binary payload files. [Firmware builds](https://github.com/valleytechsolutions/Quartermaster-PocketCHIP/actions/workflows/pocketchip.yml)
2. Shut down and disconnect micro-USB. With the assembled screen facing you and the keyboard below it, connect the two rightmost contacts in the top breakout row. The rightmost contact is **FEL**. The one immediately to its left is **GND**. On a bare C.H.I.P. module these are U14 pins 7 and 1. Keep the PocketCHIP display and keyboard assembly attached while installing. [PocketCHIP layout](https://github.com/NextThingCo/PocketCHIP-PCB/blob/master/v1_0/PCB/PocketCHIP-v1.0.brd)
3. Reconnect the micro-USB data cable. In Chrome or Edge, open the flasher and select the extracted firmware folder. Choose **Check FEL connection**. On Windows, if the browser cannot open the Allwinner device, install **WinUSB** for USB ID **1F3A:EFE8**. [Web flasher](https://valleytechsolutions.github.io/Quartermaster-PocketCHIP/) · [Zadig](https://zadig.akeo.ie/)
4. Choose **Start RAM installer**, then **Check NAND** after the PocketCHIP installer serial port appears. These steps leave the existing filesystem intact. The installer checks for a supported Toshiba or Hynix NAND geometry before enabling writes.
5. Choose **Write filesystem** when you are ready to erase the current installation. Keep the cable connected until the flasher confirms that the verified filesystem has been saved.
6. Power off, then reconnect in FEL mode with the same jumper. Choose **Install bootloader** and wait for Quartermaster to appear. Shut down, remove the jumper and power on again to verify that the handheld cold-boots from NAND.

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

## Build on Linux

On an Ubuntu 24.04 build host, install `qemu-user-static`, `binfmt-support`, `u-boot-tools`, `device-tree-compiler`, `rsync`, `cpio`, `make` and a host C compiler. Enable the ARM binfmt handler, then build the verified bundle.

```sh
sudo update-binfmts --enable qemu-arm
sudo bash pocketchip/build-image.sh
```

The output is under `build/pocketchip/`. It includes the original Armbian release metadata, the unpacked-firmware manifest and a checksum file. [Build workflow](../.github/workflows/pocketchip.yml)
