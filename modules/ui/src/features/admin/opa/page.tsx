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

import {Alert, Page, PageContent, PageHeader, Tabs, TabsPanel, TabsTab} from '@kubermatic/ui-kit';
import {ScrollTabsList} from '@/components/scroll-tabs-list';
import {useTab} from '@/lib/tab';
import {edition} from '@edition';
import {Suspense, type ReactNode} from 'react';
import {ConstraintTemplates} from './constraint-templates';
import {DefaultConstraints} from './default-constraints';

export function OpaPage(): ReactNode {
  const {AllowedRegistries} = edition;
  const tab = useTab(['templates', 'constraints', ...(AllowedRegistries ? ['registries'] : [])]);
  return (
    <Page>
      <PageHeader title="Open Policy Agent" />
      <PageContent className="flex flex-col gap-6">
        <Alert tone="warning">
          OPA (Open Policy Agent) has been deprecated in KKP 2.28 and will be removed in a future release. Kyverno has
          replaced it as an Enterprise Edition feature for policy management.
        </Alert>
        <Tabs id="km-admin-opa-card" {...tab}>
          <ScrollTabsList>
            <TabsTab value="templates">Constraint Templates</TabsTab>
            <TabsTab value="constraints">Default Constraints</TabsTab>
            {AllowedRegistries && <TabsTab value="registries">Allowed Registries</TabsTab>}
          </ScrollTabsList>
          <TabsPanel value="templates">
            <ConstraintTemplates />
          </TabsPanel>
          <TabsPanel value="constraints">
            <DefaultConstraints />
          </TabsPanel>
          {AllowedRegistries && (
            <TabsPanel value="registries">
              <Suspense>
                <AllowedRegistries />
              </Suspense>
            </TabsPanel>
          )}
        </Tabs>
      </PageContent>
    </Page>
  );
}
