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
import type {KeyValueError, KeyValuePair} from '@kubermatic/ui-kit';

// The rules of Kubernetes, see
// https://kubernetes.io/docs/concepts/overview/working-with-objects/labels/#syntax-and-character-set
const NAME = /^([A-Za-z0-9][-A-Za-z0-9_.]*)?[A-Za-z0-9]$/;
const PREFIX = /^[a-z0-9]([-a-z0-9]*[a-z0-9])?(\.[a-z0-9]([-a-z0-9]*[a-z0-9])?)*$/;
const MAX_NAME = 63;
const MAX_PREFIX = 253;

/** The API sends null for some labels that are not set. */
export function toPairs(labels?: Record<string, string> | null): KeyValuePair[] {
  return Object.entries(labels ?? {}).map(([key, value]) => ({key, value}));
}

/** Leaves out rows that the user added but did not fill in. */
export function toLabels(pairs: readonly KeyValuePair[]): Record<string, string> {
  return Object.fromEntries(pairs.filter(({key}) => key).map(({key, value}) => [key, value]));
}

/** For summaries. */
export const toTexts = (labels: Record<string, string> = {}): string[] =>
  Object.entries(labels).map(([key, value]) => (value ? `${key}: ${value}` : key));

/** Errors by row, or undefined when all labels are valid. Restricted keys are used by KKP itself. */
export function labelErrors(
  pairs: readonly KeyValuePair[],
  restricted: readonly string[] = [],
): (KeyValueError | undefined)[] | undefined {
  const errors = pairs.map(({key, value}) => {
    const error: KeyValueError = {};
    if (key || value) {
      error.key = pairs.filter(pair => pair.key === key).length > 1 ? 'Key is not unique.' : keyError(key, restricted);
      error.value = valueError(value);
    }
    return error.key || error.value ? error : undefined;
  });
  return errors.some(Boolean) ? errors : undefined;
}

function keyError(key: string, restricted: readonly string[]): string | undefined {
  if (!key) {
    return 'Required';
  }
  if (restricted.includes(key)) {
    return 'Restricted label name.';
  }
  const slash = key.indexOf('/');
  const prefix = key.slice(0, Math.max(slash, 0));
  const name = key.slice(slash + 1);
  if (prefix.length > MAX_PREFIX) {
    return 'Prefix is too long.';
  }
  if (slash >= 0 && !PREFIX.test(prefix)) {
    return 'Prefix not allowed.';
  }
  if (name.length > MAX_NAME) {
    return 'Name is too long.';
  }
  return NAME.test(name) ? undefined : 'Name not allowed.';
}

function valueError(value: string): string | undefined {
  if (value.length > MAX_NAME) {
    return 'Value is too long.';
  }
  return !value || NAME.test(value) ? undefined : 'Value not allowed.';
}

/** Like `labelErrors`, for tags of a cloud provider. They only need a unique key. */
export function tagErrors(pairs: readonly KeyValuePair[]): (KeyValueError | undefined)[] | undefined {
  const errors = pairs.map(({key, value}): KeyValueError | undefined => {
    if (!key) {
      return value ? {key: 'Required'} : undefined;
    }
    return pairs.filter(pair => pair.key === key).length > 1 ? {key: 'Key is not unique.'} : undefined;
  });
  return errors.some(Boolean) ? errors : undefined;
}
