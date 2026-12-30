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

import {screen, waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {expect, it} from 'vitest';
import {openAdminPage, recordSettings} from '../test-helpers';

const settings = {
  userProjectsLimit: 2,
  machineDeploymentVMResourceQuota: {minCPU: 1, maxCPU: 32, minRAM: 2, maxRAM: 64, enableGPU: false},
};

it('saves the restrictions one by one', async () => {
  const patches = recordSettings(settings);
  openAdminPage('/settings/limits', settings);
  await userEvent.click(await screen.findByRole('switch', {name: 'Restrict Creation to Administrators'}));
  await userEvent.click(screen.getByRole('switch', {name: 'Restrict Modification to Administrators'}));
  await userEvent.click(screen.getByRole('switch', {name: 'Restrict Deletion to Administrators'}));
  await waitFor(() =>
    expect(patches).toEqual([
      {restrictProjectCreation: true},
      {restrictProjectModification: true},
      {restrictProjectDeletion: true},
    ]),
  );
});

it('saves a number after the input, and only what changed', async () => {
  const patches = recordSettings(settings);
  openAdminPage('/settings/limits', settings);
  const limit = await screen.findByLabelText(/^User Projects Limit/, {selector: 'input'});
  expect(limit).toHaveValue('2');
  await userEvent.clear(limit);
  await userEvent.type(limit, '15');
  expect(patches).toEqual([]);
  await userEvent.tab();
  await userEvent.clear(screen.getByRole('textbox', {name: /Max CPU/}));
  await userEvent.type(screen.getByRole('textbox', {name: /Max CPU/}), '8');
  await userEvent.click(screen.getByRole('switch', {name: 'Enable GPU'}));
  await waitFor(() =>
    expect(patches).toEqual([
      {userProjectsLimit: 15},
      {machineDeploymentVMResourceQuota: {maxCPU: 8}},
      {machineDeploymentVMResourceQuota: {enableGPU: true}},
    ]),
  );
});

it('keeps the old value of an empty field, and does not accept negative numbers', async () => {
  const patches = recordSettings(settings);
  openAdminPage('/settings/limits', settings);
  const limit = await screen.findByLabelText(/^User Projects Limit/, {selector: 'input'});
  await userEvent.clear(limit);
  await userEvent.tab();
  expect(limit).toHaveValue('2');
  await userEvent.clear(limit);
  await userEvent.type(limit, '-3');
  await userEvent.tab();
  await waitFor(() => expect(patches.every(patch => Number(patch.userProjectsLimit) >= 0)).toBe(true));
});
