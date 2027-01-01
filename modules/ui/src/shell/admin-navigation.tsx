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

import type {NavItem, NavSection} from '@kubermatic/ui-kit';
import {ChartColumn, Server, SlidersHorizontal, Users} from '@kubermatic/ui-kit/icons';
import {edition} from '@edition';
import {Link, useLocation} from 'react-router';
import {group} from './navigation';

/** The sidebar entries of the admin panel. */
export function useAdminNavigation(): NavSection[] {
  const current = useLocation().pathname.split('/')[2];
  const page = (view: string, label: string, id = view): NavItem => ({
    label,
    isActive: current === view,
    render: <Link id={`km-nav-item-${id}`} to={`/settings/${view}`} />,
  });
  const enterprise = (item: NavItem): NavItem[] => (edition.isEnterprise ? [item] : []);

  return [
    {
      items: [
        {
          ...group('Interface'),
          icon: <SlidersHorizontal />,
          items: [
            page('defaults', 'Defaults'),
            page('limits', 'Limits'),
            page('customization', 'Customization'),
            page('announcements', 'Announcements'),
          ],
        },
        {
          ...group('Manage Resources'),
          icon: <Server />,
          items: [
            page('seeds', 'Seed Configuration', 'SeedConfiguration'),
            page('datacenters', 'Datacenters', 'dc'),
            page('presets', 'Provider Presets'),
            page('applications', 'Applications'),
            page('backupdestinations', 'Backup Destinations'),
            ...enterprise(page('quotas', 'Project Quotas')),
            page('opa', 'Open Policy Agent'),
            ...enterprise(page('kyvernopolicies', 'Kyverno Policies')),
          ],
        },
        {
          ...group('Monitoring'),
          icon: <ChartColumn />,
          items: [page('rulegroups', 'Rule Groups'), ...enterprise(page('metering', 'Metering'))],
        },
        {
          ...group('Users'),
          icon: <Users />,
          items: [
            page('accounts', 'Accounts', 'users'),
            page('administrators', 'Administrators'),
            page('globalviewers', 'Global Viewers', 'global-viewers'),
          ],
        },
      ],
    },
  ];
}
