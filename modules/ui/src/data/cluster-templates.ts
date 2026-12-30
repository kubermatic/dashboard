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

import {useQuery, type UseQueryResult} from '@tanstack/react-query';
import {listClusterTemplates, type ClusterTemplate} from '@/api/generated';
import {POLL} from '@/api/query';

export const clusterTemplatesKey = (projectId: string): string[] => ['cluster-templates', projectId];

export function useClusterTemplates(
  projectId: string,
  interval: number = POLL.normal,
): UseQueryResult<ClusterTemplate[]> {
  return useQuery({
    queryKey: clusterTemplatesKey(projectId),
    queryFn: async ({signal}) =>
      (await listClusterTemplates({path: {project_id: projectId}, signal, throwOnError: true}))
        .data as ClusterTemplate[],
    refetchInterval: interval,
  });
}
