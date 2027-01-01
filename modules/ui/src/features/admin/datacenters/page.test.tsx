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
import {beforeEach, expect, it} from 'vitest';
import {choose, fill} from '@/test/forms';
import {answer, record} from '@/test/requests';
import {openAdminPage} from '../test-helpers';

const FRANKFURT = {
  metadata: {name: 'fra'},
  spec: {
    provider: 'openstack',
    seed: 'europe',
    country: 'DE',
    location: 'Frankfurt',
    openstack: {region: 'eu', authURL: 'https://auth', enableConfigDrive: true},
    machineFlavorFilter: {minCPU: 2, maxCPU: 0, minRAM: 0, maxRAM: 0, enableGPU: false},
  },
};

beforeEach(() =>
  answer({
    '/api/v1/seed': ['europe', 'asia'],
    '/api/v1/dc': [
      FRANKFURT,
      {metadata: {name: 'aws-1'}, spec: {provider: 'aws', seed: 'asia', country: 'JP', location: 'Tokyo'}},
    ],
  }),
);

it('lists datacenters, and filters them', async () => {
  const user = userEvent.setup();
  openAdminPage('/settings/datacenters');
  expect(await screen.findByRole('row', {name: /fra europe Germany Openstack/})).toBeInTheDocument();
  expect(screen.getByRole('row', {name: /aws-1 asia Japan AWS/})).toBeInTheDocument();
  await user.click(screen.getByRole('combobox', {name: 'Seed'}));
  await user.click(await screen.findByRole('option', {name: 'asia'}));
  await waitFor(() => expect(screen.queryByRole('row', {name: /fra/})).not.toBeInTheDocument());
});

it('adds a datacenter', async () => {
  const sent = record('post', '/api/v1/seed/europe/dc');
  const user = userEvent.setup();
  openAdminPage('/settings/datacenters');
  await user.click(await screen.findByRole('button', {name: 'Add Datacenter'}));
  const dialog = await screen.findByRole('dialog', {name: /^Add Datacenter$/i});
  await user.click(within(dialog).getByRole('button', {name: 'Add Datacenter'}));
  expect(await within(dialog).findAllByText('Required')).toHaveLength(5);

  await fill(user, dialog, /^Name/, 'fra-2');
  await choose(user, dialog, /^Provider/, 'Hetzner');
  await choose(user, dialog, /^Seed/, 'europe');
  await user.type(within(dialog).getByRole('combobox', {name: /^Country/}), 'German');
  await user.click(await screen.findByRole('option', {name: 'Germany'}));
  await fill(user, dialog, /^Location/, 'Frankfurt');
  await fill(user, dialog, 'Required Emails', 'nodomain,');
  expect(await within(dialog).findByText(/valid domain like/)).toBeInTheDocument();
  await user.click(within(dialog).getByRole('button', {name: 'Remove nodomain'}));
  await fill(user, dialog, 'Required Emails', 'example.com ');
  await user.click(within(dialog).getByRole('checkbox', {name: 'Enforce Audit Logging'}));
  await user.click(within(dialog).getByRole('checkbox', {name: 'Audit Webhook Backend'}));
  await fill(user, dialog, /^Secret Name(?!space)/, 'audit');
  await fill(user, dialog, /^Secret Namespace/, 'kubermatic');
  await fill(user, dialog, 'Provider Configuration', 'network: net-1');
  await user.click(within(dialog).getByRole('button', {name: 'Add Datacenter'}));

  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  expect(sent[0]?.body).toEqual({
    name: 'fra-2',
    spec: {
      provider: 'hetzner',
      seed: 'europe',
      country: 'DE',
      location: 'Frankfurt',
      requiredEmails: ['example.com'],
      enforcePodSecurityPolicy: false,
      enforceAuditLogging: true,
      enforcedAuditWebhookSettings: {
        auditWebhookConfig: {name: 'audit', namespace: 'kubermatic'},
        auditWebhookInitialBackoff: '',
      },
      machineFlavorFilter: null,
      hetzner: {network: 'net-1'},
    },
  });
});

it('renames a datacenter, and removes a setting of the provider', async () => {
  const sent = record('patch', '/api/v1/seed/europe/dc/fra');
  const user = userEvent.setup();
  openAdminPage('/settings/datacenters');
  const row = await screen.findByRole('row', {name: /fra europe/});
  await user.click(within(row).getByRole('button', {name: 'Edit datacenter'}));
  const dialog = await screen.findByRole('dialog', {name: /^Edit datacenter$/i});
  await fill(user, dialog, /^Name/, 'fra-new');
  await fill(user, dialog, 'Provider Configuration', 'region: eu');
  await user.click(within(dialog).getByRole('button', {name: 'Save Changes'}));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.body).toMatchObject({
    metadata: {name: 'fra-new'},
    spec: {
      provider: 'openstack',
      enforcedAuditWebhookSettings: null,
      machineFlavorFilter: {minCPU: 2},
      openstack: {region: 'eu', authURL: null, enableConfigDrive: true},
    },
  });
});

it('deletes a datacenter', async () => {
  const sent = record('delete', '/api/v1/seed/europe/dc/fra');
  const user = userEvent.setup();
  openAdminPage('/settings/datacenters');
  const row = await screen.findByRole('row', {name: /fra europe/});
  await user.click(within(row).getByRole('button', {name: 'Delete datacenter'}));
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: 'Delete'}));
  expect(await screen.findByText('Deleting the fra datacenter')).toBeInTheDocument();
  expect(sent).toHaveLength(1);
});
