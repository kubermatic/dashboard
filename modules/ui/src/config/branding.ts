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

import {contrastRatio, type ThemeOverrides, type ThemeTokens} from '@kubermatic/ui-kit';
import type {CSSProperties} from 'react';
import type {BrandingConfig} from './config';

const DARK_TEXT = '#001128';
const LIGHT_TEXT = '#ffffff';
const STYLESHEET_TIMEOUT_MS = 3_000;

/** Picks the text colour that is easier to read on the given background. */
export function readableOn(background: string): string {
  try {
    const light = contrastRatio(LIGHT_TEXT, background) ?? 0;
    const dark = contrastRatio(DARK_TEXT, background) ?? 0;
    return dark > light ? DARK_TEXT : LIGHT_TEXT;
  } catch {
    // Not a colour the kit can measure, such as a CSS variable.
    return LIGHT_TEXT;
  }
}

export function brandTokens({colors = {}, tokens: custom}: BrandingConfig = {}): ThemeOverrides {
  const {primary, secondary} = colors;
  const tokens: ThemeTokens = {...custom};
  if (primary) {
    Object.assign(tokens, {
      primary,
      'primary-foreground': readableOn(primary),
      'primary-tone': primary,
      ring: primary,
    });
  }
  if (secondary) {
    Object.assign(tokens, {accent: secondary, 'accent-foreground': readableOn(secondary)});
  }
  return {light: tokens, dark: tokens};
}

/**
 * Translates the variables that custom stylesheets set for the classic UI. Text colours that a stylesheet does not
 * set are derived, because the ones of the kit may be unreadable on the new background.
 */
export function classicVariables(read: (name: string) => string): Pick<BrandingConfig, 'colors' | 'tokens'> {
  const color = (name: string): string | undefined => read(`--km-color-${name}`).trim() || undefined;
  const background = color('background');
  const text = color('text') ?? (background && readableOn(background));
  const status = (token: 'success' | 'warning' | 'destructive', value?: string): ThemeTokens =>
    value ? {[token]: value, [`${token}-foreground`]: readableOn(value)} : {};
  const red = color('indicator-red');

  const defined = <T extends object>(values: T): T =>
    Object.fromEntries(Object.entries(values).filter(([, value]) => value)) as T;
  return {
    colors: defined({
      primary: color('primary'),
      secondary: color('secondary'),
      header_bg: color('background-app-bar'),
      header_text: color('header-text'),
    }),
    tokens: defined({
      background,
      foreground: text,
      heading: text,
      'muted-foreground': color('text-secondary') ?? (background && text),
      border: color('divider'),
      input: color('divider'),
      'destructive-tone': red,
      ...status('success', color('indicator-green')),
      ...status('warning', color('indicator-orange')),
      ...status('destructive', red),
    }),
  };
}

/** The kit has no header colours, so its tokens are redefined for the header element only. */
export function headerStyle(branding: BrandingConfig = {}): CSSProperties {
  const {header_bg: background, header_text} = branding.colors ?? {};
  if (!background && !header_text) {
    return {};
  }
  const text = header_text ?? readableOn(background!);
  return {
    ...(background ? {'--background': background, backgroundColor: background} : {}),
    '--foreground': text,
    '--muted-foreground': text,
    color: text,
  } as CSSProperties;
}

/** Prepares the page. Returns the branding including the colours from the custom stylesheet. */
export async function applyBranding(branding: BrandingConfig = {}): Promise<BrandingConfig> {
  if (branding.product_name) {
    document.title = branding.product_name;
  }
  if (branding.favicon_url) {
    document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.setAttribute('href', branding.favicon_url);
  }
  if (branding.font_url) {
    void addStylesheet(branding.font_url);
  }
  if (branding.custom_css_url) {
    await addStylesheet(branding.custom_css_url);
  }
  const root = document.documentElement;
  const styles = getComputedStyle(root);
  const font = branding.font_family || styles.getPropertyValue('--km-font-primary').trim();
  if (font) {
    root.style.setProperty('--font-sans', font);
    root.style.setProperty('--font-display', font);
  }
  const {colors, tokens} = classicVariables(name => styles.getPropertyValue(name));
  return {...branding, colors: {...colors, ...branding.colors}, tokens};
}

/** Resolves when the styles are there. A stylesheet that does not load must not block the application. */
function addStylesheet(href: string): Promise<void> {
  return new Promise(resolve => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.onload = () => resolve();
    link.onerror = () => resolve();
    setTimeout(resolve, STYLESHEET_TIMEOUT_MS);
    document.head.append(link);
  });
}
