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
import type {Cluster, ClusterHealth} from '@/api/generated';
import {canOpenExternalCluster, clusterStatus, externalClusterStatus, getProvider, providerName} from './clusters';

const UP = 'HealthStatusUp';
const HEALTH: ClusterHealth = {
  apiserver: UP,
  controller: UP,
  etcd: UP,
  scheduler: UP,
  cloudProviderInfrastructure: UP,
  userClusterControllerManager: UP,
};
const aws: Cluster = {spec: {cloud: {dc: 'eu', providerName: 'aws', aws: {}}}};
const edge: Cluster = {spec: {cloud: {dc: 'eu', providerName: 'edge', edge: {}}}};

it('derives the status of a cluster from its health', () => {
  expect(clusterStatus(aws).text).toBe('Provisioning');
  expect(clusterStatus(aws, HEALTH).text).toBe('Provisioning');
  expect(clusterStatus(aws, {...HEALTH, machineController: UP}).text).toBe('Running');
  expect(clusterStatus(edge, HEALTH).text).toBe('Running');
  expect(clusterStatus({...edge, deletionTimestamp: '2026-01-01T00:00:00Z'}, HEALTH).text).toBe('Deleting');
});

it('finds the provider', () => {
  expect(getProvider(aws)).toBe('aws');
  expect(providerName('gcp')).toBe('Google Cloud');
  expect(providerName('kubeOne')).toBe('KubeOne');
  expect(providerName('new-cloud')).toBe('new-cloud');
  expect(providerName()).toBe('Unknown');
});

it('describes external clusters', () => {
  expect(externalClusterStatus({status: {state: 'SSHError'}})).toEqual({tone: 'error', text: 'SSHError'});
  expect(externalClusterStatus({})).toEqual({tone: 'neutral', text: 'Unknown'});
  expect(canOpenExternalCluster({cloud: {bringYourOwn: {}}, status: {state: 'Error'}})).toBe(false);
  expect(canOpenExternalCluster({cloud: {eks: {}}, status: {state: 'Error'}})).toBe(true);
});
