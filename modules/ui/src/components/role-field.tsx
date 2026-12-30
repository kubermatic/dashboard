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

import {Field, RadioGroup, RadioGroupItem} from '@kubermatic/ui-kit';
import type {ReactNode} from 'react';

export interface Role {
  value: string;
  label: string;
  description: string;
}

export const OWNER: Role = {
  value: 'owners',
  label: 'Owner',
  description: 'Full access, allows all actions, also able to remove other owners and groups from the project',
};
export const PROJECT_MANAGER: Role = {
  value: 'projectmanagers',
  label: 'Project Manager',
  description: 'Manage the project, members and service accounts, no access to clusters',
};
export const EDITOR: Role = {
  value: 'editors',
  label: 'Editor',
  description: 'Write access and management of clusters, nodes and SSH keys',
};
export const VIEWER: Role = {
  value: 'viewers',
  label: 'Viewer',
  description: 'Read-only access, can only view existing resources',
};

interface RoleFieldProps {
  label: string;
  roles: readonly Role[];
  value: string;
  onChange: (value: string) => void;
  error?: string;
}

export function RoleField({label, roles, value, onChange, error}: RoleFieldProps): ReactNode {
  return (
    <Field label={label} error={error} required>
      <RadioGroup aria-label={label} value={value} onValueChange={next => onChange(String(next))}>
        {roles.map(role => (
          <RadioGroupItem key={role.value} value={role.value}>
            <span className="flex flex-col">
              <span className="font-medium">{role.label}</span>
              <span className="text-sm text-muted-foreground">{role.description}</span>
            </span>
          </RadioGroupItem>
        ))}
      </RadioGroup>
    </Field>
  );
}
