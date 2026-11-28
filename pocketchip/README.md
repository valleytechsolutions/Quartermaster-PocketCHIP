# Quartermaster for PocketCHIP

This guide installs Quartermaster on the original Next Thing Co. PocketCHIP. The flasher writes the system and bootloader to the handheld’s internal NAND, so you can use the device on its own once setup is complete.

## Before you install

> [!CAUTION]
> A full flash erases the contents of internal NAND, including the factory OS, your files, settings, and logs. Back up anything you want to keep to a different device before starting. Open a file from the backup on your computer to confirm the copy worked.

- Charge the PocketCHIP’s battery. Use a short **micro-USB data cable** connected directly to the computer. A charge-only cable can light the charging indicator without giving the computer a USB device to connect to.
- Get a short jumper wire with insulated sides and exposed ends that fit the breakout holes. Disconnect accessories from the handheld’s full-size USB port before flashing.
- Use a current **desktop Chrome or Microsoft Edge** on a computer with internet access. Give the computer enough time to download the firmware and keep it awake while the flasher runs.

Quartermaster for PocketCHIP is a preview. A physical PocketCHIP has booted from internal NAND after a USB recovery install. The current browser flow has been checked in software and still needs a complete flash on physical hardware. [PocketCHIP preview releases](https://github.com/valleytechsolutions/Quartermaster-PocketCHIP/releases)

## Install with the web flasher

### 1. Open the flasher

Open the page in Chrome or Edge and wait for the preview version and **Firmware ready** to appear. The site loads the current preview automatically. Keep the same tab open from the first USB connection through the bootloader step. [Open the web flasher](https://valleytechsolutions.github.io/Quartermaster-PocketCHIP/)

### 2. Put the PocketCHIP in FEL mode

1. Shut down the handheld and unplug the micro-USB cable. If the handheld is unresponsive before flashing has started, hold the bottom-center **Home/Power** button until it powers off.
2. Hold the PocketCHIP upright in its case, with the **screen facing you** and the **keyboard below it**. Find the printed labels at the far right of the top breakout row. **FEL** is the rightmost hole. **GROUND** is immediately to its left. [Next Thing Co. PocketCHIP board files](https://github.com/NextThingCo/PocketCHIP-PCB/tree/master/v1_0)

   ```text
   Front of PocketCHIP, screen facing you
                     Top breakout row, far right
                UART:RX  UART:TX  GROUND    FEL
                   o        o        o-------o
                                     Jumper
   ```

3. Bridge **only GROUND and FEL** with the jumper. Check both printed labels before plugging in the cable. Leave the jumper fitted through both FEL connections.
4. Connect micro-USB directly to the computer. The PocketCHIP’s screen normally stays blank in FEL mode. The computer should see a USB device with vendor ID **1F3A** and product ID **EFE8**. If the handheld boots to its old home screen, power it off and check the jumper before reconnecting.

### 3. Load the temporary installer

1. When your backup is complete, tick the erase confirmation and click **Flash PocketCHIP**.
2. In the first browser picker, choose the Allwinner FEL device and click **Connect**. The name can vary. Confirm the USB ID is **1F3A:EFE8** in the operating system if the name is unclear. If Windows sees that ID but Chrome or Edge cannot open it, follow [Windows FEL driver setup](#windows-fel-driver-setup) and retry this step.
3. Wait for the flasher to tell you to click **Continue flash**. Give the temporary installer about **30 seconds** to start. The USB device changes from FEL to a serial port while the installer runs from memory.

### 4. Write and verify the filesystem

1. Click **Continue flash**. In the second browser picker, choose **PocketCHIP RAM installer** or the USB serial port that just appeared. Windows may name it **USB Serial Device (COM…)**. Its USB ID is **0525:A4A7**. The operating system’s USB serial driver handles this stage. [Windows USB serial driver](https://learn.microsoft.com/en-us/windows-hardware/drivers/usbcon/usb-driver-installation-based-on-compatible-ids)
2. The flasher checks the NAND, verifies the complete firmware archive, then tests the USB data link. The erase begins when the page says **Initializing NAND**. Once you start this step, leave the cable and jumper in place and keep the browser and computer awake.
3. Wait through **Writing Quartermaster to internal storage** and **Verifying the installed filesystem**. The progress bar can reach 100% while the handheld is still verifying and saving. Wait for the exact message **Filesystem verified and saved** before disconnecting USB or pressing Power.

### 5. Re-enter FEL and write the bootloader

1. With **Filesystem verified and saved** visible, leave the flasher tab open and keep the jumper fitted.
2. Unplug micro-USB. While the cable is out, hold **Home/Power** until the device powers off. Allow about eight seconds for a forced shutdown if the installer is still running on battery. Reconnect micro-USB with the jumper still bridging **GROUND** and **FEL**.
3. Click **Finish flash** and select the **Allwinner FEL** device (**1F3A:EFE8**) again.
4. When the page says **Installer sent** or **Bootloader write started**, leave the cable plugged in. Wait for the password-change prompt on the PocketCHIP itself. That prompt is the next checkpoint. Early boot text may remain on-screen while Linux starts.

### 6. Set the password and confirm the NAND boot

1. Use **`pocket`** if a login name is requested. At the current-password prompt, enter **`chip`**. Choose and confirm a new password. Linux hides the password as you type.
2. Wait for the Quartermaster launcher to open. Press **T** to open Terminal and run `sudo poweroff` with the password you just chose.
3. Once the handheld has powered off, disconnect micro-USB, remove the FEL jumper, and turn it back on. Confirm the Quartermaster launcher comes up again with the jumper removed.
4. For a second check, open Terminal and run `findmnt -n -o SOURCE,FSTYPE /`. The expected result is **`ubi0:rootfs ubifs`**. Run `cat /etc/quartermaster-image` to see the image and kernel build recorded on the device.

### Windows FEL driver setup

Use this section only if Windows sees **1F3A:EFE8** and the browser cannot open it.

1. Leave the PocketCHIP connected in FEL mode. In Windows **Device Manager**, open the device’s **Properties → Details → Hardware Ids**. Look for **`USB\VID_1F3A&PID_EFE8`**. If the hardware ID is missing, check the jumper and data cable before changing any driver.
2. Open Zadig from its official site, then choose **Options → List All Devices**. Select the entry whose **USB ID** fields show **1F3A** and **EFE8**. It may be called **Unknown Device**. Use the ID as your check, even if the name looks right. [Download Zadig](https://zadig.akeo.ie/)
3. Choose **WinUSB** as the replacement driver. Check both ID fields once more, then click **Install Driver** or **Replace Driver**. Leave every other entry alone, including wireless receivers, keyboards, and the PocketCHIP serial device (**0525:A4A7**). If WinUSB is already installed for **1F3A:EFE8**, skip the replacement. [Zadig user guide](https://github.com/pbatard/libwdi/wiki/Zadig)
4. Close Zadig, reopen the browser picker, and choose the FEL device. If a driver was applied to the wrong device, stop and restore that device’s driver before continuing. [Zadig driver recovery FAQ](https://github.com/pbatard/libwdi/wiki/FAQ)

### If the device doesn’t appear or flashing stops

| What you see | What to do |
| --- | --- |
| **Flash PocketCHIP** stays disabled | Check that the page says **Firmware ready**, the erase checkbox is ticked, and you are in desktop Chrome or Edge. If the firmware download is unavailable, use the local bundle option below. |
| The first picker is empty | With the cable unplugged, fully power off and confirm the jumper bridges the two labeled holes. Reconnect with a known data cable to a direct USB port. On Windows, look for **1F3A:EFE8** before opening Zadig. On Linux, check with `lsusb -d 1f3a:efe8`. |
| **Continue flash** shows no serial port | Wait for the temporary installer, then reopen the picker. On Windows, check **Device Manager → Ports (COM & LPT)** for the newly added port. Close any terminal or serial monitor using it. If it never appears, power off, re-enter FEL, and start again with **Flash PocketCHIP**. |
| **The USB check failed before erasing NAND** | Try a direct USB port or another data cable. Power off, re-enter FEL, and start again with **Flash PocketCHIP**. The check stopped the install before the erase command. |
| **The NAND write did not complete** | Wait for the flasher to report the error. Once it has stopped, power off, re-enter FEL, and restart at **Flash PocketCHIP**. Treat the previous installation as potentially erased. Only proceed to the bootloader after **Filesystem verified and saved**. |
| **Finish flash** cannot see the board | Keep the same tab open. With the jumper fitted, power the PocketCHIP fully off and reconnect in FEL mode. Confirm **1F3A:EFE8** is back, then retry **Finish flash**. If the tab was closed or reloaded, run the guided install again from the start. |
| The flasher rejects the NAND or board, or first boot consistently fails | Stop and record the exact browser error, your operating system and browser, which USB ID appeared, and the last message on the handheld. [Report a PocketCHIP install issue](https://github.com/valleytechsolutions/Quartermaster-PocketCHIP/issues) |

### Use a downloaded firmware bundle

On the current release page, expand **Assets** and download the ZIP with the firmware version in its name, such as `quartermaster-pocketchip-v1.2.10-preview.3.zip`. Extract it, open **Use a downloaded firmware bundle** in the flasher, and select the extracted folder that contains `pocketchip.json`. Wait for **Local firmware loaded**, then follow the same FEL and flash steps. The flasher verifies the local files before writing them. [Firmware releases](https://github.com/valleytechsolutions/Quartermaster-PocketCHIP/releases)

## First boot and updates

Open **Terminal** with **T**. Use the password you chose during setup with `sudo`, including `sudo -i` for a root shell.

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

## Add a 3.3 V alert buzzer

> [!CAUTION]
> The original PocketCHIP’s two-pin JST connector, **J3**, carries battery power and ground. Use it only for the battery. Use the top **3.5 mm audio jack** for headphones or an amplified speaker. The buzzer wiring below uses the top breakout pads. [PocketCHIP board files](https://github.com/NextThingCo/PocketCHIP-PCB/tree/master/v1_0) · [PocketCHIP audio documentation](https://docs.getchip.cc/pocketchip#audio)

Preview 3 and newer drive a **160 ms** pulse on the top pad labeled **SPI:SO** when Quartermaster plays an alert tone. This pad is the R8’s **PE3** GPIO. Face the screen and find **SPI:SCK**, **SPI:SI**, **SPI:SO**, and **SPI:SEL** in that order. Connect the buzzer’s signal to **SPI:SO**, between **SPI:SI** and **SPI:SEL**. GPS PPS can stay on **SPI:SCK**. This image reserves SPI:SO for the buzzer output. [PocketCHIP board files](https://github.com/NextThingCo/PocketCHIP-PCB/tree/master/v1_0)

### Three-pin active buzzer module

Use a module with an internal oscillator and driver, a **3.3 V supply rating**, and a **3.3 V active-high signal input**. Check the markings or datasheet for the exact pin order. Some modules have an active-low input and can sound while the PocketCHIP is idle.

Shut down the handheld and disconnect USB and the battery before wiring or soldering.

| Buzzer module pin | PocketCHIP pad |
| --- | --- |
| SIG, IN, or S | **SPI:SO** |
| GND or − | **GROUND** |
| VCC or + | **3 VOLTS**, if the handheld’s 3.3 V rail can supply the module and other attached parts |

Use a regulated external 3.3 V supply if the module’s draw is unknown or exceeds the handheld’s power budget. Connect its ground to PocketCHIP **GROUND**, and power the module from that supply’s **3.3 V** output. Keep the two supplies’ positive outputs separate. If the module lacks an input pull-down, add a 100 kΩ resistor from **SIG** to **GROUND** so it stays quiet before Linux starts.

### Two-wire active buzzer

Use a switch stage for a bare active buzzer so the GPIO carries only the control signal. Use an N-channel MOSFET rated to switch the buzzer’s current at a 3.3 V or lower gate voltage. Connect **SPI:SO** through a 1 kΩ resistor to the gate and put a 100 kΩ resistor from gate to ground. Tie the MOSFET source, PocketCHIP **GROUND**, and supply ground together. Connect the drain to buzzer **−** and buzzer **+** to a suitable regulated 3.3 V supply. For a magnetic buzzer, add a flyback diode across the buzzer with the marked end toward **+**. A passive piezo needs a frequency signal, so use an active buzzer with this wiring.

### Test the buzzer

1. Reconnect the battery and turn on the PocketCHIP. The buzzer should be quiet at startup.
2. Open **Settings → Drive Alerts** and make sure **Alert tones** is on. Open **Alert me about**, highlight a row with a tone other than **Silent**, and press **P**. You should hear one short beep. Recon also beeps when its **Alert sound** setting is on.
3. If you hear nothing, open Terminal with **T** and run `systemctl status quartermaster-buzzer.service --no-pager`. A successful one-shot service can be listed as **inactive (dead)** after setup. Then run `test -w /sys/class/leds/quartermaster-buzzer/activate && echo ready`. If it prints `ready`, the output is set up. Recheck the module’s supply, common ground, input polarity and the exact pad.

The buzzer has a fixed pitch and loudness set by the hardware. Quartermaster’s tone volume applies to speaker audio. The kernel switches the buzzer off after the pulse even if Quartermaster exits. [Linux transient output trigger](https://docs.kernel.org/leds/ledtrig-transient.html)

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

The **AWUS036AXM** and **AWUS036AXML** use MediaTek’s MT7921AUN. The preview includes the `mt7921u` kernel module and Debian’s `firmware-mediatek` package. Preview 2 also makes Debian’s `iw` utility visible to the launcher so **Hardware** can read the adapter’s supported bands. Unplug and reconnect the adapter, then open **Hardware** to check whether it appears. If it keeps disconnecting or reports a power fault, try a powered USB hub. [ALFA AWUS036AXM](https://www.alfa.com.tw/products/awus036axm) · [ALFA AWUS036AXML](https://www.alfa.com.tw/products/awus036axml) · [Debian firmware files](https://packages.debian.org/trixie/all/firmware-mediatek/filelist)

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
