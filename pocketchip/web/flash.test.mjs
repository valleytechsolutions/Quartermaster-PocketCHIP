import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { splitSpl, ubootPayload } from "./fel.mjs";
import { joinParts, linkPattern, readBundle } from "./flash.mjs";

test("R8 SPL preserves the FEL interrupt stack while loading", () => {
    const image = new Uint8Array(0x4000);
    image.set(new TextEncoder().encode("eGON.BT0"), 4);
    const header = new DataView(image.buffer);
    header.setUint32(16, image.length, true);
    let sum = 0x5f0a6c39;
    for (let i = 0; i < image.length; i += 4) sum = (sum + header.getUint32(i, true)) >>> 0;
    header.setUint32(12, sum, true);
    const ranges = splitSpl(image).map(([address, data]) => [address, data.length]);
    assert.deepEqual(ranges, [[0, 0x1c00], [0xa400, 0x400], [0x2000, 0x2000]]);
    image[0x2000] = 1;
    assert.throws(() => splitSpl(image), /checksum/);
});

test("U-Boot is loaded only at the validated CHIP address", () => {
    const image = new Uint8Array(0x8044);
    const header = new DataView(image.buffer);
    header.setUint32(0x8000, 0x27051956);
    header.setUint32(0x800c, 4);
    header.setUint32(0x8010, 0x4a000000);
    header.setUint32(0x8014, 0x4a000000);
    assert.equal(ubootPayload(image).length, 4);
    header.setUint32(0x8014, 0x48000000);
    assert.throws(() => ubootPayload(image), /does not match/);
});

test("the flasher rejects an incomplete or ambiguous firmware folder", async () => {
    await assert.rejects(() => readBundle([]), /pocketchip.json/);
    const old = new File(['{"format":"quartermaster-pocketchip-1","files":{}}'], "pocketchip.json");
    await assert.rejects(() => readBundle([old]), /older installer/);
    const partial = new File(['{"format":"quartermaster-pocketchip-2","files":{}}'], "pocketchip.json");
    await assert.rejects(() => readBundle([partial]), /missing or has the wrong size/);
    await assert.rejects(() => readBundle([partial, partial]), /duplicate/);
});

test("the hosted download joins parts in order and rejects a short last part", async () => {
    const first = new Uint8Array(32 * 1024 * 1024);
    first[first.length - 1] = 23;
    const ids = [];
    const bytes = await joinParts(first.length + 1, async (id) => {
        ids.push(id);
        return id === "00" ? first : Uint8Array.of(42);
    });
    assert.deepEqual(ids, ["00", "01"]);
    assert.deepEqual(bytes.slice(-2), Uint8Array.of(23, 42));
    await assert.rejects(joinParts(2, async () => Uint8Array.of(42)), /wrong size/);
});

test("the pre-erase transfer pattern matches the device's expected hash", async () => {
    const installer = await readFile(new URL("../installer-init.sh", import.meta.url), "utf8");
    const pattern = linkPattern();
    assert.equal(pattern.length, 4096 * 32);
    assert.ok(installer.includes(createHash("sha256").update(pattern).digest("hex")));
});
