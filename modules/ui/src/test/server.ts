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

import {http, HttpResponse, type HttpHandler} from 'msw';
import {setupServer} from 'msw/node';
import type {User} from '@/api/generated';

export const PROJECT = {id: 'p1', name: 'Shop', status: 'Active'};
export const ME: User = {id: 'u1', name: 'Kim', email: 'kim@example.com', projects: [{id: 'p1', group: 'owners'}]};

export const signedInAs = (user: User): HttpHandler => http.get('*/api/v1/me', () => HttpResponse.json(user));

export const server = setupServer(
  signedInAs(ME),
  http.get('*/api/v1/projects', () => HttpResponse.json([PROJECT])),
  http.get('*/api/v1/projects/p1', () => HttpResponse.json(PROJECT)),
  // What the project overview loads.
  http.get('*/api/v2/projects/p1/clusters', () => HttpResponse.json({clusters: []})),
  ...[
    'v1/projects/p1/sshkeys',
    'v1/projects/p1/users',
    'v1/projects/p1/serviceaccounts',
    'v2/projects/p1/kubernetes/clusters',
    'v2/projects/p1/clustertemplates',
    'v2/projects/p1/etcdbackupconfigs',
    'v2/projects/p1/groupbindings',
  ].map(path => http.get(`*/api/${path}`, () => HttpResponse.json([]))),
  http.get('*/api/v2/projects/p1/quota', () => HttpResponse.json(null)),
  http.get('*/api/v2/featuregates', () => HttpResponse.json({})),
);
