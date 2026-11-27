setenv bootargs 'console=tty0 console=ttyS0,115200 ubi.mtd=4 root=ubi0:rootfs rootfstype=ubifs rw rootwait fw_devlink=permissive'
if ubifsload 0x42000000 /boot/pocketchip.zImage && ubifsload 0x43000000 /boot/pocketchip.dtb; then
    bootz 0x42000000 - 0x43000000
fi
