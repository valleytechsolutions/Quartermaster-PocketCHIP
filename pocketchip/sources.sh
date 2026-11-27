# Pinned inputs for the PocketCHIP image and its RAM installer.
ARMBIAN_TAG=26.11.0-trunk.137
ARMBIAN_FILE=Armbian_community_26.11.0-trunk.137_Pocketchip-sd_trixie_current_6.18.64_minimal.img.xz
ARMBIAN_SHA=f670612f46518128b69b170137c7c2ca6b2a8455e163a4679db2b8edc3951f89
CHIP_KERNEL=6.12.107+deb13-chip
CHIP_KERNEL_DEB=linux-image-6.12.107+deb13-chip_6.12.107-1.31_armhf.deb
CHIP_KERNEL_SHA=4e3260a627f17d727dc4beafe258157b5a54d70a294bfacac5b25182281608a7
CHIP_OVERLAY_DEB=chip-dt-overlays_0.8_armhf.deb
CHIP_OVERLAY_SHA=1ec1fd0643d78725008010297ba01ffee4e51567ef719a570f956f7fe04441fa
CHIP_APT=https://nextthingco.github.io/x-chip-deb-repo/trixie/pool/main
CHIP_TOOLS_REV=7e3e9e229286af0e8d8900d1b0cbb77b6f08ce31
CHIP_UBOOT_TAG=uboot-2026.09.13-122745
CHIP_UBOOT_SHA=23d2730799a109946753147413153687877e41265981833c4466d034d2279d05
CHIP_SPL_SHA=879cff4d6345a12091fa8084bab5a002556989b2d10ce1898905dd8666729ba0
CHIP_UBOOT_DTB_SHA=f64e582f7d01cb151cb73f8188ab5d48b5fbc351c9cf43a39570dfc1b48c6aa6
SUNXI_TOOLS_REV=0237931bb3d66de17c441a3c94d0e4b39e1308d1

fetch_checked() {
    local url=$1 dest=$2 sha=$3
    if [[ ! -f $dest ]] || ! printf '%s  %s\n' "$sha" "$dest" | sha256sum --check --status; then
        curl --fail --location --retry 4 --silent --show-error -o "$dest.part" "$url"
        printf '%s  %s\n' "$sha" "$dest.part" | sha256sum --check
        mv -- "$dest.part" "$dest"
    fi
}
