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
  Button,
  CopyButton,
  FilterSelect,
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
  StatusDot,
} from '@kubermatic/ui-kit';
import {Bell} from '@kubermatic/ui-kit/icons';
import {useState, useSyncExternalStore, type ReactNode} from 'react';
import {RelativeTime} from '@/components/relative-time';
import {notificationHistory, type Tone} from '@/lib/notify';

const FILTERS = [
  {value: 'all', label: 'All'},
  {value: 'error', label: 'Errors'},
  {value: 'success', label: 'Successes'},
];
const TONE_NAMES: Record<Tone, string> = {error: 'Error', success: 'Success'};

export function Notifications(): ReactNode {
  const history = useSyncExternalStore(notificationHistory.subscribe, notificationHistory.get);
  const [open, setOpen] = useState(false);
  const [lastSeen, setLastSeen] = useState(0);
  const [filter, setFilter] = useState('all');
  const unseen = open ? 0 : history.filter(({id}) => id > lastSeen).length;
  const shown = history.filter(({tone}) => filter === 'all' || tone === filter);

  return (
    <Popover
      open={open}
      onOpenChange={next => {
        setOpen(next);
        setLastSeen(history[0]?.id ?? lastSeen);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="relative"
            aria-label={unseen ? `Notifications, ${unseen} new` : 'Notifications'}
          />
        }
      >
        <Bell />
        {unseen > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-4 rounded-full bg-primary px-1 text-[0.625rem] leading-4 text-primary-foreground">
            {unseen > 99 ? '99+' : unseen}
          </span>
        )}
      </PopoverTrigger>
      <PopoverContent align="end" className="flex max-h-[70vh] w-96 max-w-[calc(100vw-2rem)] flex-col gap-3">
        <PopoverTitle>
          {shown.length} {shown.length === 1 ? 'Notification' : 'Notifications'}
        </PopoverTitle>
        <div className="flex items-center justify-between gap-2">
          <FilterSelect label="Show" size="sm" value={filter} onValueChange={setFilter} options={FILTERS} />
          <Button variant="outline" size="sm" disabled={!history.length} onClick={notificationHistory.clear}>
            Clear
          </Button>
        </div>
        {shown.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">There are no notifications</p>
        ) : (
          <ul className="flex flex-col divide-y overflow-y-auto">
            {shown.map(({id, tone, message, at}) => (
              <li key={id} className="flex items-start gap-2 py-2">
                <StatusDot tone={tone} label={TONE_NAMES[tone]} className="mt-1.5 shrink-0" />
                <div className="min-w-0 flex-1 text-sm">
                  <span className="break-words">{message}</span>
                  <div className="text-xs text-muted-foreground">
                    <RelativeTime value={at.toISOString()} />
                  </div>
                </div>
                <CopyButton value={message} />
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
