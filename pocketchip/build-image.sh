#!/bin/bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
project=$(dirname "$here")
# shellcheck source=pocketchip/sources.sh
source "$here/sources.sh"
[[ $EUID == 0 ]] || { echo "Run this build as root on Linux." >&2; exit 1; }
out=$(realpath -m "${1:-$project/build/pocketchip}")
mkdir -p "$out/downloads"
work=$(mktemp -d)
root=$work/root
media=$work/base
loop=
cleanup() {
    mountpoint -q "$media" && umount "$media"
    [[ -n $loop ]] && losetup -d "$loop"
    mountpoint -q "$root/dev" && umount "$root/dev"
    mountpoint -q "$root/proc" && umount "$root/proc"
    rm -rf -- "$work"
}
trap cleanup EXIT
mkdir -p "$root" "$media"

fetch_checked "https://github.com/armbian/community/releases/download/$ARMBIAN_TAG/$ARMBIAN_FILE" \
    "$out/downloads/$ARMBIAN_FILE" "$ARMBIAN_SHA"
fetch_checked "$CHIP_APT/l/linux/$CHIP_KERNEL_DEB" "$out/downloads/$CHIP_KERNEL_DEB" "$CHIP_KERNEL_SHA"
fetch_checked "$CHIP_APT/c/chip-dt-overlays/$CHIP_OVERLAY_DEB" "$out/downloads/$CHIP_OVERLAY_DEB" "$CHIP_OVERLAY_SHA"

xz -dc "$out/downloads/$ARMBIAN_FILE" > "$work/armbian.img"
loop=$(losetup --find --show --partscan --read-only "$work/armbian.img")
udevadm settle
mount -o ro,noload "${loop}p1" "$media"
test -f "$media/etc/armbian-release"
rsync -aHAX "$media/" "$root/"
umount "$media"
losetup -d "$loop"
loop=
rm "$work/armbian.img"
grep -q '^VERSION_CODENAME=trixie$' "$root/etc/os-release"
cp "$root/etc/armbian-release" "$out/armbian-release"

install -d "$root/opt/quartermaster" "$root/usr/lib/quartermaster"
rsync -a --exclude=__pycache__ "$project/quartermaster/" "$root/opt/quartermaster/quartermaster/"
install -m 0644 "$project/packaging/radiod.py" "$root/usr/lib/quartermaster/"
install -m 0644 "$project"/packaging/quartermaster-radio.{service,socket} "$root/usr/lib/systemd/system/"
install -m 0644 "$project/packaging/70-quartermaster.rules" "$root/usr/lib/udev/rules.d/"
install -m 0644 "$here/72-controls.rules" "$root/usr/lib/udev/rules.d/72-pocketchip-controls.rules"
install -D -m 0644 "$here/60-keyboard.conf" "$root/etc/X11/xorg.conf.d/60-pocketchip-keyboard.conf"
install -D -m 0644 "$here/keyboard.xkb" "$root/usr/share/X11/xkb/symbols/pocketchip"
install -D -m 0644 "$here/60-power-button.conf" "$root/etc/systemd/logind.conf.d/60-pocketchip-power.conf"
install -m 0644 "$here"/quartermaster-{transfer,usb-disk}.service "$root/usr/lib/systemd/system/"
install -m 0755 "$here/usb-disk.sh" "$root/usr/lib/quartermaster/usb-disk"
install -m 0755 "$here/session.sh" "$root/usr/local/bin/quartermaster-pocketchip"
install -D -m 0440 "$here/usb-disk.sudoers" "$root/etc/sudoers.d/quartermaster-usb"
install -m 0755 "$here/setup-rootfs.sh" "$root/tmp/quartermaster-setup"
install -d "$root/usr/share/doc/quartermaster-pocketchip"
install -m 0644 "$project/LICENSE" "$here/SOURCES.md" "$here/KEYBOARD-LICENSE" "$root/usr/share/doc/quartermaster-pocketchip/"

cp -L /etc/resolv.conf "$work/resolv.conf"
if [[ -e $root/etc/resolv.conf || -L $root/etc/resolv.conf ]]; then
    mv "$root/etc/resolv.conf" "$work/resolv.original"
fi
install -m 0644 "$work/resolv.conf" "$root/etc/resolv.conf"
if [[ -e $root/usr/sbin/policy-rc.d ]]; then
    mv "$root/usr/sbin/policy-rc.d" "$work/policy.original"
fi
printf '#!/bin/sh\nexit 101\n' > "$root/usr/sbin/policy-rc.d"
chmod 0755 "$root/usr/sbin/policy-rc.d"
mount --bind /dev "$root/dev"
mount -t proc proc "$root/proc"
test "$(chroot "$root" dpkg --print-architecture)" = armhf
chroot "$root" /tmp/quartermaster-setup
chroot "$root" visudo -cf /etc/sudoers.d/quartermaster-usb
umount "$root/proc"
umount "$root/dev"
rm -f "$root/etc/resolv.conf" "$root/tmp/quartermaster-setup" "$root/usr/sbin/policy-rc.d"
if [[ -e $work/resolv.original || -L $work/resolv.original ]]; then
    mv "$work/resolv.original" "$root/etc/resolv.conf"
else
    ln -s /run/NetworkManager/resolv.conf "$root/etc/resolv.conf"
fi
[[ ! -e $work/policy.original ]] || mv "$work/policy.original" "$root/usr/sbin/policy-rc.d"

mkdir "$work/chip"
dpkg-deb -x "$out/downloads/$CHIP_KERNEL_DEB" "$work/chip"
dpkg-deb -x "$out/downloads/$CHIP_OVERLAY_DEB" "$work/chip"
install -m 0644 "$work/chip/boot/vmlinuz-$CHIP_KERNEL" "$root/boot/pocketchip.zImage"
rsync -a "$work/chip/usr/lib/modules/" "$root/usr/lib/modules/"
depmod -b "$root" "$CHIP_KERNEL"
base_dtb="$work/chip/usr/lib/linux-image-$CHIP_KERNEL/sun5i-r8-chip.dtb"
fdtoverlay -i "$base_dtb" -o "$root/boot/pocketchip.dtb" \
    "$work/chip/lib/firmware/nextthingco/chip/early/x-chip-pocketchip.dtbo"
# Match the NAND identity used by the community DT while applying the PocketCHIP panel statically.
test "$(fdtget "$root/boot/pocketchip.dtb" / model)" = 'NextThing PocketC.H.I.P.'
grep -qx 'CONFIG_UBIFS_FS=y' "$work/chip/boot/config-$CHIP_KERNEL"
grep -qx 'CONFIG_USB_CONFIGFS_ACM=y' "$work/chip/boot/config-$CHIP_KERNEL"
grep -qx 'CONFIG_USB_CONFIGFS_MASS_STORAGE=y' "$work/chip/boot/config-$CHIP_KERNEL"
mkimage -A arm -O linux -T script -C none -n 'Quartermaster NAND' -d "$here/boot.cmd" "$root/boot/boot.scr"
printf 'ARMBIAN=%s\nARMBIAN_SHA256=%s\nKERNEL=%s\n' "$ARMBIAN_FILE" "$ARMBIAN_SHA" "$CHIP_KERNEL" \
    > "$root/etc/quartermaster-image"
cp "$root/etc/quartermaster-image" "$out/image-base.txt"
install -m 0644 "$root/boot/pocketchip.zImage" "$out/kernel.bin"
install -m 0644 "$root/boot/pocketchip.dtb" "$out/pocketchip.dtb"
install -m 0644 "$base_dtb" "$out/installer.dtb"
nand_node=$(fdtget -l "$out/installer.dtb" /soc | sed -n '/^nand-controller@/p')
test -n "$nand_node"
fdtput -d "$out/installer.dtb" "/soc/$nand_node/nand@0" nand-on-flash-bbt

# Blank image-specific state is generated locally on first boot.
truncate -s 0 "$root/etc/machine-id"
rm -f "$root/var/lib/systemd/random-seed" "$root"/etc/ssh/ssh_host_*
tar --numeric-owner --one-file-system --xattrs --acls -C "$root" -cf - . \
    | gzip -3 > "$out/quartermaster-pocketchip-rootfs.tar.gz.part"
mv "$out/quartermaster-pocketchip-rootfs.tar.gz.part" "$out/quartermaster-pocketchip-rootfs.tar.gz"
bash "$here/build-installer.sh" "$root" "$out"
(
    cd "$out"
    sha256sum quartermaster-pocketchip-rootfs.tar.gz kernel.bin pocketchip.dtb installer.dtb \
        installer.uimg prepare.scr finish-*.scr sunxi-spl.bin u-boot-sunxi-with-spl.bin \
        spl-*.bin uboot-nand.bin > SHA256SUMS
)
python3 "$here/bundle.py" "$out"
