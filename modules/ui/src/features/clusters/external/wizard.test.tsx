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
import userEvent, {type UserEvent} from '@testing-library/user-event';
import {http, HttpResponse, type JsonBodyType} from 'msw';
import {expect, it} from 'vitest';
import {choose, fill} from '@/test/forms';
import {openPage} from '@/test/render';
import {answer} from '@/test/requests';
import {server} from '@/test/server';
import {CLUSTERS, recordHeaders} from './test-helpers';

const providerAnswers = (provider: string, answers: Record<string, JsonBodyType>): void =>
  answer(
    Object.fromEntries(
      Object.entries(answers).map(([path, body]) => [`/api/v2/projects/p1/providers/${provider}/${path}`, body]),
    ),
  );

async function open(user: UserEvent, provider: string): Promise<HTMLElement> {
  openPage('/projects/p1/external-cluster-wizard');
  await user.click(await screen.findByRole('button', {name: provider}));
  return screen.getByRole('main');
}

const next = (user: UserEvent): Promise<void> => user.click(screen.getByRole('button', {name: 'Next'}));

it('creates a cluster at EKS with credentials', async () => {
  providerAnswers('eks', {
    presets: {items: []},
    regions: ['eu-central-1', 'eu-west-1'],
    validatecredentials: {},
    versions: [{version: '1.32.0'}],
    clusterroles: [{roleName: 'eks-role', arn: 'arn:role'}],
    vpcs: [{id: 'vpc-1', default: true}, {id: 'vpc-2'}],
    subnets: [{subnetId: 'subnet-1', default: true}, {subnetId: 'subnet-2'}],
    securitygroups: [{groupId: 'sg-1'}],
  });
  const sent = recordHeaders('post', CLUSTERS, ['accesskeyid', 'secretaccesskey', 'region', 'credential']);
  const user = userEvent.setup();
  const main = await open(user, 'EKS');

  await next(user);
  expect((await within(main).findAllByText('Required')).length).toBeGreaterThan(1);
  await fill(user, main, /^Access Key ID/, 'key-x');
  await fill(user, main, /^Secret Access Key/, 'secret-x');
  await waitFor(() => expect(within(main).getByRole('combobox', {name: /^Region/})).toHaveValue('eu-central-1'));
  await waitFor(() => expect(screen.getByRole('button', {name: 'Next'})).toBeEnabled());
  await waitFor(() => expect(within(main).queryByText('Validating...')).not.toBeInTheDocument());
  await next(user);

  await within(main).findByLabelText(/^Name/);
  await fill(user, main, /^Name/, 'my-cluster');
  await user.click(within(main).getByRole('combobox', {name: /^Kubernetes Version/}));
  await user.paste('1.32.0');
  await user.keyboard('{Escape}');
  await choose(user, main, /^Cluster Service Role/, 'eks-role');
  expect(await within(main).findByText('subnet-1')).toBeInTheDocument();
  await user.click(within(main).getByRole('combobox', {name: /^Security Groups/}));
  await user.click(await screen.findByRole('option', {name: 'sg-1'}));
  await user.keyboard('{Escape}');
  await next(user);

  const create = await screen.findByRole('button', {name: 'Create External Cluster'});
  expect(main).toHaveTextContent('VPCvpc-1');
  await user.click(create);
  expect(await screen.findByText('Created the my-cluster external cluster')).toBeInTheDocument();
  expect(sent).toEqual([
    {
      headers: {accesskeyid: 'key-x', secretaccesskey: 'secret-x', region: 'eu-central-1'},
      body: {
        name: 'my-cluster',
        cloud: {
          eks: {name: 'my-cluster', accessKeyID: 'key-x', secretAccessKey: 'secret-x', region: 'eu-central-1'},
        },
        spec: {
          version: '1.32',
          eksclusterSpec: {
            roleArn: 'arn:role',
            version: '1.32',
            vpcConfigRequest: {vpcId: 'vpc-1', subnetIds: ['subnet-1'], securityGroupIds: ['sg-1']},
          },
        },
      },
    },
  ]);
});

it('stops at credentials that the provider does not accept', async () => {
  providerAnswers('gke', {presets: {items: []}});
  server.use(
    http.get('*/providers/gke/validatecredentials', () =>
      HttpResponse.json({error: {code: 400, message: 'wrong key'}}, {status: 400}),
    ),
  );
  const user = userEvent.setup();
  const main = await open(user, 'GKE');
  await fill(user, main, /^Service Account/, '{"project_id":"x"}');
  expect(await within(main).findByText('Service account is invalid.')).toBeInTheDocument();
  expect(main).toHaveTextContent('wrong key');
  expect(screen.getByRole('button', {name: 'Next'})).toBeDisabled();
});

it('starts with the usual values for GKE, and loads versions of a release channel', async () => {
  providerAnswers('gke', {
    presets: {items: [{name: 'team'}]},
    zones: [{name: 'europe-west3-a'}, {name: 'us-central1-c'}],
    vmsizes: [{name: 'e2-medium', vcpus: 2, memory: 4096}],
    disktypes: [{name: 'pd-standard', description: 'Standard'}],
  });
  const asked: (string | null)[][] = [];
  server.use(
    http.get('*/providers/gke/versions', ({request: {headers}}) => {
      asked.push(['credential', 'zone', 'mode', 'releasechannel'].map(name => headers.get(name)));
      return HttpResponse.json([{version: '1.32.1'}, {version: '1.33.4', default: true}]);
    }),
  );
  const user = userEvent.setup();
  const main = await open(user, 'GKE');
  await waitFor(() => expect(within(main).getByRole('combobox', {name: 'Provider Preset'})).toBeEnabled());
  await choose(user, main, 'Provider Preset', 'team');
  await next(user);
  await waitFor(() => expect(within(main).getByRole('combobox', {name: /^Version/})).toHaveValue('1.33.4'));
  expect(within(main).getByRole('combobox', {name: /^Machine Type/})).toHaveValue('e2-medium (2 vCPU, 4 GB RAM)');
  await user.click(within(main).getByRole('radio', {name: /^Release Channel/}));
  await waitFor(() => expect(asked).toHaveLength(2));
  expect(asked).toEqual([
    ['team', 'us-central1-c', 'Manual', null],
    ['team', 'us-central1-c', 'Auto', 'REGULAR'],
  ]);
});
