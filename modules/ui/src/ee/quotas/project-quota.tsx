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

import {Section} from '@kubermatic/ui-kit';
import {useQuery} from '@tanstack/react-query';
import type {ReactNode} from 'react';
import {getProjectQuota, listResourceQuotas, type Quota, type ResourceQuota} from '@/api/generated';
import {POLL} from '@/api/query';
import {useMe} from '@/data/me';
import {useFeatureGates} from '@/data/projects';
import {LimitMeter} from './limit-meter';

export function useProjectQuota(projectId: string): ResourceQuota | undefined {
  const me = useMe();
  const isAdmin = !!me?.isAdmin;
  const {data} = useQuery({
    queryKey: ['project-quota', projectId, {isAdmin}],
    queryFn: async ({signal}) => {
      // An administrator is not necessarily a member of the project, so they use the list of all quotas.
      if (isAdmin) {
        const quotas = (await listResourceQuotas({signal, throwOnError: true})).data as ResourceQuota[] | null;
        return quotas?.find(quota => quota.subjectName === projectId) ?? null;
      }
      return (await getProjectQuota({path: {project_id: projectId}, signal, throwOnError: true}))
        .data as ResourceQuota | null;
    },
    refetchInterval: POLL.normal,
    enabled: !!me,
    // Most projects have no quota.
    retry: false,
    meta: {silent: true},
  });
  return data ?? undefined;
}

/** How much of its quota a project uses. Shows nothing when there is no quota. */
export function ProjectQuota({projectId}: {projectId: string}): ReactNode {
  const quota = useProjectQuota(projectId);
  const {data: gates} = useFeatureGates();
  const limits = quota?.quota ?? {};
  const usage = quota?.status?.globalUsage ?? {};
  const accelerators = (of: Quota): Record<string, string> => of.accelerators?.[0]?.resources ?? {};

  const rows: [label: string, used: number | undefined, limit: number | undefined, unit: string][] = [
    ['CPU', usage.cpu, limits.cpu, ''],
    ['Memory', usage.memory, limits.memory, ' GB'],
    ['Disk', usage.storage, limits.storage, ' GB'],
  ];
  if (gates?.kubeVirtAcceleratorQuota) {
    for (const [name, limit] of Object.entries(accelerators(limits))) {
      rows.push([name, Number(accelerators(usage)[name] ?? 0), Number(limit), '']);
    }
  }
  const limited = rows.filter(([, , limit]) => limit !== undefined);
  if (limited.length === 0) {
    return null;
  }

  return (
    <Section title="Project Quota">
      <div className="flex flex-col gap-4">
        {limited.map(([label, used, limit, unit]) => (
          <LimitMeter key={label} label={label} used={used} limit={limit} unit={unit} />
        ))}
      </div>
    </Section>
  );
}
