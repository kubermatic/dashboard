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

import {useQuery} from '@tanstack/react-query';
import {useEffect, useState, type ReactNode} from 'react';
import {
  calculateProjectResourceQuotaUpdate,
  type CalculateProjectResourceQuotaUpdateData,
  type Quota,
  type ResourceQuotaUpdateCalculation,
} from '@/api/generated';
import {useFeatureGates} from '@/data/projects';
import {LimitMeter} from './limit-meter';
import {useProjectQuota} from './project-quota';

const DELAY_MS = 500;

interface QuotaEstimateProps {
  projectId: string;
  payload?: Record<string, unknown>;
  onExceeded?: (exceeded: boolean) => void;
}

/** The payload when it has not changed for a moment, so that typing a number does not send a request for each digit. */
function useSettled(payload?: Record<string, unknown>): string | undefined {
  const current = payload && JSON.stringify(payload);
  const [settled, setSettled] = useState(current);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(current), DELAY_MS);
    return () => clearTimeout(timer);
  }, [current]);
  return settled;
}

/** How much of its quota a project uses, and would use with the given machines. Shows nothing without a quota. */
export function QuotaEstimate({projectId, payload, onExceeded}: QuotaEstimateProps): ReactNode {
  const quota = useProjectQuota(projectId);
  const {data: gates} = useFeatureGates();
  const settled = useSettled(payload);
  const calculated = useQuery({
    queryKey: ['quota-calculation', projectId, settled],
    queryFn: async ({signal}) =>
      (
        await calculateProjectResourceQuotaUpdate({
          path: {project_id: projectId},
          body: JSON.parse(settled!) as CalculateProjectResourceQuotaUpdateData['body'],
          signal,
          throwOnError: true,
        })
      ).data as ResourceQuotaUpdateCalculation,
    // Without a quota there is nothing to compare with.
    enabled: !!quota && !!settled,
    placeholderData: previous => previous,
    retry: false,
    meta: {silent: true},
  }).data?.calculatedQuota;
  const estimate = payload && calculated;

  const limits = quota?.quota ?? {};
  const usage = quota?.status?.globalUsage ?? {};
  const accelerators = (of?: Quota): Record<string, string> => of?.accelerators?.[0]?.resources ?? {};
  const rows: [label: string, used?: number, estimated?: number, limit?: number, unit?: string][] = [
    ['CPU', usage.cpu, estimate?.cpu, limits.cpu],
    ['Memory', usage.memory, estimate?.memory, limits.memory, ' GB'],
    ['Disk', usage.storage, estimate?.storage, limits.storage, ' GB'],
  ];
  // Only machines on KubeVirt can have accelerators.
  if (gates?.kubeVirtAcceleratorQuota && (!payload || payload.kubevirtNodeSize)) {
    for (const [name, limit] of Object.entries(accelerators(limits))) {
      const estimated = estimate && Number(accelerators(estimate)[name] ?? 0);
      rows.push([name, Number(accelerators(usage)[name] ?? 0), estimated, Number(limit)]);
    }
  }
  const limited = rows.filter(([, , , limit]) => limit !== undefined);
  const isExceeded = limited.some(([, , estimated, limit]) => estimated !== undefined && estimated > limit!);

  useEffect(() => {
    onExceeded?.(isExceeded);
  }, [isExceeded, onExceeded]);

  if (limited.length === 0) {
    return null;
  }
  return (
    <fieldset className="flex min-w-0 flex-col gap-3 rounded-md border p-3">
      <legend className="px-1 text-sm font-medium">
        {estimate ? 'Estimated use of the project quota' : 'Project Quota'}
      </legend>
      {limited.map(([label, used, estimated, limit, unit]) => (
        <LimitMeter key={label} label={label} used={estimated ?? used} limit={limit} unit={unit} />
      ))}
      {isExceeded && (
        <p role="alert" className="text-sm text-destructive">
          The estimated quota will exceed project quota.
        </p>
      )}
    </fieldset>
  );
}
