import assert from "node:assert/strict";
import process from "node:process";
import {
  finite, niceScale as inferredNiceScale, naturalLimits, barDomain, unitKind, formatValue, formatTick,
} from "../../public/clientChartMath.js";

// The emitted module infers its null defaults as the only accepted value.
const niceScale = inferredNiceScale as (values: ReadonlyArray<number | null | undefined>, options?: {
  zero?: boolean; pad?: number; targetTicks?: number; floor?: number; ceil?: number; domain?: number[];
}) => { min: number; max: number; step: number; ticks: number[] };

function check(name: string, assertion: () => void) {
  try {
    assertion();
    console.log(`PASS ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}: ${(error as Error).message}`);
    process.exitCode = 1;
  }
}

// Number text follows the system locale (like the rest of the app), so compare with separators removed.
const bare = (text: string) => text.replace(/[\s.,]/g, "");

check("finiteTreatsNullAndBlankAsMissingNotZero", () => {
  assert.equal(finite(null), null);
  assert.equal(finite(undefined), null);
  assert.equal(finite(""), null);
  assert.equal(finite("abc"), null);
  assert.equal(finite(Infinity), null);
  assert.equal(finite("12"), 12);
  assert.equal(finite(0), 0);
});

check("niceScaleHugsDataWithPaddingWhenZeroIsNotRequired", () => {
  const scale = niceScale([80, 86, 92], { pad: 0.1 });
  assert.deepEqual(scale.ticks, [75, 80, 85, 90, 95]);
  assert.equal(scale.min, 75);
  assert.equal(scale.max, 95);
});

check("niceScaleKeepsZeroForBarsAndNeverReturnsAnEmptyDomain", () => {
  assert.deepEqual(niceScale([3, 7], { zero: true }).ticks, [0, 2, 4, 6, 8]);
  const allZero = niceScale([0, 0], { zero: true });
  assert.equal(allZero.min, 0);
  assert.ok(allZero.max > 0);
  const flat = niceScale([5, 5]);
  assert.ok(flat.min < 5 && flat.max > 5, "a flat series still gets a visible band");
  const empty = niceScale([null, undefined]);
  assert.ok(empty.max > empty.min);
});

check("niceScaleCoversNegativesAndIncludesTheZeroTick", () => {
  const scale = niceScale([-5, 10], { zero: true });
  assert.ok(scale.min <= -5 && scale.max >= 10);
  assert.ok(scale.ticks.includes(0));
  assert.deepEqual(scale.ticks, [...scale.ticks].sort((a, b) => a - b));
});

check("unitKindRecognisesSharesMoneyAndDurations", () => {
  assert.equal(unitKind("percent"), "percent");
  assert.equal(unitKind("adoption"), "percent");
  assert.equal(unitKind("completionRate"), "percent");
  assert.equal(unitKind("dollars"), "money");
  assert.equal(unitKind("seconds"), "seconds");
  assert.equal(unitKind("matches"), "number");
});

check("formatValueReadsSharesAsPercentagesAndMoneyWithASign", () => {
  assert.equal(formatValue(0.08, "percent"), "8%");
  assert.equal(formatValue(42, "adoption"), "42%", "a value already above 1 is left as a percentage");
  assert.equal(bare(formatValue(12.5, "dollars")), "$125");
  assert.ok(formatValue(-3, "dollars").startsWith("-$"));
  assert.equal(formatValue(null, "matches"), "N/A");
  assert.equal(formatValue(NaN, "matches"), "N/A");
});

check("formatTickIsCompactForBigNumbersAndKeepsSymbols", () => {
  assert.equal(formatTick(50, "percent"), "50%");
  assert.ok(formatTick(80, "dollars").startsWith("$"));
  assert.ok(formatTick(-80, "dollars").startsWith("-$"));
  for (const big of [125000, 1250000, -125000]) assert.doesNotMatch(formatTick(big, "matches"), /NaN|undefined/);
});

check("naturalLimitsStopPaddingAtZeroAndOneHundredPercent", () => {
  assert.deepEqual(naturalLimits([210, 1500, 2750], "dollars"), { floor: 0 });
  assert.deepEqual(naturalLimits([-5, 10], "dollars"), {}, "signed data may cross zero");
  assert.deepEqual(naturalLimits([20, 60], "percent"), { floor: 0, ceil: 100 });
  assert.deepEqual(naturalLimits([20, 140], "percent"), { floor: 0 }, "growth past 100% is not capped");
  assert.deepEqual(naturalLimits([null, undefined], "dollars"), {});
});

check("niceScaleWithAFloorNeverPadsBelowZeroForNonNegativeData", () => {
  const padded = niceScale([210, 2750], { pad: 0.1, targetTicks: 3 });
  assert.ok(padded.min < 0, "without the floor, padding invents a negative tick");
  const floored = niceScale([210, 2750], { pad: 0.1, targetTicks: 3, floor: 0 });
  assert.equal(floored.min, 0);
  assert.ok(floored.ticks.every(tick => tick >= 0));
  assert.ok(floored.max >= 2750);
  const flatZero = niceScale([0, 0], { floor: 0 });
  assert.equal(flatZero.min, 0);
  assert.ok(flatZero.max > 0);
});

check("niceScaleWithACeilingNeverPadsPastOneHundredPercent", () => {
  const scale = niceScale([62, 97], { pad: 0.1, floor: 0, ceil: 100 });
  assert.equal(scale.max, 100);
  assert.ok(scale.ticks.every(tick => tick <= 100));
  const flatTop = niceScale([100, 100], { floor: 0, ceil: 100 });
  assert.equal(flatTop.max, 100);
  assert.ok(flatTop.min < 100);
});

check("barDomainMeasuresSharesAgainstTheWhole", () => {
  assert.deepEqual(barDomain([2, 8], "percent"), [0, 100]);
  assert.deepEqual(barDomain([0, 100], "adoption"), [0, 100]);
  assert.equal(barDomain([2, 140], "percent"), null);
  assert.equal(barDomain([-3, 8], "percent"), null);
  assert.equal(barDomain([2, 8], "matches"), null);
  assert.equal(barDomain([], "percent"), null);
  const scale = niceScale([2, 8], { zero: true, targetTicks: 5, domain: [0, 100] });
  assert.deepEqual(scale.ticks, [0, 20, 40, 60, 80, 100]);
  assert.equal(scale.min, 0);
  assert.equal(scale.max, 100);
});
