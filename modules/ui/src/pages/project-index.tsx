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

import {Spinner} from '@kubermatic/ui-kit';
import type {ReactNode} from 'react';
import {Navigate, useLocation} from 'react-router';
import {useMe, useUserSettings} from '@/data/me';
import {useProjects} from '@/data/projects';

/** Opens the page that the user chose for projects. */
export function ProjectIndex(): ReactNode {
  const me = useMe();
  return me ? <Navigate to={me.userSettings?.useClustersView ? 'clusters' : 'overview'} replace /> : <Spinner />;
}

/** Opens the user's default project, but only if the projects page is the first one after the login. */
export function DefaultProjectRedirect(): ReactNode {
  const {key, state} = useLocation();
  const {selectedProjectID, displayAllProjectsForAdmin} = useUserSettings();
  const {data: projects} = useProjects(displayAllProjectsForAdmin);
  // React Router uses this key for the page that the browser loaded.
  const isFirstPage = key === 'default' || !!(state as {fromLogin?: boolean} | null)?.fromLogin;
  const project = projects?.find(({id, status}) => id === selectedProjectID && status === 'Active');
  return isFirstPage && project ? <Navigate to={`/projects/${project.id}`} replace /> : null;
}
