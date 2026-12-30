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

import {expect, it} from 'vitest';
import {compareVersions, endOfLife} from './versions';

it('compares versions by number', () => {
  expect(['v1.10.0', '1.9.3', '1.10', '1.9.12'].toSorted(compareVersions)).toEqual([
    '1.9.3',
    '1.9.12',
    'v1.10.0',
    '1.10',
  ]);
});

it('finds the end of life of the next known version', () => {
  const dates = {'1.31.99': '2025-10-28', '1.30.99': '2025-06-28'};
  const now = new Date('2025-08-01');
  expect(endOfLife('1.30.4', dates, now)).toMatchObject({passed: true});
  expect(endOfLife('1.31.0', dates, now)).toEqual({
    passed: false,
    text: 'Kubernetes version 1.31.99 is going end-of-life on Oct 28, 2025.',
  });
  expect(endOfLife('1.32.0', dates, now)).toBeUndefined();
});
