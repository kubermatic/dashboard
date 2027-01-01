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
import {server} from './server';

export interface SentRequest {
  /** Path and query. */
  url: string;
  body?: JsonBodyType;
}

/** Answers GET requests of the test, by path. */
export const answer = (answers: Record<string, JsonBodyType>): void =>
  server.use(...Object.entries(answers).map(([path, body]) => http.get(`*${path}`, () => HttpResponse.json(body))));

/** Accepts a write, and returns the requests that arrived. */
export function record(
  method: 'post' | 'put' | 'patch' | 'delete',
  path: string,
  response: JsonBodyType = {},
): SentRequest[] {
  const sent: SentRequest[] = [];
  server.use(
    http[method](`*${path}`, async ({request}) => {
      const {pathname, search} = new URL(request.url);
      const text = await request.text();
      sent.push({url: pathname + search, ...(text && {body: JSON.parse(text) as JsonBodyType})});
      return HttpResponse.json(response);
    }),
  );
  return sent;
}
