#!/bin/bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

apt-get update
apt-get install -y --no-install-recommends \
    python3-tk python3-pil.imagetk python3-serial python3-dbus python3-cryptography \
    xserver-xorg-core xserver-xorg-legacy xserver-xorg-input-libinput xserver-xorg-video-fbdev \
    xinit xterm xfonts-base x11-xserver-utils x11-xkb-utils sudo dosfstools network-manager iw bluez alsa-utils rtl-sdr \
    firmware-realtek firmware-mediatek usb-modeswitch busybox-static mtd-utils pps-tools openssh-server gpsd chrony

# The NAND kernel and its matching DTB are installed explicitly by the image builder.
mapfile -t sd_packages < <(dpkg-query -W -f='${binary:Package}\n' |
    sed -n -E '/^linux-(image|dtb|u-boot)-.*(sunxi|pocketchip-sd)/p')
if (("${#sd_packages[@]}")); then
    apt-get purge -y "${sd_packages[@]}"
fi
apt-get clean
rm -f /var/lib/apt/lists/*_Packages* /var/lib/apt/lists/*_InRelease

getent group quartermaster-radio >/dev/null || groupadd --system quartermaster-radio
getent group quartermaster-usbreset >/dev/null || groupadd --system quartermaster-usbreset
getent group quartermaster-buzzer >/dev/null || groupadd --system quartermaster-buzzer
id pocket >/dev/null 2>&1 || useradd --create-home --shell /bin/bash pocket
getent group render >/dev/null || groupadd --system render
getent group input >/dev/null || groupadd --system input
getent group netdev >/dev/null || groupadd --system netdev
usermod -aG video,render,input,dialout,audio,netdev,quartermaster-radio,quartermaster-buzzer,sudo pocket
passwd --lock root
# Public first-boot password. PAM requires the local user to replace it before login.
printf '%s\n' 'pocket:chip' | chpasswd
chage --lastday 0 pocket
# Armbian's inherited sudoers drop-in must pass the image-wide sudoers check.
if [ -f /etc/sudoers.d/armbian-newt-colors ]; then
    chmod 0440 /etc/sudoers.d/armbian-newt-colors
fi
printf 'quartermaster-pocketchip\n' > /etc/hostname
printf '127.0.0.1 localhost\n127.0.1.1 quartermaster-pocketchip\n::1 localhost ip6-localhost ip6-loopback\n' > /etc/hosts
printf 'rootfs / ubifs defaults,noatime 0 0\n' > /etc/fstab
printf 'allowed_users=console\nneeds_root_rights=yes\n' > /etc/X11/Xwrapper.config
install -d -m 0755 /etc/netplan /etc/NetworkManager/conf.d /etc/systemd/system/getty@tty1.service.d
printf 'network:\n  version: 2\n  renderer: NetworkManager\n' > /etc/netplan/99-pocketchip.yaml
chmod 600 /etc/netplan/99-pocketchip.yaml
rm -f /root/.not_logged_in_yet /root/.notroothome /etc/profile.d/armbian-check-first-login.sh
systemctl --root=/ unmask ssh.service
systemctl --root=/ mask ssh.socket serial-getty@ttyS0.service armbian-firstrun.service armbian-firstlogin.service \
    armbian-resize-filesystem.service systemd-networkd-wait-online.service NetworkManager-wait-online.service

install -d -m 0755 /etc/systemd/system/ssh.service.d /etc/ssh/sshd_config.d
cat > /etc/ssh/sshd_config.d/00-pocketchip.conf <<'SSHD'
PermitRootLogin no
AllowUsers pocket
PasswordAuthentication yes
KbdInteractiveAuthentication no
SSHD
cat > /etc/systemd/system/ssh.service.d/pocketchip.conf <<'SSH_SERVICE'
[Service]
ExecCondition=:/usr/bin/awk -F: '$1 == "pocket" && $2 !~ /^[!*]/ && $3 > 0 { ready=1 } END { exit !ready }' /etc/shadow
ExecStartPre=
ExecStartPre=/usr/bin/ssh-keygen -A
ExecStartPre=/usr/sbin/sshd -t
SSH_SERVICE
cat > /etc/systemd/system/quartermaster-ssh.path <<'SSH_PATH'
[Unit]
Description=Start SSH after the PocketCHIP owner sets a password

[Path]
PathChanged=/etc/shadow
Unit=ssh.service

[Install]
WantedBy=multi-user.target
SSH_PATH

cat > /etc/systemd/system/getty@tty1.service.d/pocketchip.conf <<'GETTY'
[Service]
ExecStart=
ExecStart=-/sbin/agetty --autologin pocket --noclear %I $TERM
GETTY
cat > /home/pocket/.bash_profile <<'PROFILE'
if [ "$(tty)" = /dev/tty1 ] && [ -z "${DISPLAY:-}" ]; then
    exec startx /usr/local/bin/quartermaster-pocketchip -- :0 vt1 -keeptty -nolisten tcp
fi
PROFILE
chown pocket:pocket /home/pocket/.bash_profile
ln -s /var/lib/quartermaster/transfer /home/pocket/Transfer
chown -h pocket:pocket /home/pocket/Transfer
systemctl --root=/ enable NetworkManager.service bluetooth.service ssh.service quartermaster-ssh.path \
    chrony.service gpsd.service quartermaster-radio.socket quartermaster-transfer.service
dpkg-query -W -f='${Version}\n' base-files > /etc/quartermaster-debian-base
