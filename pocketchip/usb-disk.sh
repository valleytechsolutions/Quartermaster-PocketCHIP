#!/bin/bash
set -euo pipefail

store=/var/lib/quartermaster
disk=$store/transfer.img
folder=$store/transfer
gadget=/sys/kernel/config/usb_gadget/quartermaster

install -d -m 0755 "$store" "$folder"
umask 077
exec 9>/run/quartermaster-transfer.lock
flock 9

unbind() {
    if [[ -e $gadget/UDC && -n $(cat "$gadget/UDC") ]]; then
        printf '\n' > "$gadget/UDC"
    fi
    if [[ -L $gadget/configs/c.1/usb0 ]]; then
        rm -- "$gadget/configs/c.1/usb0"
    fi
    if [[ -d $gadget/functions/mass_storage.usb0 ]]; then
        rmdir "$gadget/functions/mass_storage.usb0"
    fi
}

mount_local() {
    if mountpoint -q "$folder"; then
        return
    fi
    if [[ ! -f $disk ]]; then
        truncate -s 64M "$disk.new"
        mkfs.fat -F 16 -n QMTRANSFER "$disk.new"
        mv -T "$disk.new" "$disk"
    fi
    if fsck.fat -a "$disk"; then
        :
    else
        # fsck.fat returns 1 when it repairs errors. Refuse a volume it cannot read.
        [[ $? == 1 ]] && fsck.fat -n "$disk"
    fi
    mount -t vfat -o "loop,uid=$(id -u pocket),gid=$(id -g pocket),umask=0077,nosuid,nodev,noexec" "$disk" "$folder"
}

case ${1:-} in
    local)
        unbind
        mount_local
        ;;
    export)
        if ! mountpoint -q /sys/kernel/config; then
            mount -t configfs configfs /sys/kernel/config
        fi
        shopt -s nullglob
        controllers=(/sys/class/udc/musb-hdrc.*)
        if ((${#controllers[@]} != 1)); then
            echo "The PocketCHIP USB device controller is unavailable" >&2
            exit 1
        fi
        if mountpoint -q "$folder"; then
            sync -f "$folder"
            umount "$folder"
        fi
        trap 'unbind; mount_local' ERR
        mkdir -p "$gadget/strings/0x409" "$gadget/configs/c.1"
        printf '0x0525\n' > "$gadget/idVendor"
        printf '0xa4a5\n' > "$gadget/idProduct"
        printf 'Valleytech Solutions\n' > "$gadget/strings/0x409/manufacturer"
        printf 'Quartermaster Transfer\n' > "$gadget/strings/0x409/product"
        mkdir "$gadget/functions/mass_storage.usb0"
        printf '1\n' > "$gadget/functions/mass_storage.usb0/lun.0/removable"
        printf '%s\n' "$disk" > "$gadget/functions/mass_storage.usb0/lun.0/file"
        ln -s "$gadget/functions/mass_storage.usb0" "$gadget/configs/c.1/usb0"
        printf '%s\n' "${controllers[0]##*/}" > "$gadget/UDC"
        trap - ERR
        ;;
    *) exit 2 ;;
esac
