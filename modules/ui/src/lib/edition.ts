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

import type {ComponentType, ReactNode} from 'react';
import type {Cluster} from '@/api/generated';
import type {PageLoader} from './lazy-page';

/** What an edition adds to the shared code. */
export interface Edition {
  isEnterprise: boolean;
  /** Extra pages inside a project, by path segment. */
  projectPages: Record<string, PageLoader>;
  /** Extra pages of the admin panel, by path segment. */
  adminPages: Record<string, PageLoader>;
  /** Lets users choose a theme. */
  ThemeField?: () => ReactNode;
  /** Extra parts of the project overview. */
  ProjectQuota?: (props: {projectId: string}) => ReactNode;
  /**
   * How much of its quota a project would use with the machines of `payload`: their size and number, and what they
   * replace. Without a payload it shows what is in use now.
   */
  QuotaEstimate?: (props: {
    projectId: string;
    payload?: Record<string, unknown>;
    onExceeded?: (exceeded: boolean) => void;
  }) => ReactNode;
  GroupNames?: (props: {projectId: string}) => ReactNode;
  /** An extra tab of the OPA settings, loaded on demand. */
  AllowedRegistries?: ComponentType;
  /** An extra tab of a cluster, loaded on demand. */
  ClusterKyvernoPolicies?: ComponentType<{projectId: string; cluster: Cluster}>;
  /** The storage location for the backups of a cluster, loaded on demand. */
  ClusterStorageLocation?: ComponentType<{
    projectId: string;
    value: string;
    onChange: (name: string) => void;
    error?: string;
  }>;
}
