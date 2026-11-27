"""Write the browser bundle manifest after a successful image build."""

import hashlib
import json
from pathlib import Path
import sys

OUTPUT_FILES = (
    "sunxi-spl.bin", "u-boot-sunxi-with-spl.bin", "kernel.bin", "installer.dtb", "installer.uimg",
    "prepare.scr", "finish-1280.scr", "finish-1664.scr", "spl-1280.bin", "spl-1664.bin", "uboot-nand.bin",
    "quartermaster-pocketchip-rootfs.tar.gz",
)


def manifest(directory):
    files = {}
    for name in OUTPUT_FILES:
        path = directory / name
        with path.open("rb") as source:
            files[name] = {"sha256": hashlib.file_digest(source, "sha256").hexdigest(), "size": path.stat().st_size}
    return {"format": "quartermaster-pocketchip-2", "files": files}


if __name__ == "__main__":
    out = Path(sys.argv[1])
    (out / "pocketchip.json").write_text(json.dumps(manifest(out), indent=2) + "\n", encoding="utf-8")
