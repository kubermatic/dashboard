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

import type {User} from '@/api/generated';
import {useAppConfig, type GroupConfig, type Permission} from '@/config/config';
import {useMe} from '@/data/me';

// Most powerful first. A user can have several roles in a project, for example through groups.
const ROLES = [
  ['owners', 'Owner'],
  ['projectmanagers', 'Project Manager'],
  ['editors', 'Editor'],
  ['viewers', 'Viewer'],
] as const;

export const NO_PERMISSION =
  'You do not have permission to perform this action. Contact the project owner to change your membership role.';

export function roleInProject(user: User | undefined, projectId: string): string {
  const roles = (user?.projects ?? []).filter(project => project.id === projectId).map(project => project.group);
  if (user?.isGlobalViewer) {
    roles.push('viewers');
  }
  return ROLES.find(([role]) => roles.includes(role))?.[0] ?? '';
}

/** Turns an internal group name, such as "editors-abc123", into a role name. */
export function roleName(group = ''): string {
  return ROLES.find(([role]) => group.includes(role))?.[1] ?? '';
}

export function isAllowed(
  user: User | undefined,
  config: GroupConfig | undefined,
  view: string,
  permission: Permission,
): boolean {
  if (!user) {
    return false;
  }
  if (user.isAdmin) {
    return true;
  }
  // Without a rule the API decides.
  const rule = config?.[view];
  return rule ? !!rule[permission] : true;
}

/** Whether the current user may do something in the project. The API checks this again. */
export function usePermission(projectId: string): (view: string, permission: Permission) => boolean {
  const user = useMe();
  const {groups} = useAppConfig();
  const config = groups[roleInProject(user, projectId)];
  return (view, permission) => isAllowed(user, config, view, permission);
}
