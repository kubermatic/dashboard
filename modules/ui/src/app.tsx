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
  ThemeProvider,
  ToastProvider,
  Toaster,
  TooltipProvider,
  useTheme,
  useToast,
  type Theme,
} from '@kubermatic/ui-kit';
import {QueryClientProvider, skipToken, useQuery, type QueryClient} from '@tanstack/react-query';
import {useEffect, useRef, type ReactNode} from 'react';
import type {User} from '@/api/generated';
import {brandTokens} from '@/config/branding';
import {ConfigContext, type AppConfig, type Config} from '@/config/config';
import {ME} from '@/data/me';
import {onNotification} from '@/lib/notify';
import {selectTheme, withThemeColors} from '@/lib/themes';

interface AppProps {
  config: AppConfig;
  queryClient: QueryClient;
  children: ReactNode;
}

export function AppProviders({config, queryClient, children}: AppProps): ReactNode {
  return (
    <ConfigContext value={config}>
      <QueryClientProvider client={queryClient}>
        <SelectedThemeProvider config={config.config}>
          <TooltipProvider>
            <ToastProvider>
              {children}
              <NotificationToasts />
              <Toaster />
            </ToastProvider>
          </TooltipProvider>
        </SelectedThemeProvider>
      </QueryClientProvider>
    </ConfigContext>
  );
}

function SelectedThemeProvider({config, children}: {config: Config; children: ReactNode}): ReactNode {
  // Only reads the user. The pages behind the login load it.
  const {data: me} = useQuery<User>({queryKey: ME, queryFn: skipToken});
  const theme = selectTheme(config, me?.userSettings?.selectedTheme);
  return (
    // The user's settings store the theme, not the browser.
    <ThemeProvider storageKey={null} tokens={withThemeColors(brandTokens(config.branding), theme)}>
      <ApplyTheme theme={theme ? (theme.isDark ? 'dark' : 'light') : 'system'} />
      {children}
    </ThemeProvider>
  );
}

function ApplyTheme({theme}: {theme: Theme}): ReactNode {
  const {setTheme} = useTheme();
  useEffect(() => setTheme(theme), [theme, setTheme]);
  return null;
}

function NotificationToasts(): ReactNode {
  const toast = useToast();
  const latest = useRef(toast);
  useEffect(() => {
    latest.current = toast;
  });
  useEffect(() => onNotification((tone, message) => latest.current[tone](message)), []);
  return null;
}
