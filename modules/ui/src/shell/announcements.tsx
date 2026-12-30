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
  Alert,
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
  EmptyState,
} from '@kubermatic/ui-kit';
import {Check, Megaphone, X} from '@kubermatic/ui-kit/icons';
import {useState, type ReactNode} from 'react';
import {useLocation} from 'react-router';
import {RelativeTime} from '@/components/relative-time';
import {useAnnouncements, useMarkAsRead} from '@/data/announcements';
import {useMe} from '@/data/me';

const PAGES_WITHOUT_BANNER = ['settings', 'account', 'rest-api'];

/** Shows the newest announcement that the user has not read. */
export function AnnouncementBanner(): ReactNode {
  const {pathname} = useLocation();
  const me = useMe();
  const {markAsRead, isPending} = useMarkAsRead();
  const [showAll, setShowAll] = useState(false);
  const announcement = useAnnouncements().find(({read}) => !read);
  const visible = me && announcement && !PAGES_WITHOUT_BANNER.includes(pathname.split('/')[1] ?? '');

  return (
    <>
      {visible && (
        <Alert
          tone="info"
          icon={<Megaphone />}
          className="mb-4"
          action={
            <div className="flex items-center gap-1">
              <Button variant="outline" size="sm" onClick={() => setShowAll(true)}>
                See All
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Mark announcement as read"
                disabled={isPending}
                onClick={() => markAsRead(announcement.id)}
              >
                <X />
              </Button>
            </div>
          }
        >
          <span className="break-words whitespace-pre-line">{announcement.message}</span>
        </Alert>
      )}
      {showAll && <AnnouncementsDialog onClose={() => setShowAll(false)} />}
    </>
  );
}

export function AnnouncementsDialog({onClose}: {onClose: () => void}): ReactNode {
  const announcements = useAnnouncements();
  const {markAsRead, isPending} = useMarkAsRead();
  return (
    <Dialog open onOpenChange={open => !open && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Announcements</DialogTitle>
        </DialogHeader>
        <DialogBody>
          {announcements.length === 0 && <EmptyState title="No announcements available." />}
          <ul className="flex flex-col divide-y">
            {announcements.map(({id, message, createdAt, read}) => (
              <li key={id} className="flex items-start gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className={`text-sm break-words whitespace-pre-line ${read ? '' : 'font-semibold'}`}>{message}</p>
                  <p className="text-xs text-muted-foreground">
                    <RelativeTime value={createdAt} />
                  </p>
                </div>
                {!read && (
                  <Button variant="outline" size="sm" disabled={isPending} onClick={() => markAsRead(id)}>
                    <Check />
                    Mark as read
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
