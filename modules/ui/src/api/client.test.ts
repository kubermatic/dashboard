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

import {http, HttpResponse} from 'msw';
import {describe, expect, it} from 'vitest';
import {server} from '@/test/server';
import {ApiError} from './errors';
import {listSshKeys, createSshKey} from './generated';

const KEYS = '*/api/v1/projects/p1/sshkeys';
const path = {project_id: 'p1'};
const inOneHour = (): number => Math.floor(Date.now() / 1000) + 3600;

describe('expired session', () => {
  it('is renewed once for simultaneous requests, which are then repeated', async () => {
    let signedIn = false;
    let refreshes = 0;
    server.use(
      http.get(KEYS, () => (signedIn ? HttpResponse.json([{id: 'k1'}]) : new HttpResponse(null, {status: 401}))),
      http.post('*/api/v2/auth/refresh', () => {
        refreshes++;
        signedIn = true;
        return HttpResponse.json({expires_at: inOneHour()});
      }),
    );

    const results = await Promise.all([1, 2, 3].map(() => listSshKeys({path, throwOnError: true})));

    expect(results.map(result => result.data)).toEqual([[{id: 'k1'}], [{id: 'k1'}], [{id: 'k1'}]]);
    expect(refreshes).toBe(1);
  });

  it('repeats a request with its body', async () => {
    const bodies: unknown[] = [];
    server.use(
      http.post(KEYS, async ({request}) => {
        bodies.push(await request.json());
        return bodies.length === 1 ? new HttpResponse(null, {status: 401}) : HttpResponse.json({}, {status: 201});
      }),
      http.post('*/api/v2/auth/refresh', () => HttpResponse.json({expires_at: inOneHour()})),
    );

    await createSshKey({path, body: {name: 'laptop'}, throwOnError: true});

    expect(bodies).toEqual([{name: 'laptop'}, {name: 'laptop'}]);
  });

  it('fails with the original error when it cannot be renewed', async () => {
    window.history.replaceState(null, '', '/');
    server.use(
      http.get(KEYS, () => new HttpResponse(null, {status: 401, statusText: 'Unauthorized'})),
      http.post('*/api/v2/auth/refresh', () => new HttpResponse('missing refresh_token cookie', {status: 401})),
    );

    await expect(listSshKeys({path, throwOnError: true})).rejects.toMatchObject({status: 401});
  });
});

describe('API errors', () => {
  const failWith = (message: string): Promise<unknown> => {
    server.use(http.get(KEYS, () => HttpResponse.json({error: {code: 400, message}}, {status: 400})));
    return listSshKeys({path, throwOnError: true}).catch((error: unknown) => error);
  };

  it('keep the message of the API', async () => {
    const error = await failWith('name is taken');
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({message: 'name is taken', status: 400, silent: false});
  });

  it('replace known provider messages', async () => {
    expect(await failWith('azure: failed to list. Resource group "x" could not be found')).toMatchObject({
      message: 'Invalid resource group provided',
    });
  });

  it('are marked when they must not be shown', async () => {
    expect(await failWith('external cluster functionality is off')).toMatchObject({silent: true});
  });
});
