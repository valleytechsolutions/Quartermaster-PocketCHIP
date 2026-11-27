#!/bin/bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=pocketchip/sources.sh
source "$here/sources.sh"
root=$1
out=$2
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
ram=$work/ram
mkdir -p "$ram"/{bin,dev,proc,sys,rootfs,etc,run}
install "$root/usr/bin/busybox" "$ram/bin/busybox"
for applet in sh cat chmod grep kill mkdir mkfifo mktemp mount reboot rm sed sha256sum sleep stty sync tee umount; do
    ln -s busybox "$ram/bin/$applet"
done
for bin in /usr/bin/dd /usr/bin/gzip /usr/bin/tar /usr/sbin/ubiattach /usr/sbin/ubidetach \
    /usr/sbin/ubiformat /usr/sbin/ubimkvol /usr/sbin/mkfs.ubifs; do
    install -D "$root$bin" "$ram$bin"
    while read -r library; do
        test -f "$root$library"
        install -D "$root$library" "$ram$library"
    done < <(chroot "$root" /usr/bin/ldd "$bin" |
        awk '{for (i=1;i<=NF;i++) if ($i ~ /^\//) print $i}')
done
install -m 0755 "$here/installer-init.sh" "$ram/init"
install -m 0755 "$here/stream-payload.sh" "$ram/bin/stream-payload"

# Exercise the exact ARM archive pipeline before packaging an installer.
echo 'Testing the ARM firmware stream'
mknod -m 666 "$ram/dev/null" c 1 3
mkdir "$work/sample"
head -c 131072 /dev/urandom > "$work/sample/check"
tar -czf "$work/sample.tar.gz" -C "$work/sample" check
sample_size=$(stat -c %s "$work/sample.tar.gz")
sample_sha=$(sha256sum "$work/sample.tar.gz" | cut -d' ' -f1)
timeout --kill-after=5s 45s chroot "$ram" /bin/stream-payload "$sample_size" "$sample_sha" /rootfs < "$work/sample.tar.gz"
cmp "$work/sample/check" "$ram/rootfs/check"
rm "$ram/rootfs/check" "$ram/dev/null"
file=$out/quartermaster-pocketchip-rootfs.tar.gz
printf 'SIZE=%s\nDIGEST=%s\n' "$(stat -c %s "$file")" "$(sha256sum "$file" | cut -d' ' -f1)" \
    > "$ram/etc/payload"
(cd "$ram"; find . -print0 | cpio --null --create --format=newc --quiet) | gzip -3 > "$work/ram.cpio.gz"
mkimage -A arm -O linux -T ramdisk -C gzip -n 'Quartermaster RAM installer' \
    -d "$work/ram.cpio.gz" "$out/installer.uimg"
test "$(stat -c %s "$out/installer.uimg")" -lt $((0x46000000 - 0x43300000))
base="https://github.com/nextthingco/x-chip-uboot/releases/download/$CHIP_UBOOT_TAG"
fetch_checked "$base/u-boot-sunxi-with-spl.bin" "$out/u-boot-sunxi-with-spl.bin" "$CHIP_UBOOT_SHA"
fetch_checked "$base/sunxi-spl.bin" "$out/sunxi-spl.bin" "$CHIP_SPL_SHA"
fetch_checked "$base/u-boot-dtb.bin" "$work/u-boot-dtb.bin" "$CHIP_UBOOT_DTB_SHA"
curl -fsSL --retry 4 "https://raw.githubusercontent.com/nextthingco/x-chip-tools/$CHIP_TOOLS_REV/lib-nand.sh" \
    -o "$work/lib-nand.sh"
# shellcheck disable=SC1091
source "$work/lib-nand.sh"
if ! command -v sunxi-nand-image-builder >/dev/null; then
    mkdir "$work/sunxi-tools"
    curl -fsSL --retry 4 "https://codeload.github.com/linux-sunxi/sunxi-tools/tar.gz/$SUNXI_TOOLS_REV" |
        tar -xz --strip-components=1 -C "$work/sunxi-tools"
    make -C "$work/sunxi-tools" sunxi-nand-image-builder
    SNIB="$work/sunxi-tools/sunxi-nand-image-builder"
fi
SPL=$out/sunxi-spl.bin UBOOT_BIN=$work/u-boot-dtb.bin
build_bootloader_images "$work/nand"
cp "$SPLNAND_HYNIX" "$out/spl-1664.bin"
cp "$SPLNAND_TOSHIBA" "$out/spl-1280.bin"
cp "$UBOOTPAD" "$out/uboot-nand.bin"

# The first pass boots Linux in RAM. The second uses the OOB size we read there.
{
    cat "$here/pocketchip-guard.cmd"
    cat <<'BOOT'
    setenv bootargs 'console=ttyS0,115200 panic=0'
    bootz 0x42000000 0x43300000 0x43000000
fi
BOOT
} | mk_uboot_script "$out/prepare.scr"
for oob in 1280 1664; do
    {
        cat "$here/pocketchip-guard.cmd"
        cat <<'BOOT'
    if nand erase 0 0x1000000 &&
       nand write.raw.noverify 0x46000000 0x0 0x100 &&
       nand write.raw.noverify 0x46000000 0x400000 0x100 &&
       nand write 0x48000000 0x800000 0x400000; then
        echo Quartermaster NAND bootloader written
        if ubi part rootfs && ubifsmount ubi0:rootfs && ubifsload 0x43100000 /boot/boot.scr; then
            source 0x43100000
        fi
    fi
fi
BOOT
    } | mk_uboot_script "$out/finish-$oob.scr"
done
