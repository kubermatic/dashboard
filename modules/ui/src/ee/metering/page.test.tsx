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
import {beforeEach, expect, it, vi} from 'vitest';
import {openAdminPage} from '@/features/admin/test-helpers';
import {fill} from '@/test/forms';
import {answer, record} from '@/test/requests';

const CONFIGURATIONS = '/api/v1/admin/metering/configurations';
const REPORTS = '/api/v1/admin/metering/reports';
const WEEKLY = {name: 'weekly', schedule: '0 1 * * 6', interval: 7, retention: 90, types: ['cluster']};

beforeEach(() =>
  answer({
    '/api/v1/seed': ['b-seed', 'a-seed'],
    '/api/v2/seeds/a-seed/settings': {metering: {enabled: true, storageClassName: 'fast', storageSize: '100Gi'}},
    [`${CONFIGURATIONS}/reports`]: [WEEKLY],
    [`${CONFIGURATIONS}/reports/weekly`]: WEEKLY,
    [REPORTS]: [],
  }),
);

const openDialog = async (user: UserEvent, button: string, title: string): Promise<HTMLElement> => {
  const action = await screen.findByRole('button', {name: button});
  await waitFor(() => expect(action).toBeEnabled());
  await user.click(action);
  return screen.findByRole('dialog', {name: title});
};

it('changes the configuration', async () => {
  const sent = record('put', CONFIGURATIONS);
  const user = userEvent.setup();
  openAdminPage('/settings/metering');
  const dialog = await openDialog(user, 'Configure Metering', 'Configure Metering');
  await user.click(within(dialog).getByRole('checkbox', {name: 'Enable Metering'}));
  await fill(user, dialog, /^Storage Class Name/, 'Not valid');
  expect(await within(dialog).findByText(/^Storage Class Name can only contain/)).toBeInTheDocument();
  await fill(user, dialog, /^Storage Class Name/, 'slow');
  await user.click(within(dialog).getByRole('button', {name: 'Save Configuration'}));
  expect(await screen.findByText('Updated metering configuration')).toBeInTheDocument();
  expect(sent[0]?.body).toEqual({enabled: false, storageClassName: 'slow', storageSize: '100Gi'});
});

it('changes the credentials', async () => {
  const sent = record('put', '/api/v1/admin/metering/credentials');
  const user = userEvent.setup();
  openAdminPage('/settings/metering');
  const dialog = await openDialog(user, 'Edit Credentials', 'Edit Credentials');
  await user.click(within(dialog).getByRole('button', {name: 'Save Credentials'}));
  expect(await within(dialog).findAllByText('Required')).toHaveLength(4);
  expect(within(dialog).getByLabelText(/^S3 Access Secret/)).toHaveAttribute('type', 'password');
  await fill(user, dialog, /^S3 Access Key/, 'id');
  await fill(user, dialog, /^S3 Access Secret/, 'key');
  await fill(user, dialog, /^S3 Bucket Name/, 'reports');
  await fill(user, dialog, /^S3 Endpoint/, 's3.example.com');
  await user.click(within(dialog).getByRole('button', {name: 'Save Credentials'}));
  expect(await screen.findByText('Updated metering credentials')).toBeInTheDocument();
  expect(sent[0]?.body).toEqual({
    accessKey: 'id',
    secretKey: 'key',
    bucketName: 'reports',
    endpoint: 's3.example.com',
  });
});

it('creates a schedule from a preset', async () => {
  const sent = record('post', `${CONFIGURATIONS}/reports/new`);
  const user = userEvent.setup();
  openAdminPage('/settings/metering');
  expect(await screen.findByRole('row', {name: /^weekly 90 days 7 0 1 \* \* 6 cluster/})).toBeInTheDocument();
  const dialog = await openDialog(user, 'Create Schedule', 'Create Schedule Configuration');
  await fill(user, dialog, /^Schedule Name/, 'new');
  await user.click(within(dialog).getByRole('radio', {name: 'Monthly'}));
  await user.click(within(dialog).getByRole('button', {name: 'Create Schedule'}));
  expect(await screen.findByText('Added schedule configuration')).toBeInTheDocument();
  expect(sent[0]?.body).toEqual({schedule: '0 1 1 * *', interval: 30, retention: 365});
});

it('creates a custom schedule', async () => {
  const sent = record('post', `${CONFIGURATIONS}/reports/new`);
  const user = userEvent.setup();
  openAdminPage('/settings/metering');
  const dialog = await openDialog(user, 'Create Schedule', 'Create Schedule Configuration');
  await fill(user, dialog, /^Schedule Name/, 'new');
  await user.click(within(dialog).getByRole('radio', {name: 'Custom Configuration'}));
  await fill(user, dialog, /^Cron Expression/, '0 0 1 * * *');
  expect(await within(dialog).findByText(/^Must match the criteria/)).toBeInTheDocument();
  await fill(user, dialog, /^Cron Expression/, '0 2 * * *');
  await user.click(within(dialog).getByRole('button', {name: 'Create Schedule'}));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.body).toEqual({schedule: '0 2 * * *', interval: 1, types: ['cluster', 'namespace']});
});

it('edits and deletes a schedule', async () => {
  const updated = record('put', `${CONFIGURATIONS}/reports/weekly`);
  const deleted = record('delete', `${CONFIGURATIONS}/reports/weekly`);
  const user = userEvent.setup();
  openAdminPage('/settings/metering');
  const dialog = await openDialog(user, 'Update Schedule Configuration', 'Edit Schedule Configuration');
  await fill(user, dialog, /^Report Scope/, '14');
  await user.click(within(dialog).getByRole('button', {name: 'Save Changes'}));
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
  expect(updated[0]?.body).toEqual({schedule: '0 1 * * 6', interval: 14, retention: 90, types: ['cluster']});

  await user.click(screen.getByRole('button', {name: 'Delete Schedule Configuration'}));
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: 'Delete'}));
  expect(await screen.findByText('Deleting the weekly configuration')).toBeInTheDocument();
  expect(deleted).toHaveLength(1);
});

it('downloads and deletes the reports of a schedule', async () => {
  answer({
    [REPORTS]: [{name: 'weekly/may.csv', size: 2048, lastModified: '2022-05-01T00:00:00Z'}],
    [`${REPORTS}/may.csv`]: 'https://s3.example.com/may.csv',
  });
  const deleted = record('delete', `${REPORTS}/may.csv`);
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  const user = userEvent.setup();
  const router = openAdminPage('/settings/metering');
  await user.click(await screen.findByRole('row', {name: /^weekly/}));
  await waitFor(() => expect(router.state.location.pathname).toBe('/settings/metering/schedule/weekly'));
  expect(await screen.findByRole('row', {name: /^may.csv 2 KB/})).toBeInTheDocument();
  await user.click(screen.getByRole('button', {name: 'Download report'}));
  await waitFor(() => expect(open).toHaveBeenCalledWith('https://s3.example.com/may.csv', '_blank', 'noopener'));
  await user.click(screen.getByRole('button', {name: 'Delete report'}));
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: 'Delete'}));
  expect(await screen.findByText('Deleting the may.csv report')).toBeInTheDocument();
  expect(deleted).toEqual([{url: `${REPORTS}/may.csv?configuration_name=weekly`}]);
});

it('shows the reports of old versions', async () => {
  answer({[REPORTS]: [{name: 'report-2021.csv', size: 10, lastModified: '2021-05-01T00:00:00Z'}]});
  const deleted = record('delete', `${REPORTS}/report-2021.csv`);
  const user = userEvent.setup();
  openAdminPage('/settings/metering');
  await user.click(await screen.findByText('1 report'));
  await user.click(await screen.findByRole('button', {name: 'Delete report'}));
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: 'Delete'}));
  await waitFor(() => expect(deleted).toEqual([{url: `${REPORTS}/report-2021.csv`}]));
});
