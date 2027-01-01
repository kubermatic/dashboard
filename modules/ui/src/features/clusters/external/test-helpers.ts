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

import {http, HttpResponse, type JsonBodyType} from 'msw';
import type {ExternalCluster} from '@/api/generated';
import {answer} from '@/test/requests';
import {server} from '@/test/server';

export const CLUSTERS = '/api/v2/projects/p1/kubernetes/clusters';
/** Where the parts of the cluster `x1` are. */
export const API = `${CLUSTERS}/x1`;

/** Answers for a cluster `x1` and its parts. */
export function mockExternal(cluster: ExternalCluster, parts: Record<string, JsonBodyType> = {}): void {
  const answers = {
    '': {id: 'x1', ...cluster} as JsonBodyType,
    '/upgrades': [],
    '/events': [],
    '/metrics': {},
    '/nodes': [],
    '/nodesmetrics': [],
    '/machinedeployments': [],
    ...parts,
  };
  answer(Object.fromEntries(Object.entries(answers).map(([path, body]) => [API + path, body])));
}

export interface Sent {
  headers: Record<string, string>;
  body?: unknown;
}

/** Accepts a write, and returns what arrived with the given headers. */
export function recordHeaders(
  method: 'post' | 'delete',
  path: string,
  names: string[],
  response: JsonBodyType = {},
): Sent[] {
  const sent: Sent[] = [];
  server.use(
    http[method](`*${path}`, async ({request}) => {
      const text = await request.text();
      const headers = names.flatMap(name => {
        const value = request.headers.get(name);
        return value === null ? [] : [[name, value]];
      });
      sent.push({headers: Object.fromEntries(headers) as Sent['headers'], ...(text && {body: JSON.parse(text)})});
      return HttpResponse.json(response);
    }),
  );
  return sent;
}
