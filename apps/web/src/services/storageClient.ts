import {
  decodeStorageData,
  encodeStorageData,
  readStoredString,
  writeStoredString,
} from "../utils/core.ts";

export interface StoredJsonReadOptions<T> {
  storageKey: string;
  validate: (value: unknown) => value is T;
  clone: (value: T) => T;
  label: string;
}

export interface StoredJsonWriteOptions<T> {
  storageKey: string;
  value: T;
  clone: (value: T) => T;
  label: string;
}

export const readStoredJson = <T>({
  storageKey,
  validate,
  clone,
  label,
}: StoredJsonReadOptions<T>): T | null => {
  const raw = readStoredString(storageKey);
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(decodeStorageData(raw));
    if (validate(parsed)) {
      return clone(parsed);
    }
  } catch (error) {
    console.warn(`Failed to read ${label}.`, error);
  }

  return null;
};

export const writeStoredJson = <T>({
  storageKey,
  value,
  clone,
  label,
}: StoredJsonWriteOptions<T>): T => {
  const nextValue = clone(value);

  if (typeof window !== "undefined") {
    const encoded = encodeStorageData(JSON.stringify(nextValue));
    if (!writeStoredString(storageKey, encoded)) {
      console.warn(`Failed to persist ${label}.`);
    }
  }

  return nextValue;
};
