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

import {screen, waitFor, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {expect, it} from 'vitest';
import {choose, fill} from '@/test/forms';
import {openPage} from '@/test/render';
import {answer} from '@/test/requests';
import {CLUSTERS, mockExternal, recordHeaders} from '../external/test-helpers';

const MANIFEST = 'apiVersion: kubeone.k8c.io/v1beta2';

it('imports a cluster with files and a preset', async () => {
  answer({'/api/v2/projects/p1/providers/hetzner/presets': {items: [{name: 'team'}]}});
  const created = {id: 'x1', name: 'metal', cloud: {kubeOne: {}}};
  const sent = recordHeaders('post', CLUSTERS, ['credential'], created);
  mockExternal({...created, status: {state: 'Provisioning'}});
  const user = userEvent.setup();
  const router = openPage('/projects/p1/kubeone-wizard');
  await user.click(await screen.findByRole('button', {name: 'Hetzner'}));
  const main = screen.getByRole('main');
  const next = () => user.click(screen.getByRole('button', {name: 'Next'}));

  await next();
  expect(await within(main).findAllByText('Required')).toHaveLength(2);
  await user.upload(within(main).getByLabelText('File with the manifest'), new File([MANIFEST], 'kubeone.yaml'));
  await waitFor(() => expect(within(main).getByLabelText(/^Manifest/)).toHaveValue(MANIFEST));
  await fill(user, main, /^Private SSH Key/, '-----BEGIN KEY-----');
  await next();

  expect(await within(main).findByLabelText(/^Token/)).toBeInTheDocument();
  await waitFor(() => expect(within(main).getByRole('combobox', {name: 'Provider Preset'})).toBeEnabled());
  await choose(user, main, 'Provider Preset', 'team');
  expect(within(main).queryByLabelText(/^Token/)).not.toBeInTheDocument();
  await next();

  const submit = await screen.findByRole('button', {name: 'Import KubeOne Cluster'});
  expect(main).toHaveTextContent('Presetteam');
  expect(main).not.toHaveTextContent('BEGIN KEY');
  await user.click(submit);
  await waitFor(() => expect(router.state.location.pathname).toBe('/projects/p1/clusters/kubeoneclusters/x1'));
  expect(sent).toEqual([
    {
      headers: {credential: 'team'},
      body: {
        cloud: {
          kubeOne: {
            manifest: btoa(MANIFEST),
            sshKey: {privateKey: btoa('-----BEGIN KEY-----')},
            cloudSpec: {hetzner: {}},
          },
        },
      },
    },
  ]);
});

it('asks for the credentials when there are no presets for the provider', async () => {
  const user = userEvent.setup();
  openPage('/projects/p1/kubeone-wizard');
  await user.click(await screen.findByRole('button', {name: 'VSphere'}));
  const main = screen.getByRole('main');
  await fill(user, main, /^Manifest/, MANIFEST);
  await fill(user, main, /^Private SSH Key/, 'key');
  await user.click(screen.getByRole('button', {name: 'Next'}));
  expect(await within(main).findByText('Preset support for this provider is not added yet.')).toBeInTheDocument();
  await user.click(screen.getByRole('button', {name: 'Next'}));
  expect(await within(main).findAllByText('Required')).toHaveLength(3);
});

it('goes on with the provider that is already selected', async () => {
  const user = userEvent.setup();
  openPage('/projects/p1/kubeone-wizard');
  await user.click(await screen.findByRole('button', {name: 'Hetzner'}));
  await user.click(await screen.findByRole('button', {name: 'Back'}));
  await user.click(await screen.findByRole('button', {name: 'Hetzner', pressed: true}));
  expect(await screen.findByLabelText(/^Manifest/)).toBeInTheDocument();
});
