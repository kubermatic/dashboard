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
import {Setting, SettingsPage, SettingsSection, Toggle} from '../settings-form';
import {CustomLinks} from './custom-links';

export function CustomizationPage(): ReactNode {
  return (
    <SettingsPage title="Customization">
      {(settings, patch) => (
        <SettingsSection title="Links">
          <Setting
            label="Custom Links"
            info="Customize your theme or improve the workflow by adding links in the sidebar or footer."
          >
            <CustomLinks links={settings.customLinks} onSave={customLinks => patch({customLinks})} />
          </Setting>
          <Setting label="Built-in Links">
            <Toggle
              id="km-api-docs-setting"
              label="Display API Docs"
              checked={settings.displayAPIDocs}
              onChange={displayAPIDocs => patch({displayAPIDocs})}
            />
            <Toggle
              id="km-tos-setting"
              label="Display Terms of Service"
              checked={settings.displayTermsOfService}
              onChange={displayTermsOfService => patch({displayTermsOfService})}
            />
            <Toggle
              id="km-demo-info-setting"
              label="Display Demo Information"
              checked={settings.displayDemoInfo}
              onChange={displayDemoInfo => patch({displayDemoInfo})}
            />
            <Toggle
              id="km-changelog-setting"
              label="Display What's New"
              checked={!settings.disableChangelogPopup}
              onChange={checked => patch({disableChangelogPopup: !checked})}
            />
          </Setting>
        </SettingsSection>
      )}
    </SettingsPage>
  );
}
