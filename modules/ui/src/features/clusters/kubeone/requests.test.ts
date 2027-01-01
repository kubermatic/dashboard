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
import {withoutEmpty} from '@/test/recordings';
import {schemaOf} from '../external/requests';
import {KUBEONE_PROVIDERS, kubeOneBody, kubeOneRules, NEW_KUBEONE, type KubeOneProviderName} from './requests';

/** What the classic UI sent to the API for a KubeOne cluster. */
const RECORDINGS = import.meta.glob<{requests: {headers: object; body: object}[]}>(
  '../../../test/recordings/kubeone-*.json',
  {eager: true, import: 'default'},
);

const VALUES = {
  ...NEW_KUBEONE,
  manifest: 'apiVersion: kubeone.k8c.io/v1beta2',
  privateKey: '-----BEGIN KEY-----\nabc\n-----END KEY-----',
};

it.each([
  ['aws', 'manual', {passphrase: 'phrase-x', credentials: {accessKeyID: 'key-x', secretAccessKey: 'secret-x'}}],
  ['hetzner', 'preset', {preset: 'my-preset'}],
] as const)('sends the same as the classic UI for %s (%s)', (provider, mode, more) => {
  const {body} = RECORDINGS[`../../../test/recordings/kubeone-${provider}-${mode}.json`]!.requests[0]!;
  expect(withoutEmpty(kubeOneBody({...VALUES, provider, ...more}))).toEqual(withoutEmpty(body));
});

// The classic UI sends the text as it is, which the API rejects.
it('encodes the service account of Google Cloud', () => {
  const credentials = {serviceAccount: '{"project_id":"x"}'};
  const {gcp} = kubeOneBody({...VALUES, provider: 'gcp', credentials}).cloud!.kubeOne!.cloudSpec!;
  expect(gcp).toEqual({serviceAccount: btoa(credentials.serviceAccount)});
});

it('does not encode an encoded key again', () => {
  const body = kubeOneBody({...VALUES, provider: 'aws', privateKey: btoa('a key')});
  expect(body.cloud?.kubeOne?.sshKey?.privateKey).toBe(btoa('a key'));
});

const missing = (values: object): string[] =>
  schemaOf(kubeOneRules)
    .safeParse({...VALUES, ...values})
    .error?.issues.map(({path}) => String(path.at(-1))) ?? [];

it.each(Object.keys(KUBEONE_PROVIDERS) as KubeOneProviderName[])('needs all credentials for %s', provider => {
  expect(missing({provider})).toEqual(KUBEONE_PROVIDERS[provider].fields.map(({name}) => name));
  expect(missing({provider, preset: 'my-preset'})).toEqual([]);
});

it('checks the length of a token for Hetzner', () => {
  expect(missing({provider: 'hetzner', credentials: {token: 'short'}})).toEqual(['token']);
  expect(missing({provider: 'hetzner', credentials: {token: 'x'.repeat(64)}})).toEqual([]);
});
