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

import {
  DataTable,
  DescriptionItem,
  DescriptionList,
  ErrorState,
  Page,
  PageContent,
  PageHeader,
  Section,
  Spinner,
  type ColumnDef,
} from '@kubermatic/ui-kit';
import {Download, Trash2} from '@kubermatic/ui-kit/icons';
import {useMutation} from '@tanstack/react-query';
import {useState, type ReactNode} from 'react';
import {Link, useParams} from 'react-router';
import {deleteMeteringReport, getMeteringReport, type MeteringReport} from '@/api/generated';
import {RowAction} from '@/components/action-button';
import {DeleteDialog} from '@/components/delete-dialog';
import {RelativeTime} from '@/components/relative-time';
import {useUserSettings} from '@/data/me';
import {days, REPORTS, retentionText, useReports, useSchedule} from './data';

/** Details of a schedule, with its reports. */
export function SchedulePage(): ReactNode {
  const {scheduleId = ''} = useParams();
  const schedule = useSchedule(scheduleId);
  return (
    <Page>
      <PageHeader back={{label: 'Back to Metering', render: <Link to="/settings/metering" />}} title={scheduleId} />
      <PageContent className="flex flex-col gap-6">
        <Section title="Details">
          {schedule.data ? (
            <DescriptionList>
              <DescriptionItem term="Report Retention">{retentionText(schedule.data)}</DescriptionItem>
              <DescriptionItem term="Interval">{days(schedule.data.interval)}</DescriptionItem>
              <DescriptionItem term="Schedule">{schedule.data.schedule}</DescriptionItem>
            </DescriptionList>
          ) : schedule.error ? (
            <ErrorState error={schedule.error} onRetry={() => void schedule.refetch()} />
          ) : (
            <Spinner label="Loading the schedule" />
          )}
        </Section>
        <Section title="Reports">
          <Reports schedule={scheduleId} />
        </Section>
      </PageContent>
    </Page>
  );
}

/** Reports of old versions. Shows nothing when there are none. */
export function LegacyReports(): ReactNode {
  const count = useReports().data?.length;
  return (
    !!count && (
      <Section
        title="Legacy Reports"
        description="Legacy reports were generated before KKP version 2.21. Reports generated after 2.21 have improved file format and differentiate between namespace and cluster reports."
      >
        <details>
          <summary className="cursor-pointer text-sm font-medium">
            {count} {count === 1 ? 'report' : 'reports'}
          </summary>
          <div className="pt-4">
            <Reports />
          </div>
        </details>
      </Section>
    )
  );
}

function Reports({schedule}: {schedule?: string}): ReactNode {
  const {itemsPerPage} = useUserSettings();
  const reports = useReports(schedule);
  const [removing, setRemoving] = useState<MeteringReport>();
  const query = schedule ? {configuration_name: schedule} : {};

  const download = useMutation({
    mutationFn: async (name: string) =>
      (await getMeteringReport({path: {report_name: name}, query, throwOnError: true})).data as string,
    onSuccess: url => void window.open(url, '_blank', 'noopener'),
  });

  const columns: ColumnDef<MeteringReport>[] = [
    {accessorKey: 'name', header: 'Name'},
    {accessorKey: 'size', header: 'Size', cell: ({row}) => sizeText(row.original.size)},
    {
      accessorKey: 'lastModified',
      header: 'Created',
      cell: ({row}) => <RelativeTime value={row.original.lastModified} />,
    },
    {
      id: 'actions',
      header: '',
      enableSorting: false,
      cell: ({row: {original: report}}) => (
        <div className="flex justify-end gap-1">
          <RowAction
            id="km-download-report-button"
            label="Download report"
            icon={<Download />}
            allowed={!download.isPending}
            reason="Preparing the download"
            onClick={() => download.mutate(report.name ?? '')}
          />
          <RowAction label="Delete report" icon={<Trash2 />} allowed onClick={() => setRemoving(report)} />
        </div>
      ),
    },
  ];

  return (
    <>
      <DataTable
        caption="Reports"
        data={reports.data ?? []}
        columns={columns}
        getRowId={report => report.name ?? ''}
        loading={reports.isPending}
        error={reports.data ? undefined : reports.error}
        onRetry={() => void reports.refetch()}
        emptyMessage="No reports available."
        initialSorting={[{id: 'lastModified', desc: true}]}
        pageSize={itemsPerPage}
      />
      {removing && (
        <DeleteDialog
          title="Delete Metering Report"
          description={
            <>
              Do you want to delete <b>{removing.name}</b> report permanently? This change is permanent.
            </>
          }
          onDelete={() => deleteMeteringReport({path: {report_name: removing.name ?? ''}, query, throwOnError: true})}
          success={`Deleting the ${removing.name} report`}
          invalidate={[REPORTS]}
          onClose={() => setRemoving(undefined)}
        />
      )}
    </>
  );
}

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
const BASE = 1024;

function sizeText(bytes = 0): string {
  let size = bytes;
  let unit = 0;
  while (size > BASE && unit < UNITS.length - 1) {
    size /= BASE;
    unit++;
  }
  return `${size.toFixed(0)} ${UNITS[unit]}`;
}
