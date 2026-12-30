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

import {StatusBadge} from '@kubermatic/ui-kit';
import type {ReactNode} from 'react';
import type {ExternalCluster} from '@/api/generated';
import {externalClusterStatus} from '@/lib/clusters';

/** The state of a cluster, with the message of the provider. */
export function ExternalStatus({cluster}: {cluster: ExternalCluster}): ReactNode {
  const {tone, text} = externalClusterStatus(cluster);
  const message = cluster.status?.statusMessage;
  return (
    <span className="flex max-w-80 flex-col items-start gap-1">
      <StatusBadge tone={tone}>{text}</StatusBadge>
      {message && (
        <span className="line-clamp-2 text-xs break-words whitespace-normal text-muted-foreground" title={message}>
          {message}
        </span>
      )}
    </span>
  );
}
