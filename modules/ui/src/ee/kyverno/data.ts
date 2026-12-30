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
import {listPolicyTemplate, type PolicyTemplate} from '@/api/generated';
import {client} from '@/api/generated/client.gen';
import {POLL} from '@/api/query';

export const DEFAULT_POLICY_HINT =
  'Default policies are automatically applied to new clusters. Users can delete them afterwards.';
export const ENFORCED_POLICY_HINT =
  "Enforced policies will be applied to all targeted clusters. Users can't delete them.";

export const templatesKey = (projectId?: string): string[] => ['policy-templates', projectId ?? ''];

/** The templates that a project can use. Without a project all global templates, for administrators only. */
export function usePolicyTemplates(projectId?: string): UseQueryResult<PolicyTemplate[]> {
  return useQuery({
    queryKey: templatesKey(projectId),
    queryFn: async ({signal}) => {
      const query = projectId ? {project_id: projectId} : undefined;
      return (await listPolicyTemplate({query, signal, throwOnError: true})).data as PolicyTemplate[];
    },
    refetchInterval: POLL.normal,
  });
}

/** Replaces the whole specification. The API description does not contain this request. */
export async function patchPolicyTemplate(template: PolicyTemplate): Promise<void> {
  await client.patch<unknown, unknown, true>({
    url: '/api/v2/policytemplates/{template_name}',
    path: {template_name: template.name!},
    headers: {'Content-Type': 'application/json'},
    body: template,
    throwOnError: true,
  });
}
