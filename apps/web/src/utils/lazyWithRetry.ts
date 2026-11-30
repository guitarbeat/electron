import React from "react";
import {
  importWithExponentialBackoff,
  type LazyWithRetryOptions,
} from "./core.ts";

/**
 * Wraps React.lazy with automatic exponential backoff retry logic.
 */
export const lazyWithRetry = <T extends React.ComponentType<unknown>>(
  importFn: () => Promise<{ default: T }>,
  options?: LazyWithRetryOptions,
): React.LazyExoticComponent<T> =>
  React.lazy(() => importWithExponentialBackoff(importFn, options));

export default lazyWithRetry;
