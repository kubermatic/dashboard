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

import type {ReactNode} from 'react';
import type {MachineFlavorFilter} from '@/api/generated';
import {SavedNumber, Setting, SettingsPage, SettingsSection, Toggle} from '../settings-form';

const RESOURCES = [
  ['minCPU', 'Min CPU', 'km-cpu-resource-quota-setting'],
  ['maxCPU', 'Max CPU', undefined],
  ['minRAM', 'Min RAM (GB)', 'km-ram-resource-quota-setting'],
  ['maxRAM', 'Max RAM (GB)', undefined],
] as const satisfies [keyof MachineFlavorFilter, string, string | undefined][];

export function LimitsPage(): ReactNode {
  return (
    <SettingsPage title="Limits">
      {(settings, patch) => (
        <SettingsSection title="Limits">
          <Setting
            label="Project Restrictions"
            info="Control which project operations are restricted to administrators only. When enabled, regular users will not be able to perform these actions."
          >
            <Toggle
              id="km-project-admin-only-setting"
              label="Restrict Creation to Administrators"
              checked={settings.restrictProjectCreation}
              onChange={restrictProjectCreation => patch({restrictProjectCreation})}
            />
            <Toggle
              label="Restrict Modification to Administrators"
              checked={settings.restrictProjectModification}
              onChange={restrictProjectModification => patch({restrictProjectModification})}
            />
            <Toggle
              label="Restrict Deletion to Administrators"
              checked={settings.restrictProjectDeletion}
              onChange={restrictProjectDeletion => patch({restrictProjectDeletion})}
            />
          </Setting>
          <Setting
            label="User Projects Limit"
            info="Limit the amount of projects users are allowed to create. Set the limit to 0 to allow unlimited project creation for users. This setting does not affect administrators."
          >
            <SavedNumber
              id="km-project-limit-setting"
              label="User Projects Limit"
              value={settings.userProjectsLimit}
              onSave={userProjectsLimit => patch({userProjectsLimit})}
            />
          </Setting>
          <Setting
            label="Resource Filter"
            info="Hides machine sizes that do not meet the specified conditions in wizard and edit dialogs. Set limit to 0 for the respective limit to be disabled. Datacenter level resource filter values will have higher precedence over global settings."
          >
            <div className="flex flex-wrap gap-4">
              {RESOURCES.map(([key, label, id]) => (
                <div key={key}>
                  <SavedNumber
                    id={id}
                    label={label}
                    value={settings.machineDeploymentVMResourceQuota?.[key]}
                    onSave={value => patch({machineDeploymentVMResourceQuota: {[key]: value}})}
                  />
                </div>
              ))}
            </div>
            <Toggle
              label="Enable GPU"
              checked={settings.machineDeploymentVMResourceQuota?.enableGPU}
              onChange={enableGPU => patch({machineDeploymentVMResourceQuota: {enableGPU}})}
            />
          </Setting>
        </SettingsSection>
      )}
    </SettingsPage>
  );
}
