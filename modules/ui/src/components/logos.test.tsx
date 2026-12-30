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

import {render, screen} from '@testing-library/react';
import {existsSync} from 'node:fs';
import {expect, it} from 'vitest';
import {PROVIDER_KEYS} from '@/lib/clusters';
import {CniLogo, Flag, ProviderLogo, SystemName} from './logos';

const files = (container: HTMLElement): string[] =>
  [...container.querySelectorAll('img')].map(image => image.getAttribute('src')!);

it('has a file for every logo', () => {
  const {container} = render(
    <>
      {[...PROVIDER_KEYS, 'aks', 'bringYourOwn', 'eks', 'gke', 'kubeOne'].map(name => (
        <ProviderLogo key={name} provider={name} />
      ))}
      {['amzn2', 'flatcar', 'rhel', 'rockylinux', 'ubuntu'].map(name => (
        <SystemName key={name} system={name}>
          {name}
        </SystemName>
      ))}
      <CniLogo cni="canal" />
      <CniLogo cni="cilium" />
    </>,
  );
  expect(files(container)).toHaveLength(29);
  expect(files(container).filter(file => !existsSync(`../web/src${file}`))).toEqual([]);
});

it('shows the name of a provider without a logo', () => {
  const {container} = render(<ProviderLogo provider="other" />);
  expect(screen.getByText('other')).toBeInTheDocument();
  expect(files(container)).toEqual([]);
});

it('shows flags only for known countries', () => {
  const {container} = render(
    <>
      <Flag country="DE" />
      <Flag country="nowhere" />
      <Flag />
    </>,
  );
  expect(files(container)).toEqual([expect.stringContaining('de.svg')]);
});
