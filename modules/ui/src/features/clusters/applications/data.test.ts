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
import {compareVersions, defaultVersionOf, sourceOf, statusOf, toApplication} from './data';

it('orders versions', () => {
  expect(['1.10.0', 'v1.9.0', '1.10.0-rc.2', '1.10.0-rc.10', '1.2'].toSorted(compareVersions)).toEqual([
    '1.2',
    'v1.9.0',
    '1.10.0-rc.2',
    '1.10.0-rc.10',
    '1.10.0',
  ]);
});

it('offers the default version, or the newest one', () => {
  const versions = [{version: '1.9.0'}, {version: '1.10.0'}, {version: '1.2.0'}];
  expect(defaultVersionOf({spec: {versions, defaultVersion: '1.2.0'}})).toBe('1.2.0');
  expect(defaultVersionOf({spec: {versions, defaultVersion: '3.0.0'}})).toBe('1.10.0');
  expect(defaultVersionOf({spec: {}})).toBe('');
});

it('finds the source of a version', () => {
  expect(sourceOf({template: {source: {helm: undefined, git: {remote: 'x'}}}})).toBe('git');
  expect(sourceOf({})).toBeUndefined();
});

it('describes the state of an application', () => {
  expect(statusOf({})).toBeUndefined();
  expect(statusOf({status: {}})?.text).toBe('Pending');
  expect(statusOf({status: {conditions: [{status: 'True'}]}})?.text).toBe('Ready');
  expect(statusOf({status: {conditions: [{status: 'Unknown', message: 'wait'}]}})).toMatchObject({
    tone: 'warning',
    message: 'Application is in an unknown state: wait.',
  });
  expect(statusOf({status: {conditions: [{status: 'Unknown'}, {status: 'False', message: 'no chart'}]}})).toMatchObject(
    {
      tone: 'error',
      message: 'no chart. Please check your configuration or contact your KKP Administrator.',
    },
  );
  expect(statusOf({status: {conditions: [{status: 'True'}]}, deletionTimestamp: '2026-01-01'})?.text).toBe('Deleting');
});

it('creates default and enforced applications', () => {
  const spec = {versions: [{version: '1.0.0'}], defaultValues: {replicas: 2}};
  expect(toApplication({name: 'nginx', labels: {a: 'b'}, spec: {...spec, enforced: true}}, 'apps')).toEqual({
    name: 'nginx',
    namespace: 'apps',
    labels: {a: 'b'},
    annotations: {'apps.kubermatic.k8c.io/enforced': 'true'},
    spec: {
      applicationRef: {name: 'nginx', version: '1.0.0'},
      namespace: {name: 'nginx', create: true},
      valuesBlock: 'replicas: 2\n',
    },
  });
  const namespace = {name: 'web', create: true, labels: {x: 'y'}};
  const own = {...spec, default: true, defaultNamespace: namespace, defaultValuesBlock: '# none'};
  expect(toApplication({name: 'nginx', spec: own})).toMatchObject({
    namespace: 'nginx',
    labels: {},
    annotations: {'apps.kubermatic.k8c.io/defaulted': 'true'},
    spec: {namespace, valuesBlock: '# none'},
  });
});
