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
import {expect, it, vi} from 'vitest';
import {fill} from '@/test/forms';
import {renderPart} from '@/test/render';
import {record} from '@/test/requests';
import {SaveClusterTemplateDialog} from './save-template-dialog';

const PROPS = {
  projectId: 'p1',
  cluster: {name: 'web', spec: {containerRuntime: 'containerd', encryptionConfiguration: {enabled: true}}},
  nodeDeployment: {name: 'md'},
  applications: [{name: 'app'}],
  sshKeys: [{id: 'k', name: 'laptop', spec: {fingerprint: 'f'}}],
};

it('creates a template', async () => {
  const user = userEvent.setup();
  const onSaved = vi.fn();
  const sent = record('post', '/api/v2/projects/p1/clustertemplates', {id: 't', name: 'small'});
  renderPart(<SaveClusterTemplateDialog {...PROPS} onSaved={onSaved} onClose={() => undefined} />);
  const dialog = await screen.findByRole('dialog');
  expect(dialog).toHaveTextContent('SSH keys will not be saved');
  expect(dialog).toHaveTextContent('it will be disabled when saving it as a template');
  expect(within(dialog).queryByRole('radio', {name: /Global/})).not.toBeInTheDocument();

  const save = within(dialog).getByRole('button', {name: 'Save Cluster Template'});
  await fill(user, dialog, /Name/, 'Not Valid');
  await user.click(save);
  expect(sent).toEqual([]);
  await fill(user, dialog, /Name/, 'small');
  await user.click(within(dialog).getByRole('radio', {name: /Project/}));
  expect(dialog).not.toHaveTextContent('SSH keys will not be saved');
  await user.click(save);
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith({id: 't', name: 'small'}));
  expect(sent).toMatchObject([
    {
      body: {
        name: 'small',
        scope: 'project',
        cluster: {name: 'web', spec: {containerRuntime: 'containerd'}},
        nodeDeployment: {name: 'md'},
        userSshKeys: [{name: 'laptop', id: 'k'}],
        applications: [{name: 'app'}],
      },
    },
  ]);
  expect(JSON.stringify(sent)).not.toContain('encryption');
});

it('overwrites a template', async () => {
  const user = userEvent.setup();
  const sent = record('put', '/api/v2/projects/p1/clustertemplates/t', {id: 't', name: 'small'});
  renderPart(
    <SaveClusterTemplateDialog
      {...PROPS}
      name="small"
      scope="project"
      templateId="t"
      onSaved={() => undefined}
      onClose={() => undefined}
    />,
  );
  await user.click(await screen.findByRole('button', {name: 'Save Cluster Template'}));
  await waitFor(() => expect(sent).toMatchObject([{body: {name: 'small', scope: 'project'}}]));
});
