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
import {useParams} from 'react-router';
import {gates, getProject, listProjects, type FeatureGates, type Project} from '@/api/generated';
import {POLL} from '@/api/query';

export function useProjects(displayAll = false): UseQueryResult<Project[]> {
  return useQuery({
    queryKey: ['projects', {displayAll}],
    queryFn: async ({signal}) =>
      (await listProjects({query: {displayAll}, signal, throwOnError: true})).data as Project[],
    refetchInterval: POLL.normal,
  });
}

export function useProjectId(): string {
  const {projectID} = useParams();
  if (!projectID) {
    throw new Error('This page must be used inside a project route.');
  }
  return projectID;
}

export function useProject(projectId: string): UseQueryResult<Project> {
  return useQuery({
    queryKey: ['project', projectId],
    queryFn: async ({signal}) =>
      (await getProject({path: {project_id: projectId}, signal, throwOnError: true})).data as Project,
    refetchInterval: POLL.normal,
  });
}

export function useFeatureGates(): UseQueryResult<FeatureGates> {
  return useQuery({
    queryKey: ['feature-gates'],
    queryFn: async ({signal}) => (await gates({signal, throwOnError: true})).data as FeatureGates,
    refetchInterval: POLL.slow,
  });
}
