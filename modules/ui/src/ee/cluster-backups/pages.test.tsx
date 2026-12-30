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

import {fireEvent, screen, waitFor, within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {http, HttpResponse} from 'msw';
import {beforeEach, expect, it, vi} from 'vitest';
import {openPage} from '@/test/render';
import {ME, server, signedInAs} from '@/test/server';
import type {ClusterBackup, StorageLocation} from './data';

const CLUSTER = {id: 'c1', name: 'prod', spec: {backupConfig: {backupStorageLocation: {name: 'my-store-p1'}}}};
const BACKUP: ClusterBackup = {
  name: 'nightly',
  id: 'b1',
  spec: {
    clusterid: 'c1',
    status: 'Completed',
    ttl: '168h0m0s',
    includedNamespaces: ['shop', 'web'],
    labels: {'system/backup-origin': 'kkp-controllers'},
    labelSelector: {matchLabels: {app: 'web'}},
  },
};
const FAILED: ClusterBackup = {name: 'broken', id: 'b2', spec: {clusterid: 'c1', status: 'Failed'}};
const LOCATION: StorageLocation = {
  name: 'store-p1',
  displayName: 'store',
  spec: {
    objectStorage: {bucket: 'bucket', prefix: 'pre'},
    config: {region: 'eu-central-1', s3Url: 'https://s3.example.com'},
    backupSyncPeriod: '1h0m0s',
    provider: 'aws',
  },
  status: {phase: 'Unavailable', message: 'no such bucket'},
};
const CLUSTER_API = '*/api/v2/projects/p1/clusters/c1';
const LOCATIONS = '*/api/v2/projects/p1/clusterbackupstoragelocation';

/** "METHOD path" and body of every request that changes something. */
let writes: [string, unknown][];

const record = async ({request}: {request: Request}): Promise<Response> => {
  const text = await request.text();
  const body = text ? (JSON.parse(text) as {name?: string}) : undefined;
  writes.push([`${request.method} ${new URL(request.url).pathname.replace('/api/v2/projects/p1/', '')}`, body]);
  return HttpResponse.json(body ?? {});
};

const open = (path: string, settings = {}): unknown =>
  openPage(`/projects/p1/${path}`, {settings: {enableClusterBackups: true, ...settings}});

/** Permissions arrive after the page. Until then, buttons are disabled. */
const button = (name: string): Promise<HTMLElement> =>
  waitFor(() => {
    const element = screen.getByRole('button', {name});
    expect(element).toBeEnabled();
    return element;
  });
const asViewer = (): void => server.use(signedInAs({...ME, projects: [{id: 'p1', group: 'viewers'}]}));

beforeEach(() => {
  writes = [];
  server.use(
    http.get('*/api/v2/projects/p1/clusters', () =>
      HttpResponse.json({clusters: [{id: 'c0', name: 'without', spec: {}}, CLUSTER]}),
    ),
    http.get(`${CLUSTER_API}/clusterbackup`, () => HttpResponse.json([BACKUP, FAILED])),
    http.get(`${CLUSTER_API}/clusterbackupschedule`, () =>
      HttpResponse.json([{name: 'weekly', spec: {clusterid: 'c1', status: 'Enabled', schedule: '@weekly'}}]),
    ),
    http.get(`${CLUSTER_API}/clusterrestore`, () =>
      HttpResponse.json([{name: 'back', spec: {clusterid: 'c1', status: 'Completed', backupName: 'nightly'}}]),
    ),
    http.get(`${CLUSTER_API}/namespaces`, () => HttpResponse.json([{name: 'default'}, {name: 'shop'}])),
    http.get(LOCATIONS, () => HttpResponse.json([LOCATION])),
    http.post('*/api/v2/projects/p1/*', record),
    http.patch('*/api/v2/projects/p1/*', record),
    http.delete('*/api/v2/projects/p1/*', record),
  );
});

it('lists the backups of the first cluster that has backups', async () => {
  const user = userEvent.setup();
  open('clusterbackups');
  const row = (await screen.findByRole('cell', {name: 'nightly'})).closest('tr')!;
  expect(screen.getByRole('combobox', {name: 'Cluster'})).toHaveValue('prod');
  for (const text of ['Completed', 'app: web', 'c1', 'my-store', 'Internal', '168h0m0s']) {
    expect(within(row).getByText(text)).toBeInTheDocument();
  }
  const failed = screen.getByRole('cell', {name: 'broken'}).closest('tr')!;
  expect(within(failed).getByText('External')).toBeInTheDocument();
  expect(within(failed).getByText('Failed')).toHaveAttribute(
    'title',
    'Run "velero backup logs broken" for more information',
  );
  await waitFor(() => expect(within(row).getByRole('button', {name: 'Restore Backup'})).toBeEnabled());
  expect(within(failed).getByRole('button', {name: 'Restore Backup'})).toBeDisabled();
  expect(within(failed).getByRole('button', {name: 'Download Backup'})).toBeDisabled();

  await user.click(within(row).getByRole('button', {name: 'Show the namespaces of nightly'}));
  expect(await screen.findByRole('dialog')).toHaveTextContent('shopweb');
});

it('creates a backup of all namespaces', async () => {
  const user = userEvent.setup();
  open('clusterbackups');
  await user.click(await button('Create Cluster Backup'));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByLabelText(/^Backup Storage Location/)).toHaveValue('my-store');
  await user.type(within(dialog).getByLabelText(/^Name/), 'Wrong');
  await user.type(within(dialog).getByLabelText(/^Expires In/), '1d');
  await user.click(within(dialog).getByRole('button', {name: 'Create Backup'}));
  expect(await within(dialog).findByText(/Name can only contain alphanumeric/)).toBeInTheDocument();
  expect(within(dialog).getByText(/Duration must use hours/)).toBeInTheDocument();
  expect(writes).toEqual([]);

  await user.clear(within(dialog).getByLabelText(/^Name/));
  await user.type(within(dialog).getByLabelText(/^Name/), 'manual');
  await user.clear(within(dialog).getByLabelText(/^Expires In/));
  await user.click(within(dialog).getByRole('button', {name: 'Create Backup'}));
  expect(await screen.findByText('Created the manual Backup')).toBeInTheDocument();
  expect(writes).toEqual([
    [
      'POST clusters/c1/clusterbackup',
      {
        name: 'manual',
        spec: {
          storageLocation: 'default-cluster-backup-bsl',
          clusterid: 'c1',
          defaultVolumesToFsBackup: true,
          labelSelector: {matchLabels: {}},
        },
      },
    ],
  ]);
});

it('creates a schedule for some namespaces', async () => {
  const user = userEvent.setup();
  open('clusterschedules');
  expect(await screen.findByRole('cell', {name: '@weekly'})).toBeInTheDocument();
  await user.click(await button('Create Cluster Schedule'));
  const dialog = await screen.findByRole('dialog');
  const submit = within(dialog).getByRole('button', {name: 'Create Schedule'});
  await user.type(within(dialog).getByLabelText(/^Name/), 'daily');
  await user.type(within(dialog).getByLabelText(/^Schedule/), 'sometimes');
  await user.click(within(dialog).getByRole('checkbox', {name: 'Backup All Namespaces'}));
  await user.click(submit);
  expect(await within(dialog).findByText(/Must match the criteria/)).toBeInTheDocument();
  expect(within(dialog).getByText('Required')).toBeInTheDocument();

  await user.clear(within(dialog).getByLabelText(/^Schedule/));
  await user.type(within(dialog).getByLabelText(/^Schedule/), '0 3 * * *');
  await user.click(within(dialog).getByRole('combobox', {name: /Namespaces/}));
  await user.click(await screen.findByRole('option', {name: 'shop'}));
  await user.type(within(dialog).getByLabelText(/^Expires In/), '24h');
  await user.click(within(dialog).getByRole('checkbox', {name: 'Default Volumes'}));
  await user.click(within(dialog).getByRole('button', {name: 'Add Label'}));
  await user.type(within(dialog).getByRole('textbox', {name: /key/i}), 'app');
  await user.type(within(dialog).getByRole('textbox', {name: /value/i}), 'web');
  await user.click(submit);
  expect(await screen.findByText('Created the daily Schedule')).toBeInTheDocument();
  expect(writes).toEqual([
    [
      'POST clusters/c1/clusterbackupschedule',
      {
        name: 'daily',
        spec: {
          schedule: '0 3 * * *',
          template: {
            storageLocation: 'default-cluster-backup-bsl',
            clusterid: 'c1',
            defaultVolumesToFsBackup: false,
            includedNamespaces: ['shop'],
            labelSelector: {matchLabels: {app: 'web'}},
            ttl: '24h',
          },
        },
      },
    ],
  ]);
});

it('restores some namespaces of a backup', async () => {
  const user = userEvent.setup();
  open('clusterbackups');
  const row = (await screen.findByRole('cell', {name: 'nightly'})).closest('tr')!;
  const restore = within(row).getByRole('button', {name: 'Restore Backup'});
  await waitFor(() => expect(restore).toBeEnabled());
  await user.click(within(row).getByRole('button', {name: 'Restore Backup'}));
  const dialog = await screen.findByRole('dialog', {name: 'Restore nightly Backup'});
  await user.type(within(dialog).getByLabelText(/^Name/), 'again');
  await user.click(within(dialog).getByRole('checkbox', {name: 'Restore All Namespaces'}));
  await user.click(within(dialog).getByRole('combobox', {name: /Namespaces/}));
  await user.click(await screen.findByRole('option', {name: 'web'}));
  await user.tab();
  await user.click(within(dialog).getByRole('button', {name: 'Restore Cluster'}));
  expect(await screen.findByText('Restoring the again')).toBeInTheDocument();
  expect(writes).toEqual([
    ['POST clusters/c1/clusterrestore', {name: 'again', spec: {backupName: 'nightly', includedNamespaces: ['web']}}],
  ]);
});

it('downloads a backup', async () => {
  server.use(
    http.post(`${CLUSTER_API}/clusterbackup/nightly/downloadurl`, () =>
      HttpResponse.json({downloadURL: 'https://s3.example.com/x'}),
    ),
  );
  const openWindow = vi.spyOn(window, 'open').mockReturnValue(null);
  const user = userEvent.setup();
  open('clusterbackups');
  const row = (await screen.findByRole('cell', {name: 'nightly'})).closest('tr')!;
  await waitFor(() => expect(within(row).getByRole('button', {name: 'Download Backup'})).toBeEnabled());
  await user.click(within(row).getByRole('button', {name: 'Download Backup'}));
  await waitFor(() =>
    expect(openWindow).toHaveBeenCalledWith('https://s3.example.com/x', '_blank', 'noopener,noreferrer'),
  );
});

it('deletes the selected backups after typing yes', async () => {
  const user = userEvent.setup();
  open('clusterbackups');
  await screen.findByRole('cell', {name: 'nightly'});
  await user.click(screen.getByRole('checkbox', {name: 'Select all'}));
  await user.click(await button('Delete selected'));
  const dialog = await screen.findByRole('alertdialog');
  expect(within(dialog).getByRole('button', {name: 'Delete Backup'})).toBeDisabled();
  await user.type(within(dialog).getByRole('textbox'), 'yes');
  await user.click(within(dialog).getByRole('button', {name: 'Delete Backup'}));
  expect(await screen.findByText('Deleting the selected backups')).toBeInTheDocument();
  expect(writes.map(([request]) => request).sort()).toEqual([
    'DELETE clusters/c1/clusterbackup/broken',
    'DELETE clusters/c1/clusterbackup/nightly',
  ]);
});

it('forgets the selection when the search changes', async () => {
  const user = userEvent.setup();
  open('clusterbackups');
  await screen.findByRole('cell', {name: 'nightly'});
  await user.click(screen.getByRole('checkbox', {name: 'Select nightly'}));
  expect(await button('Delete selected')).toBeInTheDocument();
  await user.type(screen.getByRole('searchbox', {name: 'Search'}), 'bro');
  expect(screen.queryByRole('cell', {name: 'nightly'})).not.toBeInTheDocument();
  expect(screen.queryByRole('button', {name: 'Delete selected'})).not.toBeInTheDocument();
});

it.each([
  ['clusterschedules', 'Delete Schedule', 'weekly', 'Deleting the weekly schedule backup', 'clusterbackupschedule'],
  ['clusterrestores', 'Delete Restore', 'back', 'Deleting the back restore', 'clusterrestore'],
])('deletes on the page %s', async (page, label, name, message, kind) => {
  const user = userEvent.setup();
  open(page);
  await screen.findByRole('cell', {name});
  await waitFor(() => expect(screen.getByRole('button', {name: label})).toBeEnabled());
  await user.click(screen.getByRole('button', {name: label}));
  const dialog = await screen.findByRole('alertdialog');
  await user.type(within(dialog).getByRole('textbox'), name);
  await user.click(within(dialog).getByRole('button', {name: label}));
  expect(await screen.findByText(message)).toBeInTheDocument();
  expect(writes).toEqual([[`DELETE clusters/c1/${kind}/${name}`, undefined]]);
});

it('imports backups from a directory of a storage location', async () => {
  server.use(
    http.get(`${LOCATIONS}/store-p1/bucketobjects`, () =>
      HttpResponse.json([{key: 'p1/c9/backups/a.json'}, {key: 'readme.txt'}]),
    ),
  );
  const user = userEvent.setup();
  open('clusterbackups');
  await user.click(await button('Import External Backups'));
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('combobox', {name: /Backup Storage Location/}));
  await user.click(await screen.findByRole('option', {name: 'store'}));
  expect(within(dialog).getByLabelText(/Backup Sync Period/)).toHaveValue('1h0m0s');
  expect(await within(dialog).findByText('readme.txt')).toBeInTheDocument();

  await user.click(within(dialog).getByRole('button', {name: 'Import Backup'}));
  expect(writes).toEqual([]);
  await user.click(within(dialog).getByRole('button', {name: 'p1'}));
  await user.click(within(dialog).getByRole('button', {name: 'c9'}));
  expect(within(dialog).getByText('/p1/c9')).toBeInTheDocument();
  await user.click(within(dialog).getByRole('button', {name: 'Import Backup'}));

  expect(
    await screen.findByText('New backup storage location created successfully in prod cluster.'),
  ).toBeInTheDocument();
  expect(writes).toEqual([
    [
      'POST clusters/c1/backupstoragelocation',
      {
        cbslName: 'store-p1',
        bslSpec: {...LOCATION.spec, objectStorage: {bucket: 'bucket', prefix: '/p1/c9'}},
      },
    ],
  ]);
});

function chooseDirectory(dialog: HTMLElement, label: string, path: string): void {
  const file = new File(['x'], 'file');
  Object.defineProperty(file, 'webkitRelativePath', {value: path});
  fireEvent.change(dialog.querySelector(`input[aria-label="${label}"]`)!, {target: {files: [file]}});
}

it('uploads backups to S3 with the credentials of the storage location', async () => {
  const uploaded: string[] = [];
  let answer = 403;
  server.use(
    http.get(`${LOCATIONS}/store-p1/credentials`, () =>
      HttpResponse.json({accessKeyId: 'AKID', secretAccessKey: 'secret'}),
    ),
    http.put('https://s3.example.com/*', ({request}) => {
      uploaded.push(new URL(request.url).pathname);
      expect(request.headers.get('authorization')).toContain('Credential=AKID/');
      return new HttpResponse(null, {status: answer});
    }),
  );
  const user = userEvent.setup();
  open('clusterbackups');
  await user.click(await button('Upload Backups'));
  const dialog = await screen.findByRole('dialog');
  const submit = within(dialog).getByRole('button', {name: 'Upload Backups'});
  await user.click(within(dialog).getByRole('combobox', {name: /Backup Storage Location/}));
  await user.click(await screen.findByRole('option', {name: 'store'}));
  await user.type(within(dialog).getByLabelText(/Backup Directory Name/), 'old');
  chooseDirectory(dialog, 'Select Backups Directory', 'mine/sub/a.json');
  expect(submit).toBeDisabled();
  chooseDirectory(dialog, 'Select Kopia Directory', 'other/k');
  expect(within(dialog).getByText('mine (1 files selected)')).toBeInTheDocument();
  await user.click(submit);
  expect(await within(dialog).findByText(/Upload to S3 failed/)).toBeInTheDocument();

  answer = 200;
  uploaded.length = 0;
  await user.click(within(dialog).getByRole('button', {name: 'Upload Backups'}));
  expect(await screen.findByText('Backups uploaded successfully.')).toBeInTheDocument();
  expect(uploaded).toEqual(['/bucket/pre/p1/old/backups/sub/a.json', '/bucket/pre/p1/old/kopia/k']);
});

it('stops an upload after a confirmation', async () => {
  server.use(
    http.get(`${LOCATIONS}/store-p1/credentials`, () => HttpResponse.json({accessKeyId: 'a', secretAccessKey: 'b'})),
    http.put('https://s3.example.com/*', () => new Promise<never>(() => undefined)),
  );
  const user = userEvent.setup();
  open('clusterbackups');
  await user.click(await button('Upload Backups'));
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('combobox', {name: /Backup Storage Location/}));
  await user.click(await screen.findByRole('option', {name: 'store'}));
  await user.type(within(dialog).getByLabelText(/Backup Directory Name/), 'old');
  chooseDirectory(dialog, 'Select Backups Directory', 'mine/a');
  chooseDirectory(dialog, 'Select Kopia Directory', 'other/k');
  await user.click(within(dialog).getByRole('button', {name: 'Upload Backups'}));
  expect(await within(dialog).findByText('Uploading mine/a')).toBeInTheDocument();
  await user.click(within(dialog).getByRole('button', {name: 'Cancel'}));
  await user.click(await button('Cancel Upload'));
  await waitFor(() => expect(screen.queryByText('Uploading mine/a')).not.toBeInTheDocument());
  expect(screen.queryByText(/Upload to S3 failed/)).not.toBeInTheDocument();
  expect(screen.getByRole('button', {name: 'Upload Backups'})).toBeEnabled();
});

it('creates a storage location', async () => {
  const user = userEvent.setup();
  open('backupstoragelocations', {clusterBackupOptions: {defaultChecksumAlgorithm: 'SHA256'}});
  await user.click(await button('Create Backup Storage Location'));
  const dialog = await screen.findByRole('dialog');
  const type = (label: RegExp, text: string): Promise<void> => user.type(within(dialog).getByLabelText(label), text);
  await type(/^Name/, 'new');
  await type(/^Region/, 'not valid');
  await type(/^Endpoint URL/, 's3.example.com');
  await user.click(within(dialog).getByRole('button', {name: 'Create'}));
  expect(await within(dialog).findByText('Region must be a valid DNS name.')).toBeInTheDocument();
  expect(within(dialog).getByText(/Endpoint URL must start with/)).toBeInTheDocument();
  expect(within(dialog).getByText('Required')).toBeInTheDocument();
  expect(writes).toEqual([]);

  await user.clear(within(dialog).getByLabelText(/^Region/));
  await type(/^Region/, 'eu-west-1');
  await user.clear(within(dialog).getByLabelText(/^Endpoint URL/));
  await type(/^Bucket/, 'b');
  await type(/^Access Key ID/, 'id');
  await type(/^Secret Access Key/, 'secret');
  expect(within(dialog).getByLabelText(/^Secret Access Key/)).toHaveAttribute('type', 'password');
  await user.click(within(dialog).getByRole('button', {name: 'Create'}));
  expect(await screen.findByText('Created the new backup storage location')).toBeInTheDocument();
  expect(writes).toEqual([
    [
      'POST clusterbackupstoragelocation',
      {
        name: 'new',
        cbslSpec: {
          objectStorage: {bucket: 'b', prefix: '', caCert: ''},
          backupSyncPeriod: '0',
          config: {region: 'eu-west-1', checksumAlgorithm: 'SHA256'},
          provider: 'aws',
        },
        credentials: {accessKeyId: 'id', secretAccessKey: 'secret'},
      },
    ],
  ]);
});

it('edits a storage location with a custom configuration', async () => {
  const user = userEvent.setup();
  open('backupstoragelocations');
  expect(await screen.findByText('Unavailable')).toHaveAttribute('title', 'no such bucket');
  await waitFor(() => expect(screen.getByRole('button', {name: 'Edit'})).toBeEnabled());
  await user.click(screen.getByRole('button', {name: 'Edit'}));
  const dialog = await screen.findByRole('dialog');
  await user.clear(within(dialog).getByLabelText(/Backup Sync Period/));
  await user.click(within(dialog).getByRole('checkbox', {name: 'Add custom config'}));
  const yaml = within(dialog).getByLabelText(/values.yaml/);
  expect(yaml).toHaveValue('config:\n  region: eu-central-1\n  s3Url: https://s3.example.com\n');
  fireEvent.change(yaml, {target: {value: 'config:\n  s3Url: ftp://x\n'}});
  await user.click(within(dialog).getByRole('button', {name: 'Save Changes'}));
  expect(await within(dialog).findByText(/Endpoint URL must start with/)).toBeInTheDocument();

  fireEvent.change(yaml, {target: {value: 'config:\n  region: r1\n  kmsKeyId: k\n'}});
  await user.click(within(dialog).getByRole('button', {name: 'Save Changes'}));
  expect(await screen.findByText('Edited the store-p1 backup storage location')).toBeInTheDocument();
  expect(writes).toEqual([
    [
      'PATCH clusterbackupstoragelocation/store-p1',
      {
        name: 'store-p1',
        cbslSpec: {
          objectStorage: {bucket: 'bucket', prefix: 'pre', caCert: ''},
          backupSyncPeriod: null,
          config: {region: 'r1', kmsKeyId: 'k'},
          provider: 'aws',
        },
        credentials: {accessKeyId: '', secretAccessKey: ''},
      },
    ],
  ]);
});

it('deletes a storage location after typing its name', async () => {
  const user = userEvent.setup();
  open('backupstoragelocations');
  await screen.findByRole('cell', {name: 'store'});
  const label = 'Delete Backup Storage Location';
  await waitFor(() => expect(screen.getByRole('button', {name: label})).toBeEnabled());
  await user.click(screen.getByRole('button', {name: label}));
  const dialog = await screen.findByRole('alertdialog');
  await user.type(within(dialog).getByRole('textbox'), 'store');
  await user.click(within(dialog).getByRole('button', {name: label}));
  expect(await screen.findByText('Deleting the store-p1 backup storage location')).toBeInTheDocument();
  expect(writes).toEqual([['DELETE clusterbackupstoragelocation/store-p1', undefined]]);
});

it.each([
  [
    'clusterbackups',
    'nightly',
    ['Create Cluster Backup', 'Upload Backups', 'Import External Backups', 'Delete Backup'],
  ],
  ['clusterschedules', 'weekly', ['Create Cluster Schedule', 'Delete Schedule']],
  ['clusterrestores', 'back', ['Delete Restore']],
  ['backupstoragelocations', 'store', ['Create Backup Storage Location', 'Edit', 'Delete Backup Storage Location']],
])('allows viewers no changes on the page %s', async (page, name, labels) => {
  asViewer();
  open(page);
  await screen.findByRole('cell', {name});
  for (const label of labels) {
    screen.getAllByRole('button', {name: label}).forEach(element => expect(element).toBeDisabled());
  }
});

it('shows nothing when cluster backups are turned off', async () => {
  open('clusterbackups', {enableClusterBackups: false});
  expect(await screen.findByRole('main')).not.toHaveTextContent('Cluster Backups');
});
