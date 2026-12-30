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
import {brandTokens, classicVariables, headerStyle, readableOn} from './branding';

it('picks readable text for a brand colour', () => {
  expect(readableOn('#ffe000')).toBe('#001128');
  expect(readableOn('#003366')).toBe('#ffffff');
  expect(readableOn('var(--x)')).toBe('#ffffff');
});

it('changes only the colours that are configured', () => {
  expect(brandTokens()).toEqual({light: {}, dark: {}});
  expect(brandTokens({colors: {primary: '#ffe000'}}).light).toMatchObject({
    primary: '#ffe000',
    'primary-foreground': '#001128',
  });
});

it('derives the header text from the header background', () => {
  expect(headerStyle()).toEqual({});
  expect(headerStyle({colors: {header_bg: '#ffffff'}})).toMatchObject({'--foreground': '#001128'});
  expect(headerStyle({colors: {header_bg: '#ffffff', header_text: '#333333'}})).toMatchObject({color: '#333333'});
});

it('translates the variables of a classic stylesheet', () => {
  const css: Record<string, string> = {
    '--km-color-primary': ' #ffe000',
    '--km-color-background': '#101010',
    '--km-color-background-app-bar': '#333333',
  };
  const branding = classicVariables(name => css[name] ?? '');
  expect(branding.colors).toEqual({primary: '#ffe000', header_bg: '#333333'});
  // The stylesheet sets no text colour. The kit's dark text would be unreadable here.
  expect(branding.tokens).toMatchObject({background: '#101010', foreground: '#ffffff'});
  expect(brandTokens(branding).dark).toMatchObject({primary: '#ffe000', background: '#101010'});
  expect(classicVariables(() => '')).toEqual({colors: {}, tokens: {}});
});
