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

import {expect, it} from 'vitest';
import {encodeBase64} from '@/lib/base64';
import {credentialErrors, CREDENTIAL_FORMS, fieldsOf, toCloudSpec} from './provider-settings';
import type {Provider} from '@/lib/clusters';

function cloudOf(provider: Provider, values: Record<string, string>, {kind = 0, extra = false} = {}): object {
  const form = CREDENTIAL_FORMS[provider]![kind]!;
  return toCloudSpec(provider, form, fieldsOf(form, extra), values);
}

it('builds the settings of each kind of provider', () => {
  expect(cloudOf('hetzner', {token: 't'})).toEqual({hetzner: {token: 't'}});
  expect(cloudOf('baremetal', {kubeconfig: 'k'})).toEqual({baremetal: {tinkerbell: {kubeconfig: 'k'}}});
  expect(cloudOf('aws', {accessKeyID: 'a', secretAccessKey: 's', assumeRoleARN: 'old'})).toEqual({
    aws: {accessKeyID: 'a', secretAccessKey: 's'},
  });
  expect(
    cloudOf(
      'aws',
      {accessKeyID: 'a', secretAccessKey: 's', assumeRoleARN: 'r', assumeRoleExternalID: 'e'},
      {extra: true},
    ),
  ).toEqual({aws: {accessKeyID: 'a', secretAccessKey: 's', assumeRoleARN: 'r', assumeRoleExternalID: 'e'}});
  expect(cloudOf('openstack', {username: 'u', password: 'p', projectID: '1', domain: 'd'})).toEqual({
    openstack: {username: 'u', password: 'p', project: null, projectID: '1', domain: 'd'},
  });
  expect(cloudOf('openstack', {applicationCredentialID: 'i', applicationCredentialSecret: 's'}, {kind: 1})).toEqual({
    openstack: {applicationCredentialID: 'i', applicationCredentialSecret: 's', domain: null},
  });
  expect(cloudOf('vmwareclouddirector', {apiToken: 't', organization: 'o', vdc: 'v'}, {kind: 1})).toEqual({
    vmwareclouddirector: {username: null, password: null, apiToken: 't', organization: 'o', vdc: 'v'},
  });
  expect(cloudOf('vsphere', {username: 'u', password: 'p'})).toEqual({
    vsphere: {username: 'u', password: 'p', infraManagementUser: null},
  });
});

it('encodes the service account of Google unless it is encoded already', () => {
  const json = '{"type":"service_account"}';
  const expected = {gcp: {serviceAccount: encodeBase64(json)}};
  expect(cloudOf('gcp', {serviceAccount: json})).toEqual(expected);
  expect(cloudOf('gcp', {serviceAccount: encodeBase64(json)})).toEqual(expected);
});

it('checks the fields', () => {
  const [user] = CREDENTIAL_FORMS.openstack!;
  expect(credentialErrors(user!.fields, {username: 'u', password: 'p', domain: 'd'})).toEqual({
    project: 'Required',
    projectID: 'Required',
  });
  expect(credentialErrors(user!.fields, {username: 'u', password: 'p', domain: 'd', project: 'x'})).toEqual({});
  expect(credentialErrors(CREDENTIAL_FORMS.digitalocean![0]!.fields, {token: 'short'})).toEqual({
    token: 'Tokens must be exactly 64 characters long.',
  });
});
