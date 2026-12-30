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

// Everything after the numbers is ignored, so a pre-release counts as its release.
const numbers = (version: string): number[] => (/\d+(\.\d+)*/.exec(version)?.[0] ?? '').split('.').map(Number);

/** Sorts versions such as "1.31.4" or "v1.18.0", the oldest first. */
export function compareVersions(a: string, b: string): number {
  const [left, right] = [numbers(a), numbers(b)];
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const difference = (left[i] ?? 0) - (right[i] ?? 0);
    if (difference) {
      return difference;
    }
  }
  return 0;
}

export interface EndOfLife {
  passed: boolean;
  text: string;
}

const day = new Intl.DateTimeFormat('en', {dateStyle: 'medium'});

/** When support for a Kubernetes version ends. Undefined if the configuration does not know it. */
export function endOfLife(
  version: string,
  dates: Record<string, string> = {},
  now = new Date(),
): EndOfLife | undefined {
  const known = Object.keys(dates)
    .toSorted(compareVersions)
    .find(candidate => compareVersions(version, candidate) <= 0);
  if (!known) {
    return undefined;
  }
  const date = new Date(dates[known]!);
  const passed = now > date;
  return {
    passed,
    text: `Kubernetes version ${known} ${passed ? 'end-of-life has passed' : 'is going end-of-life'} on ${day.format(date)}.`,
  };
}
