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

import {useMutation, useQueryClient} from '@tanstack/react-query';
import {patchCurrentUserReadAnnouncements, type Announcement, type User} from '@/api/generated';
import {ME, useMe} from './me';
import {useAdminSettings} from './settings';

export interface ActiveAnnouncement extends Announcement {
  id: string;
  read: boolean;
}

const time = (value?: string): number => (value ? new Date(value).getTime() : 0);

export function activeAnnouncements(
  announcements: Record<string, Announcement> | undefined,
  readIds: readonly string[] = [],
  now = Date.now(),
): ActiveAnnouncement[] {
  return Object.entries(announcements ?? {})
    .filter(([, {isActive, expires}]) => isActive && (!expires || time(expires) > now))
    .sort(([, a], [, b]) => time(b.createdAt) - time(a.createdAt))
    .map(([id, announcement]) => ({...announcement, id, read: readIds.includes(id)}));
}

/** What the administrators announce to all users, newest first. */
export function useAnnouncements(): ActiveAnnouncement[] {
  return activeAnnouncements(useAdminSettings().announcements, useMe()?.readAnnouncements);
}

export function useMarkAsRead(): {markAsRead: (id: string) => void; isPending: boolean} {
  const queryClient = useQueryClient();
  const {mutate, isPending} = useMutation({
    mutationFn: async (id: string) => {
      const known = queryClient.getQueryData<User>(ME)?.readAnnouncements ?? [];
      const body = [...new Set([...known, id])];
      // The API description does not mention the body.
      const request = {body: body as unknown as undefined, throwOnError: true as const};
      return (await patchCurrentUserReadAnnouncements(request)).data as string[];
    },
    onSuccess: readAnnouncements =>
      queryClient.setQueryData<User>(ME, me => me && {...me, readAnnouncements: readAnnouncements ?? []}),
  });
  return {markAsRead: mutate, isPending};
}
