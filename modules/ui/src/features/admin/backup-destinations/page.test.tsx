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
import {fill} from '@/test/forms';
import {answer, record} from '@/test/requests';
import {openAdminPage} from '../test-helpers';

const S3 = {bucketName: 'backups', endpoint: 's3.example.com', credentials: {name: 'secret'}};
const seed = (defaultDestination?: string): object => ({
  name: 'europe',
  spec: {location: 'Hamburg', etcdBackupRestore: {destinations: {s3: S3}, defaultDestination}},
});

beforeEach(() => answer({'/api/v1/admin/seeds': [seed('s3')]}));

it('adds a destination, and keeps the default one', async () => {
  const sent = record('patch', '/api/v1/admin/seeds/europe');
  const user = userEvent.setup();
  openAdminPage('/settings/backupdestinations');
  expect(await screen.findByRole('row', {name: /s3\s*default backups s3.example.com Available/})).toBeInTheDocument();
  expect(screen.getByRole('button', {name: 'Delete destination'})).toBeDisabled();
  await user.click(screen.getByRole('button', {name: 'Add Destination'}));
  const dialog = await screen.findByRole('dialog');
  await fill(user, dialog, /^Destination Name/, 'Not Valid');
  expect(await within(dialog).findByText(/Name can only contain alphanumeric/)).toBeInTheDocument();
  await fill(user, dialog, /^Destination Name/, 'minio');
  await fill(user, dialog, /^Bucket/, 'b2');
  await fill(user, dialog, /^Endpoint/, 'minio.example.com');
  await user.click(within(dialog).getByRole('button', {name: 'Add Destination'}));
  expect(await screen.findByText('Added the minio destination')).toBeInTheDocument();
  expect(sent[0]?.body).toEqual({
    name: 'europe',
    spec: {
      location: 'Hamburg',
      etcdBackupRestore: {
        destinations: {s3: S3, minio: {bucketName: 'b2', endpoint: 'minio.example.com'}},
        defaultDestination: 's3',
      },
    },
  });
});

it('changes the default destination', async () => {
  answer({'/api/v1/admin/seeds': [seed()]});
  const sent = record('patch', '/api/v1/admin/seeds/europe');
  const user = userEvent.setup();
  openAdminPage('/settings/backupdestinations');
  await user.click(await screen.findByRole('button', {name: 'Edit destination'}));
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('checkbox', {name: /Use as default/}));
  expect(await within(dialog).findByText(/every new default backup/)).toBeInTheDocument();
  await user.click(within(dialog).getByRole('button', {name: 'Save Changes'}));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.body).toMatchObject({spec: {etcdBackupRestore: {defaultDestination: 's3'}}});
});

it('clears the default destination', async () => {
  const sent = record('patch', '/api/v1/admin/seeds/europe');
  const user = userEvent.setup();
  openAdminPage('/settings/backupdestinations');
  await user.click(await screen.findByRole('button', {name: 'Edit destination'}));
  const dialog = await screen.findByRole('dialog');
  await user.click(within(dialog).getByRole('checkbox', {name: /Use as default/}));
  await user.click(within(dialog).getByRole('button', {name: 'Save Changes'}));
  await waitFor(() => expect(sent).toHaveLength(1));
  expect(sent[0]?.body).toMatchObject({spec: {etcdBackupRestore: {defaultDestination: ''}}});
});

it('saves credentials', async () => {
  const sent = record('put', '/api/v2/seeds/europe/backupcredentials');
  const user = userEvent.setup();
  openAdminPage('/settings/backupdestinations');
  await user.click(await screen.findByRole('button', {name: 'Edit credentials'}));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByLabelText(/^Secret Access Key/)).toHaveAttribute('type', 'password');
  await fill(user, dialog, /^Access Key ID/, 'id');
  await fill(user, dialog, /^Secret Access Key/, 'key');
  await user.click(within(dialog).getByRole('button', {name: 'Save Credentials'}));
  expect(await screen.findByText('Updated backup credentials')).toBeInTheDocument();
  expect(sent[0]?.body).toEqual({
    backup_credentials: {destination: 's3', s3: {accessKeyId: 'id', secretAccessKey: 'key'}},
  });
});

it('deletes a destination that is not the default', async () => {
  answer({'/api/v1/admin/seeds': [seed()]});
  const sent = record('delete', '/api/v1/admin/seeds/europe/backupdestinations/s3');
  const user = userEvent.setup();
  openAdminPage('/settings/backupdestinations');
  await user.click(await screen.findByRole('button', {name: 'Delete destination'}));
  await user.click(within(await screen.findByRole('alertdialog')).getByRole('button', {name: 'Delete Destination'}));
  expect(await screen.findByText('Deleting the s3 destination')).toBeInTheDocument();
  expect(sent).toHaveLength(1);
});
