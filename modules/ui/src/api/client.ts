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

import {toApiError} from './errors';
import {client} from './generated/client.gen';
import {refreshSession} from './session';

/** Sends a request and, when the session has expired, renews it once and repeats the request. */
export async function fetchWithSession(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const request = new Request(input, init);
  const retry = request.clone();
  const response = await fetch(request);
  if (response.status !== 401) {
    return response;
  }
  const result = await refreshSession();
  if (result === 'renewed') {
    return fetch(retry);
  }
  // The front page shows the login. Do not reload it when it is already open.
  if (result === 'rejected' && window.location.pathname !== '/') {
    window.location.assign('/');
  }
  return response;
}

export function setupClient(): void {
  client.setConfig({baseUrl: window.location.origin, fetch: fetchWithSession, throwOnError: true});
  client.interceptors.error.use((error, response, request) => toApiError(error, response, request));
}
