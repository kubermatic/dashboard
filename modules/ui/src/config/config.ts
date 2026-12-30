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

import type {ThemeTokens} from '@kubermatic/ui-kit';
import {createContext, useContext} from 'react';

export interface BrandingConfig {
  product_name?: string;
  tagline?: string;
  postfix_page_title?: string;
  logo_url?: string;
  logo_dark_url?: string;
  favicon_url?: string;
  background_url?: string;
  product_url?: string;
  custom_css_url?: string;
  font_url?: string;
  font_family?: string;
  colors?: {primary?: string; secondary?: string; header_bg?: string; header_text?: string};
  /** Set from the custom stylesheet, not by the configuration file. */
  tokens?: ThemeTokens;
  hide_version?: boolean;
  hide_documentation_links?: boolean;
}

export interface ThemeConfig {
  name: string;
  displayName?: string;
  isDark?: boolean;
  /** Colours of the UI kit by token name, for example `primary`. The rest comes from the light or dark theme. */
  colors?: ThemeTokens;
}

export interface Config {
  branding?: BrandingConfig;
  enforced_theme?: string;
  /** Themes that users can choose in addition to light and dark. */
  themes?: ThemeConfig[];
  new_ui?: 'off' | 'optional' | 'default';
  postfix_page_title?: string;
  /** When support for a Kubernetes version ends, for example `{"1.31.0": "2025-10-28"}`. */
  end_of_life?: Record<string, string>;
  /** Fills in the name of the KKP user for new clusters. */
  openstack?: {wizard_use_default_user?: boolean};
  /** Domain of Grafana and Alertmanager, if it is not the one of the dashboard. */
  mla_links_domain?: string;
}

export type Permission = 'view' | 'create' | 'edit' | 'delete';
export type GroupConfig = Record<string, Partial<Record<Permission, boolean>> | undefined>;
export type UserGroupConfig = Record<string, GroupConfig | undefined>;

export interface VersionInfo {
  edition?: string;
  hash?: string;
  humanReadable?: string;
  distance?: number;
  tag?: string;
  semver?: {major?: number; minor?: number; raw?: string};
}

export interface AppConfig {
  config: Config;
  groups: UserGroupConfig;
  version: VersionInfo;
}

export const ConfigContext = createContext<AppConfig>({config: {}, groups: {}, version: {}});
export const useAppConfig = (): AppConfig => useContext(ConfigContext);

export async function loadAppConfig(): Promise<AppConfig> {
  const [config, groups, version] = await Promise.all([
    load<Config>('/config/config.json'),
    load<UserGroupConfig>('/assets/config/userGroupConfig.json'),
    load<VersionInfo>('/assets/config/version.json'),
  ]);
  return {config, groups, version};
}

// The server answers unknown paths with the entry page, so a missing file shows up as invalid JSON.
async function load<T extends object>(url: string): Promise<T> {
  try {
    const response = await fetch(url);
    return response.ok ? (((await response.json()) as T | null) ?? ({} as T)) : ({} as T);
  } catch {
    console.error(`Could not read ${url}`);
    return {} as T;
  }
}
