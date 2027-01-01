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
import {
  getMeteringReportConfiguration,
  getSeedSettings,
  listMeteringReportConfigurations,
  listMeteringReports,
  type MeteringConfiguration,
  type MeteringReport,
  type MeteringReportConfiguration,
} from '@/api/generated';
import {POLL} from '@/api/query';
import {useSeedNames} from '@/data/datacenters';

export const CONFIGURATION = ['metering', 'configuration'];
export const SCHEDULES = ['metering', 'schedules'];
export const REPORTS = ['metering', 'reports'];

/** Reports of versions before 2.21 belong to no schedule. Their names have this prefix. */
const LEGACY_PREFIX = 'report-';

/** The generated type has no name, and calls the types "type". */
export interface Schedule extends Omit<MeteringReportConfiguration, 'type'> {
  name: string;
  types?: string[];
}

/** The configuration is the same for all seeds, so read it from the first one. */
export function useMeteringConfiguration(): UseQueryResult<MeteringConfiguration> {
  const [seed] = useSeedNames().data ?? [];
  return useQuery({
    queryKey: [...CONFIGURATION, seed],
    queryFn: async ({signal}) =>
      (await getSeedSettings({path: {seed_name: seed!}, signal, throwOnError: true})).data?.metering ?? {},
    enabled: !!seed,
  });
}

export function useSchedules(): UseQueryResult<Schedule[]> {
  return useQuery({
    queryKey: SCHEDULES,
    queryFn: async ({signal}) =>
      ((await listMeteringReportConfigurations({signal, throwOnError: true})).data ?? []) as unknown as Schedule[],
    refetchInterval: POLL.normal,
  });
}

export function useSchedule(name: string): UseQueryResult<Schedule> {
  return useQuery({
    queryKey: [...SCHEDULES, name],
    queryFn: async ({signal}) =>
      (await getMeteringReportConfiguration({path: {name}, signal, throwOnError: true})).data as unknown as Schedule,
  });
}

/** Reports of a schedule. Without a schedule, those that belong to none. */
export function useReports(schedule?: string): UseQueryResult<MeteringReport[]> {
  return useQuery({
    queryKey: [...REPORTS, schedule ?? null],
    queryFn: async ({signal}) => {
      const query = {configuration_name: schedule ?? LEGACY_PREFIX};
      const reports = (await listMeteringReports({query, signal, throwOnError: true})).data ?? [];
      const prefix = `${schedule}/`;
      return reports.map(({name = '', ...report}) => ({
        ...report,
        name: name.startsWith(prefix) ? name.slice(prefix.length) : name,
      }));
    },
    refetchInterval: schedule ? POLL.normal : false,
  });
}

export const days = (count: number | undefined): string => `${count ?? 0} ${count === 1 ? 'day' : 'days'}`;
export const retentionText = ({retention}: Schedule): string => (retention ? days(retention) : 'unconstrained');
