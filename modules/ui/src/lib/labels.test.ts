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
import {labelErrors, toLabels} from './labels';

const errorOf = (key: string, value = ''): unknown => labelErrors([{key, value}], ['project-id'])?.[0];

it('accepts what Kubernetes accepts', () => {
  expect(errorOf('team', 'shop')).toBeUndefined();
  expect(errorOf('example.com/team', '')).toBeUndefined();
  expect(errorOf('a'.repeat(63))).toBeUndefined();
});

it('explains what is wrong with a label', () => {
  expect(errorOf('-team')).toMatchObject({key: 'Name not allowed.'});
  expect(errorOf('a'.repeat(64))).toMatchObject({key: 'Name is too long.'});
  expect(errorOf('Example/team')).toMatchObject({key: 'Prefix not allowed.'});
  expect(errorOf('/team')).toMatchObject({key: 'Prefix not allowed.'});
  expect(errorOf('project-id')).toMatchObject({key: 'Restricted label name.'});
  expect(errorOf('', 'shop')).toMatchObject({key: 'Required'});
  expect(errorOf('team', 'a b')).toMatchObject({value: 'Value not allowed.'});
  expect(errorOf('team', 'a'.repeat(64))).toMatchObject({value: 'Value is too long.'});
});

it('reports every use of a duplicate key', () => {
  const pairs = [
    {key: 'team', value: 'a'},
    {key: 'env', value: ''},
    {key: 'team', value: 'b'},
  ];
  expect(labelErrors(pairs)?.map(error => error?.key)).toEqual(['Key is not unique.', undefined, 'Key is not unique.']);
});

it('ignores empty rows', () => {
  expect(labelErrors([{key: '', value: ''}])).toBeUndefined();
  expect(
    toLabels([
      {key: '', value: ''},
      {key: 'team', value: 'a'},
    ]),
  ).toEqual({team: 'a'});
});
