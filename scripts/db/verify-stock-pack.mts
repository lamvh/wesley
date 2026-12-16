/**
 * Checks the bag/piece conversions in src/lib/stock-pack.ts (no DB).
 * Run: npx tsx scripts/db/verify-stock-pack.mts
 */
import assert from "node:assert/strict";
import { formatStockQty, onHandInPacks, parsePackWording, unitFactor, wholeUnitFor } from "../../src/lib/stock-pack";

const bag = { unit: "bag", packSize: 16, smallUnit: "pcs" };
const plain = { unit: "box" };

assert.equal(formatStockQty(77, bag), "4 bag + 13 pcs");
assert.equal(formatStockQty(80, bag), "5 bag");
assert.equal(formatStockQty(13, bag), "13 pcs");
assert.equal(formatStockQty(0, bag), "0 bag");
assert.equal(formatStockQty(7, plain), "7 box");
assert.equal(formatStockQty(7, { unit: "" }), "7");

assert.equal(onHandInPacks({ qtyNow: 40, packSize: 16 }), 2.5);
assert.equal(onHandInPacks({ qtyNow: 40 }), 40);

assert.deepEqual(wholeUnitFor(32, bag), { unit: "bag", factor: 16 });
assert.deepEqual(wholeUnitFor(33, bag), { unit: "pcs", factor: 1 });
assert.deepEqual(wholeUnitFor(33, plain), { unit: "box", factor: 1 });

assert.equal(unitFactor("bag", bag), 16);
assert.equal(unitFactor("pcs", bag), 1);
assert.equal(unitFactor("box", plain), 1);
// A form opened before the units changed must not be misread.
assert.equal(unitFactor("bag of 16", bag), null);

const units = ["bag", "box", "carton", "pack", "pcs", "roll"];
assert.deepEqual(parsePackWording("bag of 16", units), bag);
assert.deepEqual(parsePackWording("carton of 10 packs", units), { unit: "carton", packSize: 10, smallUnit: "pack" });
assert.deepEqual(parsePackWording("carton of 100 boxes", units), { unit: "carton", packSize: 100, smallUnit: "box" });
assert.equal(parsePackWording("bottle (5L)", units), null);
assert.equal(parsePackWording("box", units), null);
console.log("✓ stock pack conversions");
