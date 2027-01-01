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

import type {Project} from '@/api/generated';
import {useAppConfig} from '@/config/config';
import {useMe} from '@/data/me';
import {useAdminSettings} from '@/data/settings';
import {NO_PERMISSION, isAllowed, roleInProject} from '@/lib/permissions';

export const ADMINS_ONLY = 'Only administrators can do this.';

/** Tells why the user may not change a project, or undefined if it is allowed. The API checks this again. */
export function useProjectRefusal(): (project: Project, permission: 'edit' | 'delete') => string | undefined {
  const me = useMe();
  const {groups} = useAppConfig();
  const {restrictProjectDeletion, restrictProjectModification} = useAdminSettings();

  return (project, permission) => {
    if (project.status === 'Terminating') {
      return 'The project is being deleted.';
    }
    if ((permission === 'edit' ? restrictProjectModification : restrictProjectDeletion) && !me?.isAdmin) {
      return ADMINS_ONLY;
    }
    const config = groups[roleInProject(me, project.id ?? '')];
    return isAllowed(me, config, 'projects', permission) ? undefined : NO_PERMISSION;
  };
}
