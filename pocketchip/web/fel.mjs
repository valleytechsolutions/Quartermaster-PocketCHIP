// SPDX-License-Identifier: GPL-2.0-or-later
// ARMv7 SPL handoff adapted from sunxi-tools fel.c and soc_info.c.
// Copyright (C) 2012 Henrik Nordstrom and sunxi-tools contributors.
import { FEL_TO_SPL_THUNK } from "./thunk.mjs";

export const FEL_USB = { vendorId: 0x1f3a, productId: 0xefe8 };
const SCRATCH = 0x1000;
const THUNK = 0xa200;
const SWAPS = [[0x1c00, 0xa400, 0x400], [0x5c00, 0xa800, 0x1400], [0x7c00, 0xbc00, 0x400]];
const CHUNK = 65536;
const text = new TextDecoder();
const textBytes = new TextEncoder();
const view = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const arm = (...words) => {
    const result = new Uint8Array(words.length * 4);
    words.forEach((word, index) => view(result).setUint32(index * 4, word, true));
    return result;
};

export async function timed(operation, ms, message) {
    let timer;
    try {
        return await Promise.race([operation, new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error(message)), ms);
        })]);
    } finally {
        clearTimeout(timer);
    }
}

export function splitSpl(spl) {
    const header = view(spl);
    if (spl.length < 32 || text.decode(spl.subarray(4, 12)) !== "eGON.BT0" ||
        header.getUint32(16, true) !== spl.length || spl.length % 4 || spl.length > THUNK) {
        throw new Error("The R8 loader header is invalid.");
    }
    let sum = 0x5f0a6c39;
    for (let offset = 0; offset < spl.length; offset += 4) {
        if (offset !== 12) sum = (sum + header.getUint32(offset, true)) >>> 0;
    }
    if (sum !== header.getUint32(12, true)) throw new Error("The R8 loader checksum is invalid.");

    const parts = [];
    let offset = 0;
    for (const [from, to, size] of SWAPS) {
        if (from >= spl.length) break;
        if (offset < from) parts.push([offset, spl.subarray(offset, from)]);
        offset = Math.min(from + size, spl.length);
        parts.push([to, spl.subarray(from, offset)]);
    }
    if (offset < spl.length) parts.push([offset, spl.subarray(offset)]);
    return parts;
}

export function ubootPayload(image) {
    const offset = 0x8000;
    const header = view(image);
    if (image.length <= offset + 64 || header.getUint32(offset) !== 0x27051956) {
        throw new Error("The U-Boot image header is invalid.");
    }
    const length = header.getUint32(offset + 12);
    const address = header.getUint32(offset + 16);
    const entry = header.getUint32(offset + 20);
    if (!length || image.length !== offset + 64 + length || address !== 0x4a000000 || entry !== address) {
        throw new Error("The U-Boot image does not match the CHIP loader.");
    }
    return image.subarray(offset + 64);
}

export class Fel {
    constructor(device, epIn, epOut) {
        this.device = device;
        this.epIn = epIn;
        this.epOut = epOut;
    }

    static async request() {
        const device = await navigator.usb.requestDevice({ filters: [FEL_USB] });
        try {
            await device.open();
            if (!device.configuration) await device.selectConfiguration(1);
            const intf = device.configuration.interfaces.find((entry) =>
                entry.alternate.endpoints.some((endpoint) => endpoint.type === "bulk" && endpoint.direction === "in"));
            if (!intf) throw new Error("This USB device has no FEL interface.");
            const bulk = intf.alternate.endpoints.filter((endpoint) => endpoint.type === "bulk");
            const incoming = bulk.find((endpoint) => endpoint.direction === "in");
            const outgoing = bulk.find((endpoint) => endpoint.direction === "out");
            if (!outgoing) throw new Error("This USB device has no FEL output endpoint.");
            await device.claimInterface(intf.interfaceNumber);
            const fel = new Fel(device, incoming.endpointNumber, outgoing.endpointNumber);
            await fel.request(1);
            const version = await fel.receive(32);
            await fel.receive(8);
            const soc = (view(version).getUint32(8, true) >>> 8) & 0xffff;
            if (text.decode(version.subarray(0, 8)) !== "AWUSBFEX" || soc !== 0x1625) {
                throw new Error("FEL reported a different Allwinner processor.");
            }
            return fel;
        } catch (error) {
            await device.close().catch(() => {});
            throw error;
        }
    }

    async out(data) {
        const result = await timed(this.device.transferOut(this.epOut, data), 10000, "FEL USB write timed out.");
        if (result.status !== "ok" || result.bytesWritten !== data.length) throw new Error("FEL USB write failed.");
    }

    async in(length) {
        const bytes = new Uint8Array(length);
        for (let offset = 0; offset < length;) {
            const result = await timed(this.device.transferIn(this.epIn, length - offset), 10000, "FEL USB read timed out.");
            if (result.status !== "ok" || !result.data?.byteLength) throw new Error("FEL USB response was short.");
            bytes.set(new Uint8Array(result.data.buffer, result.data.byteOffset, result.data.byteLength), offset);
            offset += result.data.byteLength;
        }
        return bytes;
    }

    async status() {
        const result = await this.in(13);
        if (text.decode(result.subarray(0, 4)) !== "AWUS") throw new Error("FEL returned an invalid USB status.");
    }

    header(length, request) {
        const header = new Uint8Array(32);
        header.set(textBytes.encode("AWUC"));
        const fields = view(header);
        fields.setUint32(8, length, true);
        fields.setUint32(12, 0x0c000000, true);
        fields.setUint16(16, request, true);
        fields.setUint32(18, length, true);
        return header;
    }

    async send(data) {
        await this.out(this.header(data.length, 0x12));
        await this.out(data);
        await this.status();
    }

    async receive(length) {
        await this.out(this.header(length, 0x11));
        const result = await this.in(length);
        await this.status();
        return result;
    }

    request(command, address = 0, length = 0) {
        return this.send(arm(command, address, length, 0));
    }

    async read(address, length) {
        await this.request(0x103, address, length);
        const result = await this.receive(length);
        await this.receive(8);
        return result;
    }

    async write(address, data) {
        for (let offset = 0; offset < data.length; offset += CHUNK) {
            const chunk = data.subarray(offset, offset + CHUNK);
            await this.request(0x101, address + offset, chunk.length);
            await this.send(chunk);
            await this.receive(8);
        }
    }

    async execute(address) {
        await this.request(0x102, address);
        await this.receive(8);
    }

    async routine(words) {
        await this.write(SCRATCH, arm(...words));
        await this.execute(SCRATCH);
    }

    async register(opcode) {
        await this.routine([opcode, 0xe58f0000, 0xe12fff1e]);
        return view(await this.read(SCRATCH + 12, 4)).getUint32(0, true);
    }

    async dram(spl) {
        const parts = splitSpl(spl);
        await this.routine([0xee112f30, 0xe3822002, 0xee012f30, 0xe12fff1e]);
        const sctlr = await this.register(0xee110f10);
        if ((sctlr & ~0xc03841) !== 0x00050038) throw new Error("The R8 boot ROM has an unexpected CPU configuration.");
        let tableAddress, table;
        if (sctlr & 1) {
            const dacr = await this.register(0xee130f10);
            const ttbcr = await this.register(0xee120f50);
            tableAddress = await this.register(0xee120f10);
            if (dacr !== 0x55555555 || ttbcr !== 0 || (tableAddress & 0x3fff)) {
                throw new Error("The R8 boot ROM has an unexpected memory mapping.");
            }
            table = await this.read(tableAddress, 16384);
            for (let i = 0; i < 4096; i++) {
                const entry = view(table).getUint32(i * 4, true);
                if ((entry >>> 20) !== i || (entry & 0x40002) !== 2) {
                    throw new Error("The R8 boot ROM has an unexpected translation table.");
                }
            }
            await this.routine([0xee110f10, 0xe3c00001, 0xe3c00b06, 0xee010f10, 0xe12fff1e]);
        }
        for (const [address, data] of parts) await this.write(address, data);
        await this.write(THUNK, arm(...FEL_TO_SPL_THUNK, 0, ...SWAPS.flat(), 0, 0, 0));
        await this.execute(THUNK);
        await new Promise((resolve) => setTimeout(resolve, 250));
        if (text.decode(await this.read(4, 8)) !== "eGON.FEL") throw new Error("The PocketCHIP loader could not start DRAM.");
        if (table) {
            for (let i = 0x400; i < 0xc00; i++) {
                view(table).setUint32(i * 4, (view(table).getUint32(i * 4, true) & ~0x700c) | 0x1000, true);
            }
            view(table).setUint32(0xfff * 4, (view(table).getUint32(0xfff * 4, true) & ~0x700c) | 0x100c, true);
            await this.write(tableAddress, table);
            await this.routine([0xe3a00000, 0xee080f17, 0xee070f15, 0xee070fd5, 0xf57ff04f, 0xf57ff06f,
                0xee110f10, 0xe3800001, 0xe3800b06, 0xee010f10, 0xe12fff1e]);
        }
    }

    async boot(spl, uboot, payloads) {
        const code = ubootPayload(uboot);
        await this.dram(spl);
        await this.write(0x4a000000, code);
        for (const [address, data] of payloads) await this.write(address, data);
        const version = await this.read(0x14, 4);
        if (text.decode(version.subarray(0, 3)) !== "SPL" || version[3] < 2 || version[3] > 3) {
            throw new Error("The PocketCHIP loader did not expose the expected script handoff.");
        }
        await this.write(0x18, arm(0x43100000, 0));
        await this.request(0x102, 0x4a000000);
        // U-Boot may disconnect as soon as execution starts.
        try {
            await this.receive(8);
        } catch (error) {
            if (!["NetworkError", "NotFoundError", "InvalidStateError"].includes(error.name)) throw error;
        }
    }
}
