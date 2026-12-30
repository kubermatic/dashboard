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

import {Button, Menu, MenuContent, MenuItem, MenuLinkItem, MenuTrigger} from '@kubermatic/ui-kit';
import {CircleHelp, ExternalLink} from '@kubermatic/ui-kit/icons';
import {useState, type ReactNode} from 'react';
import {useNavigate} from 'react-router';
import {useAppConfig} from '@/config/config';
import {usePatchUserSettings, useMe} from '@/data/me';
import {useAdminSettings} from '@/data/settings';
import {linksIn} from '@/lib/custom-links';
import {releaseNotesUrl} from '@/lib/docs';
import {AnnouncementsDialog} from './announcements';

export function HelpMenu(): ReactNode {
  const navigate = useNavigate();
  const me = useMe();
  const patchSettings = usePatchUserSettings();
  const {config, version} = useAppConfig();
  const settings = useAdminSettings();
  const [showAnnouncements, setShowAnnouncements] = useState(false);

  const changelog =
    settings.disableChangelogPopup || config.branding?.hide_documentation_links ? undefined : releaseNotesUrl(version);
  const unseen = !!changelog && !!me && me.userSettings?.lastSeenChangelogVersion !== version.humanReadable;
  const links = linksIn(settings.customLinks, 'panel');
  if (!changelog && !settings.displayAPIDocs && !links.length && !settings.announcements) {
    return null;
  }

  return (
    <>
      <Menu>
        <MenuTrigger
          render={
            <Button
              id="km-navbar-help-menu"
              variant="ghost"
              size="icon"
              className="relative"
              aria-label={unseen ? 'Help and support, there is news' : 'Help and support'}
            />
          }
        >
          <CircleHelp />
          {unseen && <span className="absolute top-1 right-1 size-2 rounded-full bg-destructive-tone" />}
        </MenuTrigger>
        <MenuContent align="end">
          {changelog && (
            <MenuLinkItem
              href={changelog}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => unseen && patchSettings({lastSeenChangelogVersion: version.humanReadable})}
            >
              What&apos;s New
              <ExternalLink />
            </MenuLinkItem>
          )}
          {settings.displayAPIDocs && (
            <MenuItem id="km-navbar-api-docs-btn" onClick={() => navigate('/rest-api')}>
              API Documentation
            </MenuItem>
          )}
          <MenuItem onClick={() => setShowAnnouncements(true)}>Announcements</MenuItem>
          {links.map(link => (
            <MenuLinkItem key={`${link.label}${link.url}`} href={link.url} target="_blank" rel="noopener noreferrer">
              {link.label}
            </MenuLinkItem>
          ))}
        </MenuContent>
      </Menu>
      {showAnnouncements && <AnnouncementsDialog onClose={() => setShowAnnouncements(false)} />}
    </>
  );
}
