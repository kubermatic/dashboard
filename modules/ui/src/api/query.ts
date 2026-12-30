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

import {MutationCache, QueryCache, QueryClient} from '@tanstack/react-query';
import {notify} from '@/lib/notify';
import {ApiError} from './errors';

/** Polling intervals. They match the classic UI, so that the API load stays the same. */
export const POLL = {fast: 3_000, normal: 10_000, overview: 15_000, slow: 30_000} as const;

export function createQueryClient(hideErrors: () => boolean): QueryClient {
  const report = (error: unknown): void => {
    if (hideErrors() || (error instanceof ApiError && error.silent)) {
      return;
    }
    notify.error(error instanceof Error ? error.message : String(error));
  };

  return new QueryClient({
    queryCache: new QueryCache({
      // Pages show the error of a first load themselves. A failing refresh is only visible here.
      onError: (error, query) => query.state.data !== undefined && !query.meta?.silent && report(error),
    }),
    mutationCache: new MutationCache({onError: report}),
    defaultOptions: {
      queries: {
        staleTime: 1_000,
        retry: (count, error) => count < 3 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
      },
    },
  });
}
