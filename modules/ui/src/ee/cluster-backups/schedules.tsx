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

import {CalendarPlus} from '@kubermatic/ui-kit/icons';
import {useState, type ReactNode} from 'react';
import type {Cluster} from '@/api/generated';
import {useProjectId} from '@/data/projects';
import {CreateDialog} from './create-dialog';
import {storageLocationName, type ClusterSchedule} from './data';
import {CreateAction, ResourceList, SelectorLabels} from './resource-list';

export function ClusterSchedulesPage(): ReactNode {
  const projectId = useProjectId();
  const [creatingIn, setCreatingIn] = useState<Cluster>();

  return (
    <>
      <ResourceList<ClusterSchedule>
        kind="clusterbackupschedule"
        columns={cluster => [
          {
            id: 'labels',
            header: 'Labels',
            enableSorting: false,
            cell: ({row}) => <SelectorLabels selector={row.original.spec.labelSelector} />,
          },
          {id: 'cluster', header: 'Cluster ID', accessorFn: ({spec}) => spec.clusterid},
          {id: 'destination', header: 'Destination', accessorFn: () => storageLocationName(cluster)},
          {id: 'schedule', header: 'Schedule', accessorFn: ({spec}) => spec.schedule},
        ]}
        actions={cluster =>
          cluster && (
            <CreateAction
              label="Create Cluster Schedule"
              icon={<CalendarPlus />}
              onClick={() => setCreatingIn(cluster)}
            />
          )
        }
      />
      {creatingIn && (
        <CreateDialog
          type="Schedule"
          projectId={projectId}
          cluster={creatingIn}
          onClose={() => setCreatingIn(undefined)}
        />
      )}
    </>
  );
}
