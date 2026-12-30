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
import {decodeBase64, encodeBase64, isBase64} from './base64';

it('keeps special characters', () => {
  expect(encodeBase64('ü')).toBe('w7w=');
  expect(decodeBase64(encodeBase64('name: "Größe" 🚀'))).toBe('name: "Größe" 🚀');
});

it('recognises base64', () => {
  expect(isBase64(encodeBase64('{"type": "service_account"}'))).toBe(true);
  expect(isBase64('eyJ0\neXBl')).toBe(true);
  expect(isBase64('{"type": "service_account"}')).toBe(false);
  expect(isBase64('a+b_')).toBe(false);
  expect(isBase64('abcde')).toBe(false);
});
