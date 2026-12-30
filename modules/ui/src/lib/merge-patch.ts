// Copyright 2026 The Kubermatic Kubernetes Platform contributors.
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

import {hashKey} from '@tanstack/react-query';

/** A JSON merge patch (RFC 7386): null removes a key, and lists are replaced as a whole. */
export type MergePatch<T> = T extends readonly unknown[]
  ? T
  : T extends object
    ? {[K in keyof T]?: MergePatch<T[K]> | null}
    : T;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The part of a change that differs from the current value. */
export function mergePatchOf(change: object, current: unknown): Json {
  const base = isObject(current) ? current : {};
  const patch: Json = {};
  for (const [key, value] of Object.entries(change) as [string, unknown][]) {
    const old = base[key] ?? undefined;
    if (isObject(value)) {
      const nested = mergePatchOf(value, old);
      if (old === undefined || Object.keys(nested).length > 0) {
        patch[key] = nested;
      }
    } else if (value !== undefined && hashKey([value ?? undefined]) !== hashKey([old])) {
      patch[key] = value;
    }
  }
  return patch;
}

export function applyMergePatch(target: unknown, patch: object): Json {
  const result: Json = isObject(target) ? {...target} : {};
  for (const [key, value] of Object.entries(patch) as [string, unknown][]) {
    if (value === null) {
      delete result[key];
    } else {
      result[key] = isObject(value) ? applyMergePatch(result[key], value) : value;
    }
  }
  return result;
}

/** A patch that turns the old object into the new one: contains all of the new one, and null for what it lacks. */
export function replacePatch(next: object, old: unknown): Json {
  const patch: Json = {...next};
  for (const [key, value] of Object.entries(isObject(old) ? old : {})) {
    const replacement = patch[key];
    if (replacement === undefined) {
      patch[key] = null;
    } else if (isObject(replacement)) {
      patch[key] = replacePatch(replacement, value);
    }
  }
  return patch;
}
