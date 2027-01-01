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
import {cronExpression, displayName, labelValue, sshPublicKey} from './validation';

const KEY = `ssh-ed25519 ${btoa('\0\0\0\x0bssh-ed25519\0\0\0 data')}`;

it.each([
  [KEY, true],
  [`${KEY} kim@laptop\n`, true],
  ['', false],
  ['ssh-ed25519', false],
  ['ssh-ed25519 not*base64', false],
  [`ssh-rsa ${btoa('ssh-ed25519')}`, false],
  [`${KEY} one two`, false],
])('SSH key %j: %s', (value, valid) => expect(sshPublicKey.safeParse(value).success).toBe(valid));

it.each([
  ['web-1.prod_a', true],
  ['a', true],
  ['', false],
  ['-web', false],
  ['web.', false],
  ['a'.repeat(63), true],
  ['a'.repeat(64), false],
])('label value %j: %s', (value, valid) => expect(labelValue.safeParse(value).success).toBe(valid));

it.each([
  ['Kim’s laptop (new)', true],
  ['a;b', false],
  ['a\\b', false],
  ["a'b", false],
  ['<b>', false],
])('name %j: %s', (value, valid) => expect(displayName.safeParse(value).success).toBe(valid));

it.each([
  ['0 22 * * *', true],
  ['00 22 1 * *', true],
  ['*/5 8-17 1,15 jan-MAR mon', true],
  ['@daily', true],
  ['@every 6h', true],
  ['', false],
  ['* * * *', false],
  ['0 0 22 * * *', false],
  ['60 * * * *', false],
  ['0 17-8 * * *', false],
  ['*/0 * * * *', false],
  ['*/ * * * *', false],
  ['0 0 mon * *', false],
  ['0 0 * * 7', false],
  ['@sometimes', false],
])('cron expression %j: %s', (value, valid) => expect(cronExpression.safeParse(value).success).toBe(valid));
