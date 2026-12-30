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

import {Button, buttonVariants} from '@kubermatic/ui-kit';
import {Maximize2, X} from '@kubermatic/ui-kit/icons';
import type {ReactNode} from 'react';
import {Link} from 'react-router';
import type {Cluster} from '@/api/generated';
import {Terminal} from './terminal';

interface Props {
  projectId: string;
  cluster: Cluster;
  onClose: () => void;
}

/** A shell for the cluster at the bottom of the window. */
export function TerminalPanel({projectId, cluster, onClose}: Props): ReactNode {
  return (
    <section
      aria-label="Web Terminal"
      className="fixed inset-x-0 bottom-0 z-40 flex h-1/2 flex-col border-t bg-background shadow-lg"
    >
      <header className="flex items-center gap-1 border-b px-4 py-1">
        <h2 className="mr-auto text-sm font-medium">Web Terminal</h2>
        <Link
          aria-label="Maximize terminal"
          className={buttonVariants({variant: 'ghost', size: 'icon'})}
          to={`/projects/${projectId}/clusters/${cluster.id}/terminal`}
        >
          <Maximize2 />
        </Link>
        <Button variant="ghost" size="icon" aria-label="Close terminal" onClick={onClose}>
          <X />
        </Button>
      </header>
      <Terminal projectId={projectId} cluster={cluster} />
    </section>
  );
}
