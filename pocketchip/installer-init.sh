#!/bin/sh
# The RAM installer only accepts the payload for which it was built.
set -eu
export PATH=/bin:/usr/bin:/usr/sbin
. /etc/payload
mount -t proc proc /proc
mount -t sysfs sys /sys
mount -t devtmpfs dev /dev
mount -t configfs configfs /sys/kernel/config

g=/sys/kernel/config/usb_gadget/quartermaster
mkdir -p "$g/strings/0x409" "$g/configs/c.1" "$g/functions/acm.usb0"
echo 0x0525 > "$g/idVendor"
echo 0xa4a7 > "$g/idProduct"
echo 0x02 > "$g/bDeviceClass"
echo Quartermaster > "$g/strings/0x409/manufacturer"
echo 'PocketCHIP RAM installer' > "$g/strings/0x409/product"
echo 'QMPOCKETCHIP01' > "$g/strings/0x409/serialnumber"
/bin/busybox ln -s "$g/functions/acm.usb0" "$g/configs/c.1/usb0"
set -- /sys/class/udc/musb-hdrc.*
test "$#" = 1 && test -e "$1"
echo "${1##*/}" > "$g/UDC"

mtd=/sys/class/mtd/mtd0
format_nand() {
    test "$(cat /sys/class/mtd/mtd4/name)" = rootfs &&
        ubiformat /dev/mtd4 -y &&
        ubiattach /dev/ubi_ctrl -m 4 &&
        ubimkvol /dev/ubi0 --name rootfs -m &&
        mkfs.ubifs -x zlib /dev/ubi0_0 &&
        mount -t ubifs /dev/ubi0_0 /rootfs
}
link_verified=no

while :; do
    if ! stty -F /dev/ttyGS0 raw -echo -ixon -ixoff; then
        sleep 1
        continue
    fi
    exec 3<>/dev/ttyGS0
    while IFS= read -r line <&3; do
        if [ "$line" = QMPROBE ]; then
            if [ -r "$mtd/oobsize" ] && [ "$(cat "$mtd/writesize")" = 16384 ] &&
                [ "$(cat "$mtd/erasesize")" = 4194304 ]; then
                geometry=$(cat "$mtd/oobsize")
                case $geometry in
                    1280|1664) echo "QMREADY $geometry $DIGEST" >&3 ;;
                    *) echo "QMERROR Unsupported OOB size $geometry" >&3 ;;
                esac
            else
                echo 'QMERROR The internal NAND geometry is not supported' >&3
            fi
        elif [ "$line" = QMLINK ] && [ -n "${geometry:-}" ]; then
            # Known binary pattern from the browser, large enough to exercise USB buffering.
            link_verified=no
            echo QMLINKREADY >&3
            if /usr/bin/dd bs=4096 iflag=fullblock count=32 status=none <&3 |
                sha256sum | grep -qx '59f410ae5e17962412e2aed4f815918f634932f2abf084f00bb638c4db017850  -'; then
                link_verified=yes
                echo QMLINKOK >&3
            else
                echo 'QMERROR USB transfer check failed before erasing NAND' >&3
                while :; do sleep 60; done
            fi
        elif [ "$line" = "QMFLASH $SIZE $DIGEST" ] && [ -n "${geometry:-}" ]; then
            if [ "$link_verified" != yes ]; then
                echo 'QMERROR Verify the USB transfer before erasing NAND' >&3
                continue
            fi
            case $geometry in 1280|1664) ;; *) continue;; esac
            if ! format_nand; then
                echo 'QMERROR Failed to initialize NAND root filesystem' >&3
                break
            fi
            echo QMRECEIVE >&3
            if /bin/stream-payload "$SIZE" "$DIGEST" /rootfs <&3 >&2 &&
                test -s /rootfs/boot/boot.scr && test -s /rootfs/boot/pocketchip.dtb &&
                sync && umount /rootfs && ubidetach /dev/ubi_ctrl -m 4; then
                echo QMSAVED >&3
            else
                echo 'QMERROR Transfer or NAND verification failed' >&3
            fi
            # A new FEL boot is required after success or interruption.
            while :; do sleep 60; done
        fi
    done
    exec 3>&-
    sleep 1
done
