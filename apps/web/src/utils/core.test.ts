import assert from "node:assert/strict";
import { describe, it, test } from "node:test";
import {
  ApiRequestError,
  CommonRules,
  MAX_AUTHOR_LENGTH,
  MAX_MESSAGE_LENGTH,
  MAX_MOVIE_TITLE_LENGTH,
  ValidationPatterns,
  clamp,
  concurrentMap,
  consoleError,
  createValidator,
  debounce,
  getClientErrorReportHistory,
  getSecureRandom,
  importWithExponentialBackoff,
  randomUtils,
  readApiError,
  readApiErrorMessage,
  scheduleIdleWork,
  shallowCloneArray,
  shuffleArray,
  throttle,
  validateAndThrow,
  validateMemory,
  validatePlace,
} from "./core.ts";

describe("concurrency.test.ts", () => {
describe("concurrency utilities", () => {
  describe("concurrentMap", () => {
    it("returns empty array when given empty input array", async () => {
      const result = await concurrentMap([], 2, async (x) => x);
      assert.deepEqual(result, []);
    });

    it("handles concurrency greater than item length", async () => {
      const items = [1, 2];
      const result = await concurrentMap(items, 10, async (x) => x * 10);
      assert.deepEqual(result, [10, 20]);
    });

    it("enforces max concurrency limit while preserving result order", async () => {
      const items = [100, 50, 10, 80, 20];
      let activeCount = 0;
      let maxActiveObserved = 0;

      const result = await concurrentMap(items, 2, async (delayMs) => {
        activeCount++;
        if (activeCount > maxActiveObserved) {
          maxActiveObserved = activeCount;
        }
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        activeCount--;
        return delayMs * 2;
      });

      assert.equal(maxActiveObserved, 2);
      assert.deepEqual(result, [200, 100, 20, 160, 40]);
    });

    it("preserves exact input order even when async tasks complete out of order", async () => {
      const items = [1, 2, 3];
      // Item 0 takes longest, item 2 completes fastest
      const delays = [50, 20, 5];

      const result = await concurrentMap(items, 3, async (item) => {
        const delay = delays[item - 1];
        await new Promise((resolve) => setTimeout(resolve, delay));
        return `result-${item}`;
      });

      assert.deepEqual(result, ["result-1", "result-2", "result-3"]);
    });

    it("correctly handles falsy return values from mapper function", async () => {
      const items = [1, 2, 3, 4, 5];
      const falsyValues = [0, false, null, undefined, ""];

      const result = await concurrentMap(items, 2, async (item) => {
        return falsyValues[item - 1];
      });

      assert.deepEqual(result, [0, false, null, undefined, ""]);
    });

    it("works with concurrency equal to 1 (strictly sequential execution)", async () => {
      const items = [1, 2, 3];
      const executionLog: number[] = [];

      const result = await concurrentMap(items, 1, async (item) => {
        executionLog.push(item);
        return item * 2;
      });

      assert.deepEqual(executionLog, [1, 2, 3]);
      assert.deepEqual(result, [2, 4, 6]);
    });

    it("propagates errors when a worker function throws", async () => {
      const items = [1, 2, 3, 4];
      await assert.rejects(
        async () => {
          await concurrentMap(items, 2, async (item) => {
            if (item === 3) {
              throw new Error("Worker failed at item 3");
            }
            return item;
          });
        },
        {
          name: "Error",
          message: "Worker failed at item 3",
        },
      );
    });

    it("prevents subsequent tasks from executing after an error occurs", async () => {
      const executed: number[] = [];
      const items = [1, 2, 3, 4, 5, 6];

      await assert.rejects(
        async () => {
          await concurrentMap(items, 1, async (item) => {
            executed.push(item);
            if (item === 2) {
              throw new Error("Failure at item 2");
            }
            return item;
          });
        },
        {
          name: "Error",
          message: "Failure at item 2",
        },
      );

      assert.deepEqual(executed, [1, 2]);
    });
  });

  describe("throttle", () => {
    it("executes immediately on first call and throttles subsequent calls within limit window", (t) => {
      t.mock.timers.enable({ apis: ["setTimeout"] });
      let calls = 0;
      const fn = throttle(() => {
        calls++;
      }, 100);

      fn();
      fn();
      fn();

      assert.equal(calls, 1);

      t.mock.timers.tick(100);

      fn();
      assert.equal(calls, 2);
    });

    it("ignores rapid burst calls within throttle window", (t) => {
      t.mock.timers.enable({ apis: ["setTimeout"] });
      let calls = 0;
      const fn = throttle(() => {
        calls++;
      }, 200);

      for (let i = 0; i < 10; i++) {
        fn();
      }

      assert.equal(calls, 1);
    });

    it("allows new execution after throttle period elapses across multiple cycles", (t) => {
      t.mock.timers.enable({ apis: ["setTimeout"] });
      let calls = 0;
      const fn = throttle(() => {
        calls++;
      }, 100);

      fn(); // Call 1 (executes)
      fn(); // Throttled
      assert.equal(calls, 1);

      t.mock.timers.tick(100);
      fn(); // Call 2 (executes)
      assert.equal(calls, 2);

      t.mock.timers.tick(50);
      fn(); // Throttled
      assert.equal(calls, 2);

      t.mock.timers.tick(50);
      fn(); // Call 3 (executes)
      assert.equal(calls, 3);
    });

    it("passes arguments correctly to throttled function", () => {
      const argsReceived: [number, string][] = [];
      const fn = throttle((num: number, str: string) => {
        argsReceived.push([num, str]);
      }, 100);

      fn(42, "hello");
      assert.deepEqual(argsReceived, [[42, "hello"]]);
    });
  });

  describe("debounce", () => {
    it("delays execution until wait time elapses without new calls", (t) => {
      t.mock.timers.enable({ apis: ["setTimeout"] });
      let calls = 0;
      const fn = debounce(() => {
        calls++;
      }, 100);

      fn();
      assert.equal(calls, 0);

      t.mock.timers.tick(50);
      assert.equal(calls, 0);

      t.mock.timers.tick(50);
      assert.equal(calls, 1);
    });

    it("resets wait timer on repeated calls and uses arguments from latest call", (t) => {
      t.mock.timers.enable({ apis: ["setTimeout"] });
      let lastCallArg = "";
      const fn = debounce((arg: string) => {
        lastCallArg = arg;
      }, 100);

      fn("first");
      t.mock.timers.tick(50);

      fn("second"); // reset timer
      t.mock.timers.tick(50);
      assert.equal(lastCallArg, "");

      t.mock.timers.tick(50);
      assert.equal(lastCallArg, "second");
    });

    it("executes immediately on leading edge when immediate is true and does not execute on trailing edge if no new calls occur", (t) => {
      t.mock.timers.enable({ apis: ["setTimeout"] });
      let calls = 0;
      const fn = debounce(
        () => {
          calls++;
        },
        100,
        true,
      );

      fn(); // immediate execution
      assert.equal(calls, 1);

      t.mock.timers.tick(100);
      // Trailing edge should not call again if immediate was true and no subsequent calls were made
      assert.equal(calls, 1);
    });

    it("suppresses execution on trailing edge when immediate is true even if called during wait", (t) => {
      t.mock.timers.enable({ apis: ["setTimeout"] });
      let calls = 0;
      const fn = debounce(
        () => {
          calls++;
        },
        100,
        true,
      );

      fn(); // immediate execution
      assert.equal(calls, 1);

      fn(); // ignored during wait
      assert.equal(calls, 1);

      t.mock.timers.tick(100);
      assert.equal(calls, 1);

      fn(); // execution allowed again after wait elapses
      assert.equal(calls, 2);
    });

    it("defaults immediate parameter to false when omitted", (t) => {
      t.mock.timers.enable({ apis: ["setTimeout"] });
      let calls = 0;
      const fn = debounce(() => {
        calls++;
      }, 100);

      fn();
      assert.equal(calls, 0); // Not immediate

      t.mock.timers.tick(100);
      assert.equal(calls, 1);
    });

    it("passes arguments and context (this) to debounced function", (t) => {
      t.mock.timers.enable({ apis: ["setTimeout"] });
      let lastArgs: [number, string] | null = null;
      let lastContext: unknown = null;

      const obj = {
        method: debounce(function (this: unknown, a: number, b: string) {
          // eslint-disable-next-line @typescript-eslint/no-this-alias
          lastContext = this;
          lastArgs = [a, b];
        }, 100),
      };

      obj.method(10, "test");
      t.mock.timers.tick(100);

      assert.equal(lastContext, obj);
      assert.deepEqual(lastArgs, [10, "test"]);
    });
  });

  describe("scheduleIdleWork", () => {
    it("schedules via window.requestIdleCallback with default timeout parameter", () => {
      let optionsPassed: { timeout?: number } | undefined;

      const origWindow = globalThis.window;
      // @ts-expect-error mocking window for test
      globalThis.window = {
        requestIdleCallback: (_cb: () => void, opts?: { timeout?: number }) => {
          optionsPassed = opts;
          return 123;
        },
        cancelIdleCallback: () => {},
      };

      try {
        scheduleIdleWork(() => {});
        assert.deepEqual(optionsPassed, { timeout: 2000 });
      } finally {
        globalThis.window = origWindow;
      }
    });

    it("schedules via window.requestIdleCallback when available and cancels correctly", () => {
      let callbackInvoked = false;
      let cancelCalledWith: number | null = null;
      let optionsPassed: { timeout?: number } | undefined;

      const origWindow = globalThis.window;
      // @ts-expect-error mocking window for test
      globalThis.window = {
        requestIdleCallback: (cb: () => void, opts?: { timeout?: number }) => {
          optionsPassed = opts;
          cb();
          return 123;
        },
        cancelIdleCallback: (id: number) => {
          cancelCalledWith = id;
        },
      };

      try {
        const cancel = scheduleIdleWork(() => {
          callbackInvoked = true;
        }, 1000);

        assert.equal(callbackInvoked, true);
        assert.deepEqual(optionsPassed, { timeout: 1000 });
        cancel();
        assert.equal(cancelCalledWith, 123);
      } finally {
        globalThis.window = origWindow;
      }
    });

    it("falls back to setTimeout when requestIdleCallback is absent", (t) => {
      t.mock.timers.enable({ apis: ["setTimeout"] });
      let workDone = false;

      const origWindow = globalThis.window;
      // @ts-expect-error mocking window without requestIdleCallback
      globalThis.window = {};

      try {
        const cancel = scheduleIdleWork(() => {
          workDone = true;
        }, 2000);

        assert.equal(workDone, false);
        t.mock.timers.tick(400); // Math.min(2000, 400)
        assert.equal(workDone, true);

        cancel();
      } finally {
        globalThis.window = origWindow;
      }
    });

    it("uses custom timeoutMs when less than 400ms in fallback mode", (t) => {
      t.mock.timers.enable({ apis: ["setTimeout"] });
      let workDone = false;

      const origWindow = globalThis.window;
      // @ts-expect-error mocking window without requestIdleCallback
      globalThis.window = {};

      try {
        scheduleIdleWork(() => {
          workDone = true;
        }, 150);

        assert.equal(workDone, false);
        t.mock.timers.tick(149);
        assert.equal(workDone, false);
        t.mock.timers.tick(1);
        assert.equal(workDone, true);
      } finally {
        globalThis.window = origWindow;
      }
    });

    it("caps setTimeout delay to 400ms when requestIdleCallback is absent", (t) => {
      t.mock.timers.enable({ apis: ["setTimeout"] });
      let workDone = false;

      const origWindow = globalThis.window;
      // @ts-expect-error mocking window without requestIdleCallback
      globalThis.window = {};

      try {
        scheduleIdleWork(() => {
          workDone = true;
        }, 5000);

        assert.equal(workDone, false);
        t.mock.timers.tick(399);
        assert.equal(workDone, false);
        t.mock.timers.tick(1);
        assert.equal(workDone, true);
      } finally {
        globalThis.window = origWindow;
      }
    });

    it("cancels fallback setTimeout before execution", (t) => {
      t.mock.timers.enable({ apis: ["setTimeout"] });
      let workDone = false;

      const origWindow = globalThis.window;
      // @ts-expect-error mocking window without requestIdleCallback
      globalThis.window = {};

      try {
        const cancel = scheduleIdleWork(() => {
          workDone = true;
        }, 1000);

        cancel();
        t.mock.timers.tick(400);
        assert.equal(workDone, false);
      } finally {
        globalThis.window = origWindow;
      }
    });

    it("returns no-op function when window is undefined in SSR", () => {
      const origWindow = globalThis.window;
      // @ts-expect-error simulating SSR
      delete globalThis.window;

      try {
        const cancel = scheduleIdleWork(() => {});
        assert.equal(typeof cancel, "function");
        assert.equal(cancel(), undefined);
      } finally {
        globalThis.window = origWindow;
      }
    });
  });
});
});

describe("lazyWithRetry.test.ts", () => {
test("importWithExponentialBackoff succeeds on first attempt", async () => {
  let callCount = 0;
  const mockComponent = () => null;

  const result = await importWithExponentialBackoff(async () => {
    callCount++;
    return { default: mockComponent };
  });

  assert.strictEqual(callCount, 1);
  assert.strictEqual(result.default, mockComponent);
});

test("importWithExponentialBackoff retries transient failures with backoff and succeeds", async () => {
  let callCount = 0;
  const mockComponent = () => null;

  const result = await importWithExponentialBackoff(
    async () => {
      callCount++;
      if (callCount < 3) {
        throw new TypeError("Failed to fetch dynamically imported module chunk_test.js");
      }
      return { default: mockComponent };
    },
    {
      maxRetries: 3,
      initialDelayMs: 10,
      backoffFactor: 2,
      componentName: "TestRetriedComponent",
    },
  );

  assert.strictEqual(callCount, 3);
  assert.strictEqual(result.default, mockComponent);
});

test("importWithExponentialBackoff throws and logs after exceeding maxRetries", async () => {
  let callCount = 0;

  await assert.rejects(
    async () => {
      await importWithExponentialBackoff(
        async () => {
          callCount++;
          throw new Error("Persistent network 404 chunk failure");
        },
        {
          maxRetries: 2,
          initialDelayMs: 10,
          backoffFactor: 1.5,
          componentName: "FailingChunkComponent",
        },
      );
    },
    {
      name: "Error",
      message: "Persistent network 404 chunk failure",
    },
  );

  // Initial attempt (1) + 2 retries = 3 total attempts
  assert.strictEqual(callCount, 3);
});
});

describe("random.test.ts", () => {
describe("random utilities", () => {
  describe("getSecureRandom", () => {
    it("returns a number between 0 (inclusive) and 1 (exclusive) using crypto", () => {
      for (let i = 0; i < 50; i++) {
        const val = getSecureRandom();
        assert.ok(val >= 0 && val < 1, `Expected ${val} to be between 0 and 1`);
      }
    });

    it("falls back to Math.random if crypto is undefined or missing getRandomValues", () => {
      const originalCrypto = globalThis.crypto;

      try {
        // Mock crypto being undefined
        Object.defineProperty(globalThis, "crypto", {
          value: undefined,
          configurable: true,
        });

        const val = getSecureRandom();
        assert.ok(val >= 0 && val < 1);

        // Mock crypto without getRandomValues
        Object.defineProperty(globalThis, "crypto", {
          value: {},
          configurable: true,
        });

        const val2 = getSecureRandom();
        assert.ok(val2 >= 0 && val2 < 1);
      } finally {
        Object.defineProperty(globalThis, "crypto", {
          value: originalCrypto,
          configurable: true,
        });
      }
    });

    it("uses Uint32Array and crypto.getRandomValues when available", () => {
      const originalCrypto = globalThis.crypto;

      try {
        let called = false;
        Object.defineProperty(globalThis, "crypto", {
          value: {
            getRandomValues: (arr: Uint32Array) => {
              called = true;
              arr[0] = 0x80000000; // Half of 0xffffffff + 1
              return arr;
            },
          },
          configurable: true,
        });

        const val = getSecureRandom();
        assert.strictEqual(called, true);
        assert.strictEqual(val, 0.5);
      } finally {
        Object.defineProperty(globalThis, "crypto", {
          value: originalCrypto,
          configurable: true,
        });
      }
    });

    it("handles crypto Uint32Array minimum (0) and maximum (0xffffffff) boundary values", () => {
      const originalCrypto = globalThis.crypto;

      try {
        // Test minimum boundary 0x00000000
        Object.defineProperty(globalThis, "crypto", {
          value: {
            getRandomValues: (arr: Uint32Array) => {
              arr[0] = 0;
              return arr;
            },
          },
          configurable: true,
        });
        assert.strictEqual(getSecureRandom(), 0);

        // Test maximum boundary 0xffffffff
        Object.defineProperty(globalThis, "crypto", {
          value: {
            getRandomValues: (arr: Uint32Array) => {
              arr[0] = 0xffffffff;
              return arr;
            },
          },
          configurable: true,
        });
        const maxVal = getSecureRandom();
        assert.ok(maxVal > 0.99999999);
        assert.ok(maxVal < 1.0);
        assert.strictEqual(maxVal, 0xffffffff / (0xffffffff + 1));
      } finally {
        Object.defineProperty(globalThis, "crypto", {
          value: originalCrypto,
          configurable: true,
        });
      }
    });
  });

  describe("clamp", () => {
    it("clamps values below min to min", () => {
      assert.strictEqual(clamp(-10, 0, 100), 0);
    });

    it("clamps values above max to max", () => {
      assert.strictEqual(clamp(150, 0, 100), 100);
    });

    it("returns value if within range", () => {
      assert.strictEqual(clamp(50, 0, 100), 50);
      assert.strictEqual(clamp(0, 0, 100), 0);
      assert.strictEqual(clamp(100, 0, 100), 100);
    });

    it("handles floating point values and identical min/max", () => {
      assert.strictEqual(clamp(10.5, 0.1, 10.4), 10.4);
      assert.strictEqual(clamp(-0.5, -0.4, 0.5), -0.4);
      assert.strictEqual(clamp(5, 10, 10), 10);
      assert.strictEqual(clamp(15, 10, 10), 10);
    });
  });

  describe("shallowCloneArray", () => {
    it("creates a new shallow copy of an array", () => {
      const original = [1, 2, 3];
      const clone = shallowCloneArray(original);

      assert.deepStrictEqual(clone, original);
      assert.notStrictEqual(clone, original);
    });
  });

  describe("shuffleArray", () => {
    it("returns a new array with the same elements without mutating the original", () => {
      const original = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
      const copy = [...original];

      const shuffled = shuffleArray(original);

      assert.strictEqual(shuffled.length, original.length);
      assert.notStrictEqual(shuffled, original);
      assert.deepStrictEqual(original, copy);

      // Verify all elements exist in shuffled
      const sortedOriginal = [...original].sort();
      const sortedShuffled = [...shuffled].sort();
      assert.deepStrictEqual(sortedShuffled, sortedOriginal);
    });

    it("handles empty arrays and single item arrays", () => {
      assert.deepStrictEqual(shuffleArray([]), []);
      assert.deepStrictEqual(shuffleArray([42]), [42]);
    });
  });

  describe("randomUtils", () => {
    it("randomItem returns an element from the array", () => {
      const arr = ["a", "b", "c"];
      for (let i = 0; i < 20; i++) {
        const item = randomUtils.randomItem(arr);
        assert.ok(arr.includes(item));
      }
    });

    it("randomItem returns undefined for empty array", () => {
      assert.strictEqual(randomUtils.randomItem([]), undefined);
    });

    it("randomRange returns a number within [min, max)", () => {
      const min = 10;
      const max = 20;
      for (let i = 0; i < 50; i++) {
        const val = randomUtils.randomRange(min, max);
        assert.ok(val >= min && val < max);
      }
    });

    it("randomRange handles identical min and max as well as negative ranges", () => {
      assert.strictEqual(randomUtils.randomRange(5, 5), 5);
      const negVal = randomUtils.randomRange(-20, -10);
      assert.ok(negVal >= -20 && negVal < -10);
    });

    it("randomInt returns an integer within [min, max)", () => {
      const min = 5;
      const max = 15;
      for (let i = 0; i < 50; i++) {
        const val = randomUtils.randomInt(min, max);
        assert.ok(Number.isInteger(val));
        assert.ok(val >= min && val < max);
      }
    });

    it("randomInt handles zero range min === max and negative range", () => {
      assert.strictEqual(randomUtils.randomInt(10, 10), 10);
      const negInt = randomUtils.randomInt(-10, -5);
      assert.ok(Number.isInteger(negInt));
      assert.ok(negInt >= -10 && negInt < -5);
    });

    it("randomBool yields both false and true across opposing random values", () => {
      const originalCrypto = globalThis.crypto;
      const samples = [0x40000000, 0xc0000000]; // 0.25 and 0.75
      let index = 0;
      try {
        Object.defineProperty(globalThis, "crypto", {
          value: {
            getRandomValues: (arr: Uint32Array) => {
              arr[0] = samples[index++ % samples.length];
              return arr;
            },
          },
          configurable: true,
        });
        const results = new Set<boolean>([
          randomUtils.randomBool(),
          randomUtils.randomBool(),
        ]);
        assert.strictEqual(results.has(false), true);
        assert.strictEqual(results.has(true), true);
      } finally {
        Object.defineProperty(globalThis, "crypto", {
          value: originalCrypto,
          configurable: true,
        });
      }
    });

    it("randomBool evaluates threshold strictly (> 0.5 is true, <= 0.5 is false)", () => {
      const originalCrypto = globalThis.crypto;
      try {
        // Value <= 0.5 yields false
        Object.defineProperty(globalThis, "crypto", {
          value: {
            getRandomValues: (arr: Uint32Array) => {
              arr[0] = 0x80000000; // exactly 0.5
              return arr;
            },
          },
          configurable: true,
        });
        assert.strictEqual(randomUtils.randomBool(), false);

        // Value > 0.5 yields true
        Object.defineProperty(globalThis, "crypto", {
          value: {
            getRandomValues: (arr: Uint32Array) => {
              arr[0] = 0x80000001; // > 0.5
              return arr;
            },
          },
          configurable: true,
        });
        assert.strictEqual(randomUtils.randomBool(), true);
      } finally {
        Object.defineProperty(globalThis, "crypto", {
          value: originalCrypto,
          configurable: true,
        });
      }
    });

    it("generateConfettiParticle creates particle properties correctly", () => {
      const colors = ["red", "blue", "green"];
      const particle = randomUtils.generateConfettiParticle(123, colors);

      assert.strictEqual(particle.id, 123);
      assert.ok(particle.x >= 0 && particle.x < 100);
      assert.ok(colors.includes(particle.color));
      assert.ok(particle.delay >= 0 && particle.delay < 0.5);
      assert.ok(particle.rotation >= 0 && particle.rotation < 360);
      assert.ok(particle.scale >= 0.5 && particle.scale < 1.0);
      assert.strictEqual(typeof particle.isRounded, "boolean");
    });

    it("generateConfettiParticle handles single-color array and empty color array safely", () => {
      const singleColorParticle = randomUtils.generateConfettiParticle(1, ["purple"]);
      assert.strictEqual(singleColorParticle.color, "purple");

      const emptyColorParticle = randomUtils.generateConfettiParticle(2, []);
      assert.strictEqual(emptyColorParticle.color, undefined);
    });

    it("generateCursorStar creates cursor star properties correctly", () => {
      const star = randomUtils.generateCursorStar(100, 200, 456);

      assert.strictEqual(star.id, 456);
      assert.strictEqual(star.x, 100);
      assert.strictEqual(star.y, 200);
      assert.strictEqual(star.opacity, 1);
      assert.ok(star.scale >= 0.5 && star.scale < 1.5);
    });

    it("calculates deterministic range and particle outputs when mocked", () => {
      const originalCrypto = globalThis.crypto;
      try {
        // Mock getSecureRandom to return 0.5
        Object.defineProperty(globalThis, "crypto", {
          value: {
            getRandomValues: (arr: Uint32Array) => {
              arr[0] = 0x80000000; // Exact 0.5
              return arr;
            },
          },
          configurable: true,
        });

        assert.strictEqual(randomUtils.randomRange(10, 20), 15);
        assert.strictEqual(randomUtils.randomInt(10, 20), 15);
        assert.strictEqual(randomUtils.randomBool(), false); // 0.5 > 0.5 is false

        const particle = randomUtils.generateConfettiParticle(1, ["#fff"]);
        assert.strictEqual(particle.x, 50);
        assert.strictEqual(particle.delay, 0.25);
        assert.strictEqual(particle.rotation, 180);
        assert.strictEqual(particle.scale, 0.75);

        const star = randomUtils.generateCursorStar(10, 20, 2);
        assert.strictEqual(star.scale, 1.0);
      } finally {
        Object.defineProperty(globalThis, "crypto", {
          value: originalCrypto,
          configurable: true,
        });
      }
    });
  });
});
});

describe("validation.test.ts", () => {
describe("validation utility", () => {
  describe("createValidator", () => {
    it("handles fields not included in validation rules without errors", () => {
      const validator = createValidator({
        title: { required: true },
      });

      const result = validator({
        title: "Inception",
        untrackedField: "some extra payload value",
        anotherUntracked: 12345,
      });

      assert.equal(result.isValid, true);
      assert.deepEqual(result.errors, {});
      assert.deepEqual(result.fieldErrors, []);
    });

    it("evaluates rule conditions in sequence and stops on first violation per field", () => {
      const validator = createValidator({
        field: {
          required: true,
          minLength: 5,
          pattern: /^[a-z]+$/,
        },
      });

      // Violates required
      const reqResult = validator({ field: "" });
      assert.equal(reqResult.errors.field, "field is required");

      // Violates minLength (length 3 < 5)
      const minResult = validator({ field: "abc" });
      assert.equal(minResult.errors.field, "field must be at least 5 characters");

      // Violates pattern
      const patternResult = validator({ field: "ABCDE" });
      assert.equal(patternResult.errors.field, "field format is invalid");
    });

    it("validates required fields", () => {
      const validator = createValidator({
        title: { required: true },
        description: { required: true, message: "Description is mandatory" },
      });

      const invalidResult = validator({ title: "", description: "   " });
      assert.equal(invalidResult.isValid, false);
      assert.equal(invalidResult.errors.title, "title is required");
      assert.equal(invalidResult.errors.description, "Description is mandatory");
      assert.deepEqual(invalidResult.fieldErrors, [
        "title is required",
        "Description is mandatory",
      ]);

      const validResult = validator({
        title: "Movie Night",
        description: "Watching Nosferatu",
      });
      assert.equal(validResult.isValid, true);
      assert.deepEqual(validResult.errors, {});
      assert.deepEqual(validResult.fieldErrors, []);
    });

    it("skips non-required empty fields", () => {
      const validator = createValidator({
        bio: { required: false, minLength: 10 },
      });

      const resultEmpty = validator({ bio: "" });
      assert.equal(resultEmpty.isValid, true);

      const resultWhitespace = validator({ bio: "   " });
      assert.equal(resultWhitespace.isValid, true);

      const resultNull = validator({ bio: null });
      assert.equal(resultNull.isValid, true);
    });

    it("handles non-string raw values safely", () => {
      const validator = createValidator({
        age: { required: true, minLength: 2 },
        active: { required: false, minLength: 4 },
        missing: { required: false, minLength: 3 },
        count: { required: true },
        flag: { required: true },
      });

      const resultNum = validator({ age: 25, active: true, missing: undefined, count: 10, flag: "true" });
      assert.equal(resultNum.isValid, true);

      const resultFalsyRequired = validator({ age: 25, count: 0, flag: false });
      assert.equal(resultFalsyRequired.isValid, false);
      assert.equal(resultFalsyRequired.errors.count, "count is required");
      assert.equal(resultFalsyRequired.errors.flag, "flag is required");

      const resultShortNum = validator({ age: 5, count: 10, flag: "true" });
      assert.equal(resultShortNum.isValid, false);
      assert.equal(resultShortNum.errors.age, "age must be at least 2 characters");
    });

    it("sanitizes control characters before measuring minLength and maxLength", () => {
      const validator = createValidator({
        code: { maxLength: 3 },
        secret: { minLength: 5 },
      });

      // "a\x00b\x01c\x02d" sanitized becomes "abcd" (len 4 -> > 3)
      const resultMax = validator({ code: "a\x00b\x01c\x02d" });
      assert.equal(resultMax.isValid, false);
      assert.equal(resultMax.errors.code, "code exceeds maximum length of 3 characters");

      // "  hello\x07  " sanitized becomes "hello" (len 5 -> >= 5)
      const resultMin = validator({ secret: "  hello\x07  " });
      assert.equal(resultMin.isValid, true);
    });

    it("validates maxLength", () => {
      const validator = createValidator({
        code: { maxLength: 3 },
        tag: { maxLength: 3, message: "Tag too long" },
      });

      const invalidResult = validator({ code: "abcd", tag: "1234" });
      assert.equal(invalidResult.isValid, false);
      assert.equal(invalidResult.errors.code, "code exceeds maximum length of 3 characters");
      assert.equal(invalidResult.errors.tag, "Tag too long");

      const validResult = validator({ code: "abc", tag: "12" });
      assert.equal(validResult.isValid, true);
    });

    it("validates minLength", () => {
      const validator = createValidator({
        pass: { minLength: 6 },
        pin: { minLength: 4, message: "PIN is too short" },
      });

      const invalidResult = validator({ pass: "12345", pin: "12" });
      assert.equal(invalidResult.isValid, false);
      assert.equal(invalidResult.errors.pass, "pass must be at least 6 characters");
      assert.equal(invalidResult.errors.pin, "PIN is too short");

      const validResult = validator({ pass: "123456", pin: "1234" });
      assert.equal(validResult.isValid, true);
    });

    it("validates pattern", () => {
      const validator = createValidator({
        code: { pattern: /^[A-Z]{3}$/ },
        zip: { pattern: /^\d{5}$/, message: "Invalid ZIP code" },
      });

      const invalidResult = validator({ code: "abc", zip: "123" });
      assert.equal(invalidResult.isValid, false);
      assert.equal(invalidResult.errors.code, "code format is invalid");
      assert.equal(invalidResult.errors.zip, "Invalid ZIP code");

      const validResult = validator({ code: "ABC", zip: "12345" });
      assert.equal(validResult.isValid, true);
    });

    it("supports custom validation rules", () => {
      const validator = createValidator({
        evenNumber: {
          custom: (val) => (Number(val) % 2 !== 0 ? "Must be an even number" : null),
        },
      });

      const invalidResult = validator({ evenNumber: "5" });
      assert.equal(invalidResult.isValid, false);
      assert.equal(invalidResult.errors.evenNumber, "Must be an even number");

      const validResult = validator({ evenNumber: "4" });
      assert.equal(validResult.isValid, true);
    });

    it("sanitizes control characters before running pattern and custom checks", () => {
      const validator = createValidator({
        title: {
          maxLength: 10,
          pattern: /^[a-zA-Z\s]+$/,
          custom: (val) => (val === "hello" ? null : "Must equal hello"),
        },
      });

      // "  hello\x07  " is sanitized by sanitizeInput to "hello" (length 5, matching pattern)
      const result = validator({ title: "  hello\x07  " });
      assert.equal(result.isValid, true);
    });

    it("evaluates custom rule returning null as valid and custom rule returning string as invalid", () => {
      const validator = createValidator({
        username: {
          custom: (val) => (val === "admin" ? "Reserved username" : null),
        },
      });

      const invalidResult = validator({ username: "admin" });
      assert.equal(invalidResult.isValid, false);
      assert.equal(invalidResult.errors.username, "Reserved username");

      const validResult = validator({ username: "john_doe" });
      assert.equal(validResult.isValid, true);
    });
  });

  describe("ValidationPatterns", () => {
    it("validates ValidationPatterns edge cases", () => {
      // Email edge cases
      assert.equal(ValidationPatterns.email.test("user name@example.com"), false);
      assert.equal(ValidationPatterns.email.test("user@example@com"), false);
      assert.equal(ValidationPatterns.email.test(""), false);

      // URL edge cases
      assert.equal(ValidationPatterns.url.test("javascript:alert(1)"), false);
      assert.equal(ValidationPatterns.url.test("//example.com"), false);

      // Alphanumeric edge cases
      assert.equal(ValidationPatterns.alphanumeric.test("abc 123"), false);

      // Numeric edge cases
      assert.equal(ValidationPatterns.numeric.test("-123"), false);
      assert.equal(ValidationPatterns.numeric.test("12.34"), false);

      // Phone edge cases
      assert.equal(ValidationPatterns.phone.test("call-me-123"), false);

      // Slug edge cases
      assert.equal(ValidationPatterns.slug.test("-slug-start"), false);
      assert.equal(ValidationPatterns.slug.test("slug-end-"), false);
      assert.equal(ValidationPatterns.slug.test("slug--double"), false);
    });

    it("validates email pattern correctly", () => {
      assert.ok(ValidationPatterns.email.test("user@example.com"));
      assert.ok(ValidationPatterns.email.test("a.b+c@domain.co.uk"));
      assert.equal(ValidationPatterns.email.test("invalid-email"), false);
      assert.equal(ValidationPatterns.email.test("user@domain"), false);
    });

    it("validates url pattern correctly", () => {
      assert.ok(ValidationPatterns.url.test("http://example.com"));
      assert.ok(ValidationPatterns.url.test("https://sub.domain.org/path?q=1"));
      assert.equal(ValidationPatterns.url.test("ftp://example.com"), false);
      assert.equal(ValidationPatterns.url.test("just-text"), false);
    });

    it("validates alphanumeric pattern correctly", () => {
      assert.ok(ValidationPatterns.alphanumeric.test("User123"));
      assert.equal(ValidationPatterns.alphanumeric.test("user_name"), false);
      assert.equal(ValidationPatterns.alphanumeric.test("user!"), false);
    });

    it("validates numeric pattern correctly", () => {
      assert.ok(ValidationPatterns.numeric.test("12345"));
      assert.equal(ValidationPatterns.numeric.test("12a34"), false);
    });

    it("validates phone pattern correctly", () => {
      assert.ok(ValidationPatterns.phone.test("+1 (555) 019-2834"));
      assert.ok(ValidationPatterns.phone.test("1234567890"));
      assert.equal(ValidationPatterns.phone.test("phone#123"), false);
    });

    it("validates slug pattern correctly", () => {
      assert.ok(ValidationPatterns.slug.test("my-movie-title"));
      assert.ok(ValidationPatterns.slug.test("movie123"));
      assert.equal(ValidationPatterns.slug.test("My-Movie"), false);
      assert.equal(ValidationPatterns.slug.test("movie_title"), false);
    });
  });

  describe("CommonRules & Predefined Validators", () => {
    it("validates boundary conditions for validatePlace and validateMemory", () => {
      // validatePlace boundary tests
      const exactPlace = validatePlace({
        name: "A".repeat(100),
        notes: "B".repeat(500),
      });
      assert.equal(exactPlace.isValid, true);

      const overPlace = validatePlace({
        name: "A".repeat(101),
        notes: "B".repeat(501),
      });
      assert.equal(overPlace.isValid, false);
      assert.equal(overPlace.errors.name, "Place name must be 100 characters or less");
      assert.equal(overPlace.errors.notes, "Notes must be 500 characters or less");

      // validateMemory boundary tests
      const exactMemory = validateMemory({
        note: "C".repeat(500),
        movieTitle: "D".repeat(MAX_MOVIE_TITLE_LENGTH),
        author: "E".repeat(MAX_AUTHOR_LENGTH),
      });
      assert.equal(exactMemory.isValid, true);

      const overMemory = validateMemory({
        note: "C".repeat(501),
        movieTitle: "D".repeat(MAX_MOVIE_TITLE_LENGTH + 1),
        author: "E".repeat(MAX_AUTHOR_LENGTH + 1),
      });
      assert.equal(overMemory.isValid, false);
      assert.equal(overMemory.errors.note, "note exceeds maximum length of 500 characters");
      assert.equal(overMemory.errors.movieTitle, `movieTitle exceeds maximum length of ${MAX_MOVIE_TITLE_LENGTH} characters`);
      assert.equal(overMemory.errors.author, `author exceeds maximum length of ${MAX_AUTHOR_LENGTH} characters`);
    });

    it("validates validateMemory duplicate invalid mentions handling", () => {
      const duplicateMentionsMemory = validateMemory({
        note: "Hello @bad1 and @bad1 and @bad2",
        movieTitle: "Matrix",
        author: "Neo",
      });
      assert.equal(duplicateMentionsMemory.isValid, false);
      assert.equal(
        duplicateMentionsMemory.errors.note,
        "Invalid mentions: @bad1, @bad1, @bad2. Only @aaron and @electra are allowed."
      );
    });

    it("validates CommonRules configurations", () => {
      const requiredValidator = createValidator({ field: CommonRules.required });
      assert.equal(requiredValidator({ field: "" }).isValid, false);
      assert.equal(requiredValidator({ field: "value" }).isValid, true);

      const emailValidator = createValidator({ email: CommonRules.email });
      assert.equal(emailValidator({ email: "" }).isValid, false);
      assert.equal(emailValidator({ email: "invalid" }).isValid, false);
      assert.equal(
        emailValidator({ email: "invalid" }).errors.email,
        "Please enter a valid email address",
      );
      assert.equal(emailValidator({ email: "test@example.com" }).isValid, true);

      const urlValidator = createValidator({ url: CommonRules.url });
      assert.equal(urlValidator({ url: "" }).isValid, true); // not required
      assert.equal(urlValidator({ url: "ftp://test.com" }).isValid, false);
      assert.equal(
        urlValidator({ url: "ftp://test.com" }).errors.url,
        "Please enter a valid URL starting with http:// or https://",
      );
      assert.equal(urlValidator({ url: "https://test.com" }).isValid, true);

      const usernameValidator = createValidator({ username: CommonRules.username });
      assert.equal(usernameValidator({ username: "ab" }).isValid, false);
      assert.equal(usernameValidator({ username: "valid123" }).isValid, true);

      const passwordValidator = createValidator({ password: CommonRules.password });
      assert.equal(passwordValidator({ password: "short" }).isValid, false);
      assert.equal(passwordValidator({ password: "pass12345" }).isValid, true);

      const notesValidator = createValidator({ notes: CommonRules.notes });
      assert.equal(notesValidator({ notes: "" }).isValid, true);
      assert.equal(notesValidator({ notes: "a".repeat(501) }).isValid, false);
    });

    it("validates boundary conditions for username and password rules", () => {
      const usernameValidator = createValidator({ username: CommonRules.username });
      assert.equal(usernameValidator({ username: "abc" }).isValid, true);
      assert.equal(usernameValidator({ username: "a".repeat(20) }).isValid, true);
      assert.equal(usernameValidator({ username: "a".repeat(21) }).isValid, false);
      assert.equal(usernameValidator({ username: "user_name" }).isValid, false);

      const passwordValidator = createValidator({ password: CommonRules.password });
      assert.equal(passwordValidator({ password: "1234567" }).isValid, false);
      assert.equal(passwordValidator({ password: "12345678" }).isValid, true);
    });

    it("validates place using validatePlace", () => {
      const validPlace = validatePlace({
        name: "Cinema Paradiso",
        notes: "Great theater",
      });
      assert.equal(validPlace.isValid, true);

      const invalidPlace = validatePlace({
        name: "",
        notes: "a".repeat(501),
      });
      assert.equal(invalidPlace.isValid, false);
      assert.equal(invalidPlace.errors.name, "Place name must be 100 characters or less");
      assert.equal(invalidPlace.errors.notes, "Notes must be 500 characters or less");
    });

    it("validates memory using validateMemory", () => {
      const validMemory = validateMemory({
        note: "Movie night with @aaron and @ELECTRA!",
        movieTitle: "The Matrix",
        author: "Aaron",
      });
      assert.equal(validMemory.isValid, true);

      const invalidMentionsMemory = validateMemory({
        note: "Hey @john, @bob, and @aaron!",
        movieTitle: "Inception",
        author: "Electra",
      });
      assert.equal(invalidMentionsMemory.isValid, false);
      assert.equal(
        invalidMentionsMemory.errors.note,
        "Invalid mentions: @john, @bob. Only @aaron and @electra are allowed.",
      );

      const noMentionsMemory = validateMemory({
        note: "Just a movie night note without mentions",
        movieTitle: "Interstellar",
        author: "Electra",
      });
      assert.equal(noMentionsMemory.isValid, true);
    });

    it("validates validateMemory edge cases including case insensitivity and missing required fields", () => {
      const validCaseInsensitive = validateMemory({
        note: "Note for @AARON and @Electra",
        movieTitle: "Dune",
        author: "Paul",
      });
      assert.equal(validCaseInsensitive.isValid, true);

      const invalidMentions = validateMemory({
        note: "Note for @unknownUser",
        movieTitle: "Dune",
        author: "Paul",
      });
      assert.equal(invalidMentions.isValid, false);
      assert.equal(
        invalidMentions.errors.note,
        "Invalid mentions: @unknownUser. Only @aaron and @electra are allowed."
      );

      const missingFields = validateMemory({
        note: "Note with no movieTitle or author",
        movieTitle: "",
        author: "",
      });
      assert.equal(missingFields.isValid, false);
      assert.equal(missingFields.errors.movieTitle, "movieTitle is required");
      assert.equal(missingFields.errors.author, "author is required");
    });

    it("checks limits for movieTitle, messageContent, messageAuthor", () => {
      const validator = createValidator({
        title: CommonRules.movieTitle,
        message: CommonRules.messageContent,
        author: CommonRules.messageAuthor,
      });

      const validResult = validator({
        title: "A".repeat(MAX_MOVIE_TITLE_LENGTH),
        message: "B".repeat(MAX_MESSAGE_LENGTH),
        author: "C".repeat(MAX_AUTHOR_LENGTH),
      });
      assert.equal(validResult.isValid, true);

      const invalidResult = validator({
        title: "A".repeat(MAX_MOVIE_TITLE_LENGTH + 1),
        message: "B".repeat(MAX_MESSAGE_LENGTH + 1),
        author: "C".repeat(MAX_AUTHOR_LENGTH + 1),
      });
      assert.equal(invalidResult.isValid, false);
      assert.equal(invalidResult.errors.title, `Movie title must be ${MAX_MOVIE_TITLE_LENGTH} characters or less`);
      assert.equal(invalidResult.errors.message, `Message must be ${MAX_MESSAGE_LENGTH} characters or less`);
      assert.equal(invalidResult.errors.author, `Author name must be ${MAX_AUTHOR_LENGTH} characters or less`);
    });
  });

  describe("validateAndThrow", () => {
    const dummyValidator = createValidator({
      field: { required: true, message: "Field is required!" },
    });

    it("returns validation result when valid", () => {
      const result = validateAndThrow(dummyValidator, { field: "value" });
      assert.equal(result.isValid, true);
    });

    it("throws Error when invalid", () => {
      assert.throws(
        () => validateAndThrow(dummyValidator, { field: "" }),
        {
          name: "Error",
          message: "Field is required!",
        },
      );
    });

    it("throws Error with the first error message when multiple fields fail validation", () => {
      const multiValidator = createValidator({
        fieldA: { required: true, message: "Field A is required" },
        fieldB: { required: true, message: "Field B is required" },
      });

      assert.throws(
        () => validateAndThrow(multiValidator, { fieldA: "", fieldB: "" }),
        {
          name: "Error",
          message: "Field A is required",
        }
      );
    });

    it("throws fallback message when validator error map is empty despite isValid being false", () => {
      const customValidator = () => ({
        isValid: false,
        errors: {},
        fieldErrors: [],
      });

      assert.throws(
        () => validateAndThrow(customValidator, {}),
        {
          name: "Error",
          message: "Validation failed",
        },
      );
    });
  });

  describe("API & console error diagnostics", () => {
    it("readApiError extracts requestId, code, and combines generic 500 message with fallback", async () => {
      const response = new Response(
        JSON.stringify({
          error: "Internal Server Error",
          message: "Internal server error.",
          code: "ECONNREFUSED",
          requestId: "req_abc_123",
        }),
        {
          status: 500,
          headers: {
            "Content-Type": "application/json",
            "X-Request-Id": "req_abc_123",
          },
        },
      );

      const err = await readApiError(
        response,
        "Failed to update profile session.",
        { method: "POST", endpoint: "/api/session/profile" },
      );
      assert.ok(err instanceof ApiRequestError);
      assert.strictEqual(err.status, 500);
      assert.strictEqual(err.code, "ECONNREFUSED");
      assert.strictEqual(err.requestId, "req_abc_123");
      assert.strictEqual(err.endpoint, "/api/session/profile");
      assert.strictEqual(err.method, "POST");
      assert.ok(err.message.includes("Failed to update profile session."));
      assert.ok(err.message.includes("HTTP 500"));
      assert.ok(err.message.includes("ECONNREFUSED"));
      assert.ok(err.message.includes("req_abc_123"));
    });

    it("readApiErrorMessage extracts clean text snippet from non-JSON HTML/text 500 responses", async () => {
      const response = new Response(
        "<html><body><h1>FUNCTION_INVOCATION_FAILED</h1><p>A server error occurred.</p></body></html>",
        {
          status: 500,
          headers: {
            "Content-Type": "text/html",
            "X-Request-Id": "req_vercel_99",
          },
        },
      );

      const message = await readApiErrorMessage(
        response,
        "Failed to update profile session.",
      );
      assert.ok(message.includes("Failed to update profile session."));
      assert.ok(message.includes("FUNCTION_INVOCATION_FAILED"));
      assert.ok(message.includes("req_vercel_99"));
      assert.ok(!message.includes("<h1>"));
    });

    it("consoleError extracts nested ApiRequestError cause metadata into client history", async (t) => {
      const consoleMock = t.mock.method(console, "error", () => {});
      const apiErr = new ApiRequestError("Failed to update profile session. (HTTP 500)", {
        status: 500,
        code: "SESSION_SIGNING_SECRET_MISSING",
        requestId: "req_nested_1",
        endpoint: "/api/session/profile",
        method: "POST",
      });
      const wrapped = new Error(apiErr.message, { cause: apiErr });

      consoleError("Profile selection failed:", wrapped, { module: "ProfilePinProvider" });

      assert.strictEqual(consoleMock.mock.calls.length, 1);
      const loggedPrefix = String(consoleMock.mock.calls[0].arguments[0]);
      assert.ok(loggedPrefix.includes("HTTP 500"));
      assert.ok(loggedPrefix.includes("POST /api/session/profile"));
      assert.ok(loggedPrefix.includes("code=SESSION_SIGNING_SECRET_MISSING"));
      assert.ok(loggedPrefix.includes("req=req_nested_1"));

      const latest = getClientErrorReportHistory()[0];
      assert.strictEqual(latest.status, 500);
      assert.strictEqual(latest.requestId, "req_nested_1");
      assert.strictEqual(latest.code, "SESSION_SIGNING_SECRET_MISSING");
      assert.strictEqual(latest.endpoint, "/api/session/profile");
    });
  });
});
});
