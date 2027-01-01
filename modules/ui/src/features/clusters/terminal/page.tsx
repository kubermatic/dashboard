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

import {ErrorState, Page, PageHeader, Spinner} from '@kubermatic/ui-kit';
import type {ReactNode} from 'react';
import {Link, useParams} from 'react-router';
import {useCluster} from '@/data/clusters';
import {useProjectId} from '@/data/projects';
import {Terminal} from './terminal';

/** A shell for a cluster that fills the page. */
export function TerminalPage(): ReactNode {
  const projectId = useProjectId();
  const {clusterID = ''} = useParams();
  const {data: cluster, error, refetch} = useCluster(projectId, clusterID);

  if (!cluster) {
    return error ? (
      <ErrorState error={error} onRetry={() => void refetch()} />
    ) : (
      <Spinner label="Loading cluster" className="m-auto" />
    );
  }
  return (
    <Page>
      <PageHeader
        back={{label: 'Back to Cluster', render: <Link to={`/projects/${projectId}/clusters/${clusterID}`} />}}
        title={`Web Terminal of ${cluster.name}`}
      />
      <div className="flex h-[70vh] flex-col overflow-hidden rounded-md border">
        <Terminal key={clusterID} projectId={projectId} cluster={cluster} />
      </div>
    </Page>
  );
}
