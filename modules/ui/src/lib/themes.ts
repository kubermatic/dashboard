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

import type {ThemeOverrides} from '@kubermatic/ui-kit';
import type {Config, ThemeConfig} from '@/config/config';

const BUILT_IN: ThemeConfig[] = [
  {name: 'light', displayName: 'Light', isDark: false},
  {name: 'dark', displayName: 'Dark', isDark: true},
];

/** The built-in themes and the ones of the installation. Themes cannot replace the built-in ones. */
export function availableThemes({themes = []}: Config): ThemeConfig[] {
  return [...BUILT_IN, ...themes.filter(({name}) => !BUILT_IN.some(theme => theme.name === name))];
}

/** The enforced theme wins over the user's choice, which wins over the operating system. */
export function selectTheme(config: Config, userChoice?: string): ThemeConfig | undefined {
  const name = config.enforced_theme || userChoice;
  return availableThemes(config).find(theme => theme.name === name);
}

export function withThemeColors(tokens: ThemeOverrides, theme?: ThemeConfig): ThemeOverrides {
  return {light: {...tokens.light, ...theme?.colors}, dark: {...tokens.dark, ...theme?.colors}};
}
