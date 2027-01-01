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
import {applyMergePatch, mergePatchOf} from './merge-patch';

const current = {a: 1, list: ['x', 'y'], map: {k: {v: 1, w: 2}}, off: false};

it('keeps only what changes, and lists as a whole', () => {
  expect(mergePatchOf({a: 1, list: ['x'], map: {k: {v: 1, w: 3}}}, current)).toEqual({list: ['x'], map: {k: {w: 3}}});
  expect(mergePatchOf({a: 1, list: ['x', 'y'], map: {k: {v: 1}}, off: undefined}, current)).toEqual({});
});

it('removes keys with null, but only existing ones', () => {
  expect(mergePatchOf({a: null, b: null, map: {k: null, l: null}}, current)).toEqual({a: null, map: {k: null}});
});

it('sends everything when there is no current value', () => {
  expect(mergePatchOf({map: {k: {v: 1, w: null}}, off: false}, undefined)).toEqual({map: {k: {v: 1}}, off: false});
});

it('applies a patch without changing the original', () => {
  expect(applyMergePatch(current, {a: null, list: [], map: {l: {v: 5}}})).toEqual({
    list: [],
    map: {k: {v: 1, w: 2}, l: {v: 5}},
    off: false,
  });
  expect(current.map).toEqual({k: {v: 1, w: 2}});
});
