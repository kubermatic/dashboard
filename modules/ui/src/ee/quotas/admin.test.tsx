//                Kubermatic Enterprise Read-Only License
//                       Version 1.0 ("KERO-1.0”)
//                   Copyright © 2026 Kubermatic GmbH
//
// 1. You may only view, read and display for studying purposes the source
//    code of the software licensed under this license, and, to the extent
//    explicitly provided under this license, the binary code.
// 2. Any use of the software which exceeds the foregoing right, including,
//    without limitation, its execution, compilation, copying, modification
//    and distribution, is expressly prohibited.
// 3. THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND,
//    EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
//    MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
//    IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
//    CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
//    TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
//    SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
//
// END OF TERMS AND CONDITIONS

import {screen, waitFor, within} from '@testing-library/react';
import userEvent, {type UserEvent} from '@testing-library/user-event';
import {beforeEach, expect, it} from 'vitest';
import {openAdminPage, recordSettings} from '@/features/admin/test-helpers';
import {fill} from '@/test/forms';
import {answer, record} from '@/test/requests';

const SHOP = {
  name: 'project-p1',
  subjectName: 'p1',
  subjectKind: 'project',
  subjectHumanReadableName: 'Shop',
  quota: {cpu: 10, memory: 20},
  status: {globalUsage: {cpu: 8}},
};
const ACCELERATORS = {
  ...SHOP,
  acceleratorAccountingEnabled: true,
  quota: {cpu: 10, accelerators: [{provider: 'kubevirt', resources: {'nvidia.com/A30': '2'}}]},
  status: {globalAcceleratorAccounting: {activationPhase: 'Ready'}},
};

beforeEach(() =>
  answer({
    '/api/v1/projects': [
      {id: 'p1', name: 'Shop'},
      {id: 'p2', name: 'Lab'},
      {id: 'p3', name: 'Lab'},
    ],
    '/api/v2/quotas': [SHOP, {name: 'project-p2', subjectName: 'p2', quota: {cpu: 1}, isDefault: true}],
  }),
);

const openRow = async (user: UserEvent, project: RegExp, action: string): Promise<void> => {
  const row = await screen.findByRole('row', {name: project});
  await user.click(within(row).getByRole('button', {name: action}));
};

it('lists quotas with their usage', async () => {
  openAdminPage('/settings/quotas');
  const row = await screen.findByRole('row', {name: /^Shop/});
  expect(within(row).getByText('8 / 10')).toBeInTheDocument();
  expect(within(row).getByText('0 / 20')).toBeInTheDocument();
  expect(screen.getByText('GPU resources are not included in quota calculations.')).toBeInTheDocument();
  const lab = screen.getByRole('row', {name: /project-p2/});
  expect(within(lab).getByRole('button', {name: 'Delete quota'})).toBeDisabled();
});

it('adds a quota', async () => {
  const sent = record('post', '/api/v2/quotas');
  const user = userEvent.setup();
  openAdminPage('/settings/quotas');
  await screen.findByRole('row', {name: /^Shop/});
  await user.click(screen.getByRole('button', {name: 'Add Project Quota'}));
  const dialog = await screen.findByRole('dialog', {name: 'Add Project Quota'});
  const submit = within(dialog).getByRole('button', {name: 'Add Project Quota'});
  expect(submit).toBeDisabled();
  await user.click(within(dialog).getByRole('combobox', {name: /^Project/}));
  await user.click(await screen.findByRole('option', {name: 'Lab (p3)'}));
  await fill(user, dialog, 'CPU', '0');
  await user.click(submit);
  expect(await within(dialog).findByText(/^At least one limit/)).toBeInTheDocument();
  await fill(user, dialog, 'Memory (GB)', '1.5');
  await user.click(submit);
  expect(await screen.findByText('Created project quota for Lab')).toBeInTheDocument();
  expect(sent[0]?.body).toEqual({subjectKind: 'project', subjectName: 'p3', quota: {memory: 1.5}});
});

it('changes the quota of a project that has one already', async () => {
  const sent = record('put', '/api/v2/quotas/project-p1');
  const user = userEvent.setup();
  openAdminPage('/settings/quotas');
  await screen.findByRole('row', {name: /^Shop/});
  await user.click(screen.getByRole('button', {name: 'Add Project Quota'}));
  const dialog = await screen.findByRole('dialog', {name: 'Add Project Quota'});
  await user.click(within(dialog).getByRole('combobox', {name: /^Project/}));
  await user.click(await screen.findByRole('option', {name: 'Shop'}));
  await fill(user, dialog, 'CPU', '4');
  await user.click(within(dialog).getByRole('button', {name: 'Save Changes'}));
  expect(await screen.findByText('Edited project quota for Shop')).toBeInTheDocument();
  expect(sent[0]?.body).toEqual({cpu: 4});
});

it('edits a quota, and starts to count accelerators', async () => {
  answer({'/api/v2/featuregates': {kubeVirtAcceleratorQuota: true}});
  const sent = record('put', '/api/v2/quotas/project-p1');
  const user = userEvent.setup();
  openAdminPage('/settings/quotas');
  await screen.findByRole('columnheader', {name: 'Accelerator'});
  await openRow(user, /^Shop/, 'Edit quota');
  const dialog = await screen.findByRole('dialog', {name: 'Edit Project Quota'});
  await fill(user, dialog, 'Memory (GB)', '');
  await user.click(within(dialog).getByRole('checkbox', {name: 'Enable Accelerator Quota'}));
  await user.click(within(dialog).getByRole('button', {name: 'Save Changes'}));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.body).toEqual({cpu: 10, accelerators: [], enableAcceleratorAccounting: true});
});

it('limits accelerators', async () => {
  answer({'/api/v2/featuregates': {kubeVirtAcceleratorQuota: true}, '/api/v2/quotas': [ACCELERATORS]});
  const sent = record('put', '/api/v2/quotas/project-p1');
  const user = userEvent.setup();
  openAdminPage('/settings/quotas');
  expect(await screen.findByRole('row', {name: /Ready/})).toBeInTheDocument();
  await openRow(user, /^Shop/, 'Edit quota');
  const dialog = await screen.findByRole('dialog', {name: 'Edit Project Quota'});
  await user.click(within(dialog).getByRole('button', {name: 'Add Accelerator'}));
  const names = within(dialog).getAllByRole('textbox', {name: /^Accelerator/});
  await user.type(names[1]!, 'A30');
  await user.click(within(dialog).getByRole('button', {name: 'Save Changes'}));
  expect(await within(dialog).findByText('Must be vendor.com/deviceName')).toBeInTheDocument();
  await user.clear(names[1]!);
  await user.type(names[1]!, 'nvidia.com/A30');
  expect(await within(dialog).findByText('Accelerator name must be unique')).toBeInTheDocument();
  await user.type(names[1]!, 'X');
  await user.click(within(dialog).getByRole('button', {name: 'Save Changes'}));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.body).toEqual({
    cpu: 10,
    accelerators: [{provider: 'kubevirt', resources: {'nvidia.com/A30': '2', 'nvidia.com/A30X': '0'}}],
  });
});

it('deletes a quota', async () => {
  const sent = record('delete', '/api/v2/quotas/project-p1');
  const user = userEvent.setup();
  openAdminPage('/settings/quotas');
  await openRow(user, /^Shop/, 'Delete quota');
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: 'Delete'}));
  expect(await screen.findByText('Deleting the Shop quota')).toBeInTheDocument();
  expect(sent).toHaveLength(1);
});

it('changes the default quota', async () => {
  const settings = {defaultQuota: {quota: {cpu: 2, memory: 4}}};
  const patches = recordSettings(settings);
  const user = userEvent.setup();
  openAdminPage('/settings/quotas', settings);
  const section = (await screen.findByText('Default Project Quota')).closest('section') ?? document.body;
  await fill(user, section, 'CPU', '3');
  await waitFor(() => expect(patches).toHaveLength(1));
  await fill(user, section, 'Memory (GB)', '');
  await waitFor(() => expect(patches).toHaveLength(2));
  expect(patches).toEqual([{defaultQuota: {quota: {cpu: 3}}}, {defaultQuota: {quota: {memory: null}}}]);
});
