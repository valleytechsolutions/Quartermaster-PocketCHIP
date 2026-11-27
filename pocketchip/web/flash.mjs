import { Fel, timed } from "./fel.mjs";

const rootfs = "quartermaster-pocketchip-rootfs.tar.gz";
const installerUSB = { usbVendorId: 0x0525, usbProductId: 0xa4a7 };
const limits = {
    "sunxi-spl.bin": 0xa200,
    "u-boot-sunxi-with-spl.bin": 0x100000,
    "kernel.bin": 0x1000000,
    "installer.dtb": 0x100000,
    "installer.uimg": 0x2d00000,
    "prepare.scr": 65536,
    "finish-1280.scr": 65536,
    "finish-1664.scr": 65536,
    "spl-1280.bin": (16384 + 1280) * 256,
    "spl-1664.bin": (16384 + 1664) * 256,
    "uboot-nand.bin": 0x400000,
    [rootfs]: 0x40000000,
};

export async function readBundle(files) {
    const byName = new Map();
    for (const file of files) {
        if (byName.has(file.name)) throw new Error("The selected folder contains duplicate filenames.");
        byName.set(file.name, file);
    }
    const manifest = byName.get("pocketchip.json");
    if (!manifest || manifest.size > 16384) throw new Error("The firmware folder must contain pocketchip.json.");
    const spec = JSON.parse(await manifest.text());
    if (spec?.format !== "quartermaster-pocketchip-1" || !spec.files) {
        throw new Error("This bundle targets a different installer.");
    }
    for (const [name, limit] of Object.entries(limits)) {
        const expected = spec.files[name];
        const file = byName.get(name);
        if (!file || !expected || !/^[0-9a-f]{64}$/.test(expected.sha256) ||
            file.size !== expected.size || file.size <= 0 || file.size > limit) {
            throw new Error("The bundle is missing or has the wrong size for " + name + ".");
        }
        if (["spl-1280.bin", "spl-1664.bin", "uboot-nand.bin"].includes(name) && file.size !== limit) {
            throw new Error("The NAND bootloader has the wrong geometry.");
        }
    }
    return { files: byName, spec: spec.files };
}

async function verify(bundle, name) {
    const data = await bundle.files.get(name).arrayBuffer();
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
    const hex = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    if (hex !== bundle.spec[name].sha256) throw new Error("Checksum mismatch for " + name + ".");
    return new Uint8Array(data);
}

class Installer {
    constructor(port) {
        this.port = port;
        this.reader = port.readable.getReader();
        this.writer = port.writable.getWriter();
        this.decoder = new TextDecoder();
        this.pending = "";
    }

    static async request() {
        const port = await navigator.serial.requestPort({ filters: [installerUSB] });
        await port.open({ baudRate: 115200, bufferSize: 65536 });
        try {
            await port.setSignals({ dataTerminalReady: true, requestToSend: true });
            return new Installer(port);
        } catch (error) {
            await port.close();
            throw error;
        }
    }

    send(text) {
        return this.writer.write(new TextEncoder().encode(text + "\n"));
    }

    async reply(pattern, seconds = 20) {
        const deadline = Date.now() + 1000 * seconds;
        while (Date.now() < deadline) {
            const newline = this.pending.indexOf("\n");
            if (newline >= 0) {
                const line = this.pending.slice(0, newline).trim();
                this.pending = this.pending.slice(newline + 1);
                if (line.startsWith("QMERROR ")) throw new Error(line.slice(8));
                if (pattern.test(line)) return line;
            } else {
                const { value, done } = await timed(this.reader.read(), Math.max(1, deadline - Date.now()),
                    "The RAM installer did not respond.");
                if (done) throw new Error("The installer disconnected.");
                this.pending += this.decoder.decode(value, { stream: true });
                if (this.pending.length > 4096) throw new Error("Unexpected installer serial data.");
            }
        }
        throw new Error("The RAM installer did not respond.");
    }

    async close() {
        await this.reader.cancel().catch(() => {});
        this.reader.releaseLock();
        this.writer.releaseLock();
        await this.port.close().catch(() => {});
    }
}

if (typeof document !== "undefined") {
    const byId = (id) => document.getElementById(id);
    const result = byId("result");
    const progress = byId("progress");
    const buttons = ["detect", "prepare", "probe", "write", "finish"].map(byId);
    let bundle, geometry;
    let stage = "choose";
    let busy = false;
    const compatible = Boolean(navigator.usb && navigator.serial);

    function render() {
        const stages = [true, bundle && stage !== "saved", ["ram", "ready"].includes(stage),
            stage === "ready", stage === "saved"];
        buttons.forEach((button, index) => { button.disabled = busy || !compatible || !stages[index]; });
        byId("files").disabled = busy || stage === "saved";
    }

    function say(message, error = false) {
        result.textContent = message;
        result.classList.toggle("error", error);
    }

    const action = (element, work) => {
        element.addEventListener(element.tagName === "INPUT" ? "change" : "click", async () => {
            if (busy) return;
            busy = true;
            render();
            try {
                await work(element);
            } catch (error) {
                say(error.message || String(error), true);
            } finally {
                busy = false;
                render();
            }
        });
    };

    async function ready(port) {
        await port.send("QMPROBE");
        const response = await port.reply(/^QMREADY (1280|1664) [0-9a-f]{64}$/);
        const [, kind, sha] = response.split(" ");
        if (sha !== bundle.spec[rootfs].sha256) throw new Error("The RAM installer belongs to another firmware bundle.");
        return kind;
    }

    action(byId("files"), async (input) => {
        bundle = undefined;
        stage = "choose";
        const candidate = await readBundle(input.files);
        bundle = candidate;
        say("Firmware folder loaded. Put the PocketCHIP in FEL mode and start the RAM installer.");
    });

    action(byId("detect"), async () => {
        const fel = await Fel.request();
        await fel.device.close();
        say("Allwinner R8 FEL connected. The device’s flash was untouched.");
    });

    action(byId("prepare"), async () => {
        const fel = await Fel.request();
        try {
            say("Verifying and transferring the RAM installer. Internal storage is untouched.");
            const names = ["sunxi-spl.bin", "u-boot-sunxi-with-spl.bin", "kernel.bin", "installer.dtb", "prepare.scr", "installer.uimg"];
            const [spl, uboot, kernel, dtb, script, initrd] = await Promise.all(names.map((name) => verify(bundle, name)));
            await fel.boot(spl, uboot, [[0x42000000, kernel], [0x43000000, dtb], [0x43100000, script], [0x43300000, initrd]]);
            stage = "ram";
            say("RAM installer sent. Wait for the USB serial device, then choose Check NAND.");
        } finally {
            await fel.device.close().catch(() => {});
        }
    });

    action(byId("probe"), async () => {
        const port = await Installer.request();
        try {
            geometry = await ready(port);
            stage = "ready";
            say("Supported PocketCHIP NAND confirmed. Back up your existing files before writing.");
        } finally {
            await port.close();
        }
    });

    action(byId("write"), async () => {
        if (!confirm("Erase the current PocketCHIP filesystem and install Quartermaster?")) return;
        const port = await Installer.request();
        try {
            say("Verifying the complete firmware file before erasing the old filesystem.");
            const image = await verify(bundle, rootfs);
            if (await ready(port) !== geometry) throw new Error("NAND changed since the compatibility check.");
            const { size, sha256 } = bundle.spec[rootfs];
            stage = "ram";
            await port.send(`QMFLASH ${size} ${sha256}`);
            say("Initializing NAND. Keep USB connected.");
            await port.reply(/^QMRECEIVE$/, 120);
            progress.hidden = false;
            progress.value = 0;
            for (let offset = 0; offset < image.length; offset += 65536) {
                const chunk = image.subarray(offset, offset + 65536);
                try {
                    await timed(port.writer.write(chunk), 90000, "The USB transfer stalled.");
                } catch (error) {
                    void port.writer.abort().catch(() => {});
                    throw error;
                }
                progress.value = 100 * (offset + chunk.length) / image.length;
            }
            say("Waiting for the on-device checksum and filesystem sync.");
            await port.reply(/^QMSAVED$/, 180);
            stage = "saved";
            say("Filesystem verified and saved. Power off and reconnect in FEL mode, then choose Install bootloader. Keep this page open.");
        } finally {
            await port.close();
        }
    });

    action(byId("finish"), async () => {
        const fel = await Fel.request();
        try {
            say("Verifying and transferring the NAND bootloader. Keep USB connected.");
            const names = ["sunxi-spl.bin", "u-boot-sunxi-with-spl.bin", `finish-${geometry}.scr`,
                `spl-${geometry}.bin`, "uboot-nand.bin"];
            const [spl, uboot, script, nandSpl, nandUboot] = await Promise.all(names.map((name) => verify(bundle, name)));
            await fel.boot(spl, uboot, [[0x43100000, script], [0x46000000, nandSpl], [0x48000000, nandUboot]]);
            say("Bootloader write started. Wait for the first-boot password prompt. After the launcher opens, shut down, remove the FEL jumper and power on to confirm NAND boot.");
        } finally {
            await fel.device.close().catch(() => {});
        }
    });

    if (!compatible) say("Open this page in desktop Chrome or Edge with WebUSB and Web Serial available.", true);
    render();
}
