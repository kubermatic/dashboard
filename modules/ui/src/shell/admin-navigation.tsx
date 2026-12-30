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
import {
  AppWindow,
  ArchiveRestore,
  Bell,
  Eye,
  ChartColumn,
  Gauge,
  KeyRound,
  Link2,
  Megaphone,
  PieChart,
  ScrollText,
  Server,
  ShieldCheck,
  ShieldUser,
  SlidersHorizontal,
  Sprout,
  Users,
} from '@kubermatic/ui-kit/icons';
import {edition} from '@edition';
import type {ReactNode} from 'react';
import {Link, useLocation} from 'react-router';

/** The sidebar entries of the admin panel. */
export function useAdminNavigation(): NavSection[] {
  const current = useLocation().pathname.split('/')[2];
  const page = (view: string, label: string, icon: ReactNode, id = view): NavItem => ({
    label,
    icon,
    isActive: current === view,
    render: <Link id={`km-nav-item-${id}`} to={`/settings/${view}`} />,
  });
  const enterprise = (item: NavItem): NavItem[] => (edition.isEnterprise ? [item] : []);

  return [
    {
      label: 'Interface',
      items: [
        page('defaults', 'Defaults', <SlidersHorizontal />),
        page('limits', 'Limits', <Gauge />),
        page('customization', 'Customization', <Link2 />),
        page('announcements', 'Announcements', <Megaphone />),
      ],
    },
    {
      label: 'Manage Resources',
      items: [
        page('seeds', 'Seed Configuration', <Sprout />, 'SeedConfiguration'),
        page('datacenters', 'Datacenters', <Server />, 'dc'),
        page('presets', 'Provider Presets', <KeyRound />),
        page('applications', 'Applications', <AppWindow />),
        page('backupdestinations', 'Backup Destinations', <ArchiveRestore />),
        ...enterprise(page('quotas', 'Project Quotas', <PieChart />)),
        page('opa', 'Open Policy Agent', <ScrollText />),
        ...enterprise(page('kyvernopolicies', 'Kyverno Policies', <ShieldCheck />)),
      ],
    },
    {
      label: 'Monitoring',
      items: [
        page('rulegroups', 'Rule Groups', <Bell />),
        ...enterprise(page('metering', 'Metering', <ChartColumn />)),
      ],
    },
    {
      label: 'Users',
      items: [
        page('accounts', 'Accounts', <Users />, 'users'),
        page('administrators', 'Administrators', <ShieldUser />),
        page('globalviewers', 'Global Viewers', <Eye />, 'global-viewers'),
      ],
    },
  ];
}
