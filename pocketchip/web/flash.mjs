import { Fel, timed } from "./fel.mjs";

const rootfs = "quartermaster-pocketchip-rootfs.tar.gz";
const installerUSB = { usbVendorId: 0x0525, usbProductId: 0xa4a7 };
const partSize = 32 * 1024 * 1024;
const serialBlock = 4096;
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
    const spec = validateManifest(JSON.parse(await manifest.text()));
    for (const [name, expected] of Object.entries(spec.files)) {
        if (byName.get(name)?.size !== expected.size) {
            throw new Error("The bundle is missing or has the wrong size for " + name + ".");
        }
    }
    return { files: byName, spec: spec.files, release: "Local firmware bundle" };
}

function validateManifest(spec) {
    if (spec?.format !== "quartermaster-pocketchip-2" || !spec.files) {
        throw new Error("This bundle uses an older installer. Download the current firmware.");
    }
    for (const [name, limit] of Object.entries(limits)) {
        const expected = spec.files[name];
        if (!expected || !/^[0-9a-f]{64}$/.test(expected.sha256) ||
            !Number.isSafeInteger(expected.size) || expected.size <= 0 || expected.size > limit) {
            throw new Error("The bundle is missing or has the wrong size for " + name + ".");
        }
        if (["spl-1280.bin", "spl-1664.bin", "uboot-nand.bin"].includes(name) && expected.size !== limit) {
            throw new Error("The NAND bootloader has the wrong geometry.");
        }
    }
    return spec;
}

async function fetchAsset(name) {
    const response = await fetch(new URL("firmware/" + name, import.meta.url),
        name === "pocketchip.json" ? { cache: "no-cache" } : undefined);
    if (!response.ok) throw new Error("Could not download " + name + ". Check your connection and retry.");
    return response;
}

export async function hostedBundle() {
    const spec = validateManifest(await (await fetchAsset("pocketchip.json")).json());
    if (!/^v\d+\.\d+\.\d+-preview\.\d+$/.test(spec.release)) {
        throw new Error("The web flasher’s firmware version is unavailable.");
    }
    return { spec: spec.files, release: spec.release };
}

export async function joinParts(size, read, progress = () => {}) {
    const data = new Uint8Array(size);
    for (let offset = 0, index = 0; offset < size; offset += partSize, index++) {
        const bytes = await read(String(index).padStart(2, "0"));
        if (bytes.length !== Math.min(partSize, size - offset)) {
            throw new Error("A firmware download part has the wrong size.");
        }
        data.set(bytes, offset);
        progress((offset + bytes.length) / size);
    }
    return data;
}

export function linkPattern() {
    return Uint8Array.from({ length: 128 * 1024 }, (_, index) => index & 255);
}

async function verify(bundle, name, progress) {
    const expected = bundle.spec[name];
    let data;
    if (bundle.files) {
        data = new Uint8Array(await bundle.files.get(name).arrayBuffer());
    } else if (name === rootfs) {
        data = await joinParts(expected.size, async (part) => {
            return new Uint8Array(await (await fetchAsset(bundle.release + "/rootfs." + part)).arrayBuffer());
        }, progress);
    } else {
        data = new Uint8Array(await (await fetchAsset(bundle.release + "/" + name)).arrayBuffer());
    }
    if (data.length !== expected.size) throw new Error("Wrong download size for " + name + ".");
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
    const hex = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    if (hex !== expected.sha256) throw new Error("Checksum mismatch for " + name + ".");
    return data;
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
        await port.open({ baudRate: 115200, bufferSize: 16384, flowControl: "none" });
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

    async transfer(data, result, seconds, progress = () => {}) {
        let failure;
        const response = this.reply(result, seconds).catch((error) => { failure = error; });
        try {
            for (let offset = 0; offset < data.length; offset += serialBlock) {
                if (failure) throw failure;
                const chunk = data.subarray(offset, offset + serialBlock);
                await timed(this.writer.write(chunk), 25000, "The USB transfer stalled.");
                progress((offset + chunk.length) / data.length);
            }
            await response;
            if (failure) throw failure;
        } catch (error) {
            void this.writer.abort().catch(() => {});
            throw error;
        }
    }
}

if (typeof document !== "undefined") {
    const byId = (id) => document.getElementById(id);
    const button = byId("flash");
    const erase = byId("erase");
    const input = byId("files");
    const result = byId("result");
    const progress = byId("progress");
    const labels = { fel: "Flash PocketCHIP", ram: "Continue flash", saved: "Finish flash", done: "Installer sent" };
    let bundle;
    let geometry;
    let stage = "fel";
    let busy = false;
    const compatible = Boolean(navigator.usb && navigator.serial);

    function render() {
        button.textContent = labels[stage];
        button.disabled = busy || !compatible || !bundle || !erase.checked || stage === "done";
        erase.disabled = busy || stage !== "fel";
        byId("erase-row").hidden = stage !== "fel";
        input.disabled = busy || stage !== "fel";
        byId("version").textContent = bundle?.release || "";
    }

    function say(message, error = false) {
        result.textContent = message;
        result.classList.toggle("error", error);
    }

    function showProgress(fraction) {
        progress.hidden = false;
        progress.value = fraction * 100;
    }

    const action = (element, event, work) => {
        element.addEventListener(event, async () => {
            if (busy) return;
            busy = true;
            render();
            try {
                await work(element);
            } catch (error) {
                progress.hidden = true;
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

    action(input, "change", async () => {
        bundle = await readBundle(input.files);
        say("Local firmware loaded. Connect your PocketCHIP in FEL mode.");
    });

    erase.addEventListener("change", render);

    async function prepare() {
        const fel = await Fel.request();
        try {
            say("Verifying the RAM installer and sending it over USB.");
            const names = ["sunxi-spl.bin", "u-boot-sunxi-with-spl.bin", "kernel.bin", "installer.dtb", "prepare.scr", "installer.uimg"];
            const [spl, uboot, kernel, dtb, script, initrd] = await Promise.all(names.map((name) => verify(bundle, name)));
            await fel.boot(spl, uboot, [[0x42000000, kernel], [0x43000000, dtb], [0x43100000, script], [0x43300000, initrd]]);
            stage = "ram";
            say("Wait about 30 seconds for the RAM installer to start, then click Continue flash and select its USB serial port.");
        } finally {
            await fel.device.close().catch(() => {});
        }
    }

    async function writeFilesystem() {
        const port = await Installer.request();
        let canRetry = true;
        let erasing = false;
        try {
            geometry = await ready(port);
            say("NAND detected. Downloading and verifying the complete firmware before erasing.");
            showProgress(0);
            const image = await verify(bundle, rootfs, showProgress);
            progress.hidden = true;
            say("Checking USB data transfer before erasing.");
            canRetry = false;
            await port.send("QMLINK");
            await port.reply(/^QMLINKREADY$/);
            await port.transfer(linkPattern(), /^QMLINKOK$/, 60);
            const { size, sha256 } = bundle.spec[rootfs];
            say("Initializing NAND. Keep the USB cable connected.");
            erasing = true;
            await port.send(`QMFLASH ${size} ${sha256}`);
            await port.reply(/^QMRECEIVE$/, 120);
            say("Writing Quartermaster to internal storage. Keep the USB cable connected.");
            showProgress(0);
            await port.transfer(image, /^QMSAVED$/, 3600, (fraction) => {
                showProgress(fraction);
                if (fraction === 1) say("Verifying the installed filesystem. Keep the USB cable connected.");
            });
            stage = "saved";
            progress.hidden = true;
            say("Filesystem verified and saved. Keep this tab open. With the jumper still fitted, power off and reconnect in FEL mode, then click Finish flash.");
        } catch (error) {
            if (canRetry) throw error;
            stage = "fel";
            const state = erasing ? "The NAND write did not complete." : "The USB check failed before erasing NAND.";
            throw new Error(`${state} ${error.message} Re-enter FEL mode to try again.`);
        } finally {
            await port.close();
        }
    }

    async function finish() {
        const fel = await Fel.request();
        try {
            say("Verifying and transferring the NAND bootloader. Keep USB connected.");
            const names = ["sunxi-spl.bin", "u-boot-sunxi-with-spl.bin", `finish-${geometry}.scr`,
                `spl-${geometry}.bin`, "uboot-nand.bin"];
            const [spl, uboot, script, nandSpl, nandUboot] = await Promise.all(names.map((name) => verify(bundle, name)));
            await fel.boot(spl, uboot, [[0x43100000, script], [0x46000000, nandSpl], [0x48000000, nandUboot]]);
            stage = "done";
            say("Bootloader write started. Keep USB connected and wait for the password prompt. After setup, shut down, remove the jumper and power on again.");
        } finally {
            await fel.device.close().catch(() => {});
        }
    }

    const steps = { fel: prepare, ram: writeFilesystem, saved: finish };
    action(button, "click", () => steps[stage]());

    if (!compatible) {
        say("Open this page in desktop Chrome or Edge with WebUSB and Web Serial available.", true);
    } else {
        hostedBundle().then((candidate) => {
            if (bundle) return;
            bundle = candidate;
            say("Firmware ready. Connect your PocketCHIP in FEL mode.");
        }).catch((error) => {
            if (!bundle) say(error.message + " You can also select an extracted release bundle below.", true);
        }).finally(render);
    }
    render();
}
