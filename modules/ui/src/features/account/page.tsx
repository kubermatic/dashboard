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
  Badge,
  Button,
  DescriptionItem,
  DescriptionList,
  Field,
  Page,
  PageContent,
  PageHeader,
  Section,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  ToggleGroup,
  ToggleGroupItem,
} from '@kubermatic/ui-kit';
import {edition} from '@edition';
import type {ReactNode} from 'react';
import {useNavigate} from 'react-router';
import {useAppConfig} from '@/config/config';
import {useMe, usePatchUserSettings, useUserSettings} from '@/data/me';
import {useProjects} from '@/data/projects';
import {docsUrl} from '@/lib/docs';

const PAGE_SIZES = [5, 10, 15, 20, 25];
const NO_PROJECT = {value: '', label: 'None'};

export function AccountPage(): ReactNode {
  const navigate = useNavigate();
  const me = useMe();
  return (
    <Page>
      <PageHeader
        title="User Settings"
        actions={
          <Button
            variant="outline"
            onClick={() => void (window.history.length > 1 ? navigate(-1) : navigate('/projects'))}
          >
            Go Back
          </Button>
        }
      />
      <PageContent className="grid items-start gap-6 lg:grid-cols-2">
        <Section title="Account">
          <DescriptionList>
            <DescriptionItem term="Name">{me?.name}</DescriptionItem>
            <DescriptionItem term="Email">{me?.email}</DescriptionItem>
            <DescriptionItem term="OIDC Groups">
              <Groups groups={me?.groups} />
            </DescriptionItem>
          </DescriptionList>
        </Section>
        <Section title="Preferences" description="Changes are saved at once.">
          {me && <Preferences />}
        </Section>
      </PageContent>
    </Page>
  );
}

function Groups({groups = []}: {groups?: string[]}): ReactNode {
  const {config, version} = useAppConfig();
  if (groups.length > 0) {
    return (
      <ul className="flex flex-wrap gap-2">
        {groups.map(group => (
          <li key={group}>
            <Badge variant="secondary">{group}</Badge>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <>
      No OIDC groups assigned.{' '}
      {!config.branding?.hide_documentation_links && (
        <a
          className="text-primary-tone underline"
          href={docsUrl('architecture/iam-role-based-access-control/groups-support/', version)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Learn more
        </a>
      )}
    </>
  );
}

function Preferences(): ReactNode {
  const settings = useUserSettings();
  const patch = usePatchUserSettings();
  const {data: projects = []} = useProjects(settings.displayAllProjectsForAdmin);
  const sizes = PAGE_SIZES.map(size => ({value: size, label: String(size)}));
  const projectOptions = [NO_PROJECT, ...projects.map(({id = '', name = ''}) => ({value: id, label: name}))];
  // A project that was deleted, or that the user has left, counts as none.
  const known = projectOptions.some(({value}) => value === settings.selectedProjectID);

  return (
    <div className="flex flex-col gap-5">
      <Field label="Items per page">
        <Select items={sizes} value={settings.itemsPerPage} onValueChange={size => size && patch({itemsPerPage: size})}>
          <SelectTrigger id="km-items-per-page-select" className="w-24">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {sizes.map(({value, label}) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      {edition.ThemeField && <edition.ThemeField />}
      <Field label="Default Project" description="This project opens after the login.">
        <Select
          items={projectOptions}
          value={known ? settings.selectedProjectID : ''}
          onValueChange={id => patch({selectedProjectID: id ?? ''})}
        >
          <SelectTrigger id="km-default-project-select" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {projectOptions.map(({value, label}) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field label="Project Landing Page">
        <ToggleGroup
          aria-label="Project Landing Page"
          value={[settings.useClustersView ? 'clusters' : 'overview']}
          onValueChange={([view]) => view && patch({useClustersView: view === 'clusters'})}
        >
          <ToggleGroupItem value="overview">Project Overview</ToggleGroupItem>
          <ToggleGroupItem value="clusters">Clusters</ToggleGroupItem>
        </ToggleGroup>
      </Field>
    </div>
  );
}
