//                Kubermatic Enterprise Read-Only License
//                       Version 1.0 ("KERO-1.0”)
//                   Copyright © 2026 Kubermatic GmbH
//
// 1. You may only view, read and display for studying purposes the source
//    code of the software licensed under this license, and, to the extent
//    explicitly provided under this license, the binary code.
// 2. Any use of the software which exceeds the foregoing right, including,
//    without limitation, its execution, compilation, copying, modification
//    and distribution, is expressly prohibited.
// 3. THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND,
//    EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
//    MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
//    IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
//    CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
//    TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
//    SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
//
// END OF TERMS AND CONDITIONS

import {useQuery, type UseQueryResult} from '@tanstack/react-query';
import type {ReactNode} from 'react';
import {listGroupProjectBinding, type GroupProjectBinding} from '@/api/generated';
import {POLL} from '@/api/query';

export const groupsKey = (projectId: string): string[] => ['groups', projectId];

export function useGroups(projectId: string): UseQueryResult<GroupProjectBinding[]> {
  return useQuery({
    queryKey: groupsKey(projectId),
    queryFn: async ({signal}) =>
      (await listGroupProjectBinding({path: {project_id: projectId}, signal, throwOnError: true}))
        .data as GroupProjectBinding[],
    refetchInterval: POLL.normal,
  });
}

/** The groups of a project, for the project overview. */
export function GroupNames({projectId}: {projectId: string}): ReactNode {
  const names = useGroups(projectId).data?.map(binding => binding.group);
  return names?.sort().join(', ') || '–';
}
