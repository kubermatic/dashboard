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

import {screen, waitFor} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {expect, it} from 'vitest';
import {openAdminPage, recordSettings} from '../test-helpers';

const wiki = {label: 'Wiki', url: 'https://wiki.example.com', icon: '', location: 'footer'};
const chat = {label: 'Chat', url: 'https://chat.example.com', icon: '/chat.svg', location: 'panel'};

it('saves the built-in links', async () => {
  const settings = {displayAPIDocs: true, displayTermsOfService: false, displayDemoInfo: false};
  const patches = recordSettings(settings);
  openAdminPage('/settings/customization', settings);
  const news = await screen.findByRole('switch', {name: "Display What's New"});
  expect(news).toBeChecked();
  await userEvent.click(news);
  await userEvent.click(screen.getByRole('switch', {name: 'Display API Docs'}));
  await userEvent.click(screen.getByRole('switch', {name: 'Display Terms of Service'}));
  await userEvent.click(screen.getByRole('switch', {name: 'Display Demo Information'}));
  await waitFor(() =>
    expect(patches).toEqual([
      {disableChangelogPopup: true},
      {displayAPIDocs: false},
      {displayTermsOfService: true},
      {displayDemoInfo: true},
    ]),
  );
});

it('sends all custom links when one is added, changed or deleted', async () => {
  const patches = recordSettings({customLinks: [wiki, chat]});
  openAdminPage('/settings/customization', {customLinks: [wiki, chat]});
  await userEvent.click(await screen.findByRole('button', {name: 'Add Link'}));
  await userEvent.type(screen.getAllByRole('textbox', {name: 'Label'})[2]!, 'Docs');
  await userEvent.tab();
  expect(screen.getByText('URL is required.')).toBeInTheDocument();
  expect(patches).toEqual([]);
  await userEvent.type(screen.getAllByRole('textbox', {name: 'URL'})[2]!, 'https://docs.example.com');
  await userEvent.tab();
  const docs = {label: 'Docs', url: 'https://docs.example.com', icon: '', location: 'default'};
  await userEvent.click(screen.getAllByRole('combobox', {name: 'Location'})[2]!);
  await userEvent.click(await screen.findByRole('option', {name: 'Help & Support'}));
  await userEvent.click(screen.getByRole('button', {name: 'Delete link Wiki'}));
  await waitFor(() =>
    expect(patches).toEqual([
      {customLinks: [wiki, chat, docs]},
      {customLinks: [wiki, chat, {...docs, location: 'panel'}]},
      {customLinks: [chat, {...docs, location: 'panel'}]},
    ]),
  );
});

it('does not remove a link while its label is empty', async () => {
  const patches = recordSettings({customLinks: [wiki]});
  openAdminPage('/settings/customization', {customLinks: [wiki]});
  await userEvent.clear(await screen.findByRole('textbox', {name: 'Label'}));
  await userEvent.tab();
  expect(screen.getByText('Label is required.')).toBeInTheDocument();
  expect(patches).toEqual([]);
});
