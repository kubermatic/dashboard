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

import {
  AppFooter,
  AppHeader,
  AppShell,
  BrandProvider,
  Combobox,
  Logo,
  MenuItem,
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarNav,
  SidebarProvider,
  UserMenu,
  useTheme,
  type NavSection,
} from '@kubermatic/ui-kit';
import type {ReactNode} from 'react';
import {Link, Outlet, useLocation, useNavigate, useParams} from 'react-router';
import {logout} from '@/api/session';
import {headerStyle} from '@/config/branding';
import {useAppConfig} from '@/config/config';
import {openClassicUI} from '@/config/ui-choice';
import {useLiveMe, useMe, useMeQuery, usePatchUserSettings, useUserSettings} from '@/data/me';
import {useProjects} from '@/data/projects';
import {useAdminSettings, useLiveAdminSettings} from '@/data/settings';
import {useBackButton} from '@/lib/back-button';
import {linkIcon, linksIn} from '@/lib/custom-links';
import {useAdminNavigation} from './admin-navigation';
import {AnnouncementBanner} from './announcements';
import {HelpMenu} from './help-menu';
import {BACK_TO_PROJECTS, useCustomNavigation, useProjectNavigation} from './navigation';
import {Notifications} from './notifications';
import {usePageTitle} from './page-title';

/** The frame of every page after the login. */
export function Shell(): ReactNode {
  useLiveMe();
  useLiveAdminSettings();
  usePageTitle();
  useBackButton();
  const {projectID} = useParams();
  const {pathname} = useLocation();
  const {data: me, isPending} = useMeQuery();
  const inAdminPanel = pathname.split('/')[1] === 'settings' && !!me?.isAdmin;
  const hasSidebar = !!projectID || inAdminPanel;
  const {collapseSidenav} = useUserSettings();
  const patchSettings = usePatchUserSettings();
  const {branding} = useAppConfig().config;

  return (
    <BrandProvider brand={useBrandConfig()}>
      <SidebarProvider
        collapsed={collapseSidenav}
        onCollapsedChange={collapsed => patchSettings({collapseSidenav: collapsed})}
      >
        <AppShell
          providers={false}
          layout="header-first"
          sidebar={inAdminPanel ? <AdminSidebar /> : projectID && <ProjectSidebar projectId={projectID} />}
          header={
            <AppHeader
              style={headerStyle(branding)}
              // On phones the sidebar button and the project selector need the space.
              brand={
                <span className={hasSidebar ? 'max-sm:hidden' : undefined}>
                  <Logo />
                </span>
              }
              sidebarTrigger={hasSidebar ? 'always' : 'never'}
              actions={
                <>
                  <HelpMenu />
                  <Notifications />
                </>
              }
              user={<CurrentUserMenu />}
            >
              {projectID && <ProjectSelector projectId={projectID} />}
            </AppHeader>
          }
          footer={<Footer />}
        >
          <AnnouncementBanner />
          {/* Without the user, every action would look forbidden. */}
          {!isPending && <Outlet />}
        </AppShell>
      </SidebarProvider>
    </BrandProvider>
  );
}

function ProjectSidebar({projectId}: {projectId: string}): ReactNode {
  // One list, because two of them would share the height and hide entries.
  const sections = [...useProjectNavigation(projectId), ...useCustomNavigation()];
  return <PageSidebar label="Project navigation" sections={sections} />;
}

function AdminSidebar(): ReactNode {
  return <PageSidebar label="Admin navigation" sections={useAdminNavigation()} />;
}

function PageSidebar({label, sections}: {label: string; sections: NavSection[]}): ReactNode {
  return (
    <Sidebar label={label}>
      <SidebarContent>
        <SidebarNav sections={sections} />
      </SidebarContent>
      <SidebarFooter>
        <SidebarNav sections={BACK_TO_PROJECTS} />
      </SidebarFooter>
    </Sidebar>
  );
}

function ProjectSelector({projectId}: {projectId: string}): ReactNode {
  const navigate = useNavigate();
  const {displayAllProjectsForAdmin} = useUserSettings();
  const {data: projects = [], isPending} = useProjects(displayAllProjectsForAdmin);
  return (
    <div className="w-64 min-w-0">
      <Combobox
        aria-label="Project"
        options={projects.map(project => ({value: project.id ?? '', label: project.name ?? ''}))}
        value={projectId}
        loading={isPending}
        onValueChange={id => id && id !== projectId && navigate(`/projects/${id}`)}
      />
    </div>
  );
}

function CurrentUserMenu(): ReactNode {
  const me = useMe();
  const navigate = useNavigate();
  return (
    <UserMenu user={me} onSignOut={() => void logout()}>
      <MenuItem id="km-navbar-user-settings-btn" onClick={() => navigate('/account')}>
        User Settings
      </MenuItem>
      {me?.isAdmin && (
        <MenuItem id="km-navbar-admin-settings-btn" onClick={() => navigate('/settings')}>
          Admin Panel
        </MenuItem>
      )}
      <MenuItem onClick={openClassicUI}>Switch to classic UI</MenuItem>
    </UserMenu>
  );
}

function Footer(): ReactNode {
  const {config, version} = useAppConfig();
  const {customLinks, displayDemoInfo, displayTermsOfService} = useAdminSettings();
  const branding = config.branding ?? {};
  return (
    <AppFooter>
      <a href={branding.product_url || 'https://www.kubermatic.com/'} target="_blank" rel="noopener">
        powered by {branding.product_name || 'Kubermatic'}
      </a>
      {!branding.hide_version && (
        <>
          <span>{version.distance === 0 ? version.tag : version.hash}</span>
          <span id="km-edition">{version.edition}</span>
        </>
      )}
      {displayTermsOfService && <Link to="/terms-of-service">Terms of Service</Link>}
      {displayDemoInfo && <span>Demo system</span>}
      {linksIn(customLinks, 'footer').map(link => (
        <a
          key={`${link.label}${link.url}`}
          href={link.url}
          title={link.label}
          target="_blank"
          rel="noopener noreferrer"
        >
          <img src={linkIcon(link)} alt={link.label} className="size-5 dark:invert" />
        </a>
      ))}
    </AppFooter>
  );
}

function useBrandConfig(): Parameters<typeof BrandProvider>[0]['brand'] {
  const {branding = {}} = useAppConfig().config;
  const {resolvedTheme} = useTheme();
  const dark = resolvedTheme === 'dark';
  const name = branding.product_name || 'Kubermatic';
  const logo = (dark && branding.logo_dark_url) || branding.logo_url;
  return {
    name,
    homeLink: <Link to="/projects" />,
    logo: (
      // The kit adds the product name for screen readers.
      <img
        src={logo || '/assets/images/branding/logo.svg'}
        alt=""
        className={`h-7 w-auto max-w-52 object-contain ${dark && !logo ? 'brightness-0 invert' : ''}`}
      />
    ),
  };
}
