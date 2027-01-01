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

import {act, screen, waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {describe, expect, it} from 'vitest';
import {choose, fill} from '@/test/forms';
import {distinctLookups, renderProvider} from '@/test/provider-form';
import {recording, withoutEmpty} from '@/test/recordings';
import {baremetal} from './baremetal';

const answers = {
  images: {
    standard: {
      operatingSystems: {
        ubuntu: {'22.04': 'https://img.example.com/ubuntu-22.04'},
        flatcar: {'3815': 'https://img.example.com/flatcar-3815'},
      },
    },
  },
};

describe('Baremetal', () => {
  it('sends the same requests as the classic UI', async () => {
    const {body, lookups} = recording('baremetal', 'min');
    const user = userEvent.setup();
    const view = renderProvider('baremetal', baremetal, {os: 'ubuntu', answers});
    await fill(user, document.body, /Kubeconfig/, 'kubeconfig-x');
    await choose(user, document.body, /Operating System Image/, '22.04 - https://img.example.com/ubuntu-22.04');
    await fill(user, document.body, /Hardware Reference Name\b/, 'hardware-reference-name-x');
    await fill(user, document.body, /Hardware Reference Namespace/, 'hardware-reference-namespace-x');
    await view.ready();

    expect(withoutEmpty(view.cloudSpec())).toEqual(withoutEmpty(body.cluster?.spec?.cloud?.baremetal));
    expect(view.nodeSpec()).toEqual(body.nodeDeployment?.spec?.template.cloud.baremetal);
    expect(distinctLookups(view.lookups, 'baremetal')).toEqual(distinctLookups(lookups, 'baremetal'));
    expect(view.quota()).toBeUndefined();
  });

  it('needs another image for another operating system, also for existing machines', async () => {
    const nodeSpec = {
      tinkerbell: {
        osImageUrl: 'https://img.example.com/old',
        hardwareRef: {Name: 'server-1', Namespace: 'racks'},
      },
    };
    const view = renderProvider('baremetal', baremetal, {os: 'ubuntu', clusterId: 'c1', nodeSpec, answers});
    await waitFor(() => expect(view.lookups).toHaveLength(1));
    expect(view.lookups[0]?.[0]).toBe('/api/v2/providers/baremetal/tinkerbell/dc/dc-baremetal/images');
    expect(view.nodeSpec()).toEqual(nodeSpec);

    act(() => view.form().setValue('nodes.os', 'flatcar'));
    await waitFor(() => expect(view.nodeSpec()).toMatchObject({tinkerbell: {osImageUrl: ''}}));
    expect(screen.getByRole('combobox', {name: /Operating System Image/})).toHaveValue('');
  });

  it('disables the kubeconfig with a preset', () => {
    renderProvider('baremetal', baremetal, {os: 'ubuntu', preset: 'my-preset', answers});
    expect(screen.getByLabelText('Kubeconfig')).toBeDisabled();
  });
});
