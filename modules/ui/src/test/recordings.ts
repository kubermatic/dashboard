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

import type {CreateClusterSpec} from '@/api/generated';
import type {Provider} from '@/lib/clusters';

interface Recording {
  /** What was entered into the wizard of the classic UI, in this order. */
  fields: {step: string; label: string; value: string}[];
  /** Requests for options, with the headers that carry the credentials. */
  lookups: [url: string, headers: Record<string, string>][];
  requests: {method: string; path: string; body: CreateClusterSpec}[];
}

/** Which fields were filled in: only the required ones, all of them, or a preset instead of credentials. */
export type RecordingMode = 'min' | 'full' | 'preset';

const RECORDINGS = import.meta.glob<Recording>('./recordings/*.json', {eager: true, import: 'default'});

/** What the classic UI sent to the API for a new cluster. */
export function recording(provider: Provider, mode: RecordingMode): Recording & {body: CreateClusterSpec} {
  const data = RECORDINGS[`./recordings/${provider}-${mode}.json`];
  if (!data) {
    throw new Error(`There is no recording of ${provider} (${mode})`);
  }
  return {...data, body: data.requests.find(({path}) => path.endsWith('/clusters'))!.body};
}

/**
 * Removes what the API reads like a missing value: null, empty texts, lists and objects. `false` and 0 stay, because the
 * API tells them apart from a missing value in places.
 */
export function withoutEmpty(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.length ? value.map(withoutEmpty) : undefined;
  }
  if (value && typeof value === 'object') {
    const entries = Object.entries(value)
      .map(([key, entry]) => [key, withoutEmpty(entry)] as const)
      .filter(([, entry]) => entry !== undefined);
    return entries.length ? Object.fromEntries(entries) : undefined;
  }
  return value === null || value === '' ? undefined : value;
}
