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

import {Field, ToggleGroup, ToggleGroupItem} from '@kubermatic/ui-kit';
import {useEffect, type ReactNode} from 'react';
import {useFormContext, useWatch} from 'react-hook-form';
import type {OpenstackCloudSpec} from '@/api/generated';
import {TextField} from '@/components/form-fields';
import {useAppConfig} from '@/config/config';
import {useMe} from '@/data/me';
import {sortBy, useCloud} from '../cloud';
import {SuggestField} from '../lookup-field';
import {clusterDefaults, type ClusterValues} from './cluster-values';
import {useTenants} from './lookups';

interface Form {
  cloud: ClusterValues;
}

const NO_LOOKUP = {isFetching: false, error: null, data: undefined};

/** The configuration can ask for the name of the KKP user as a start. */
function useDefaultUsername(type: ClusterValues['credentials'], isDisabled: boolean): void {
  const {getValues, setValue} = useFormContext<Form>();
  const isWanted = !!useAppConfig().config.openstack?.wizard_use_default_user;
  const name = useMe()?.name;
  useEffect(() => {
    if (isWanted && name && type === 'user' && !isDisabled && !getValues('cloud.username')) {
      setValue('cloud.username', name);
    }
  }, [isWanted, name, type, isDisabled, getValues, setValue]);
}

export function CredentialFields(): ReactNode {
  const {control, getValues, setValue} = useFormContext<Form>();
  const {preset, spec} = useCloud<OpenstackCloudSpec>();
  const [type, project, projectID] = useWatch({
    control,
    name: ['cloud.credentials', 'cloud.project', 'cloud.projectID'],
  });
  const tenants = useTenants();
  const isDisabled = !!preset;
  useDefaultUsername(type, isDisabled);

  // Networks and everything else belong to a project, so they start again as well.
  const changeType = (credentials: ClusterValues['credentials']): void => {
    const {floatingIPRequired, enableIngressHostname, ingressHostnameSuffix} = getValues('cloud');
    setValue('cloud', {
      ...clusterDefaults,
      credentials,
      floatingIPRequired,
      enableIngressHostname,
      ingressHostnameSuffix,
    });
  };
  return (
    <>
      <SuggestField
        control={control}
        name="cloud.domain"
        label="Domain"
        lookup={NO_LOOKUP}
        options={['Default']}
        required={!isDisabled && type === 'user'}
        disabled={isDisabled}
      />
      <Field label="Credentials">
        <ToggleGroup
          aria-label="Credentials"
          className="h-auto flex-wrap"
          disabled={isDisabled}
          value={[type]}
          onValueChange={([next]) => next && changeType(next as ClusterValues['credentials'])}
        >
          <ToggleGroupItem value="user">User Credentials</ToggleGroupItem>
          <ToggleGroupItem value="application">Application Credentials</ToggleGroupItem>
        </ToggleGroup>
      </Field>
      {type === 'user' ? (
        <>
          <TextField
            control={control}
            name="cloud.username"
            label="Username"
            required={!isDisabled}
            disabled={isDisabled}
          />
          <TextField
            control={control}
            name="cloud.password"
            label="Password"
            secret
            required={!isDisabled}
            disabled={isDisabled}
          />
          <SuggestField
            control={control}
            name="cloud.project"
            label="Project"
            description={
              isDisabled || (spec.username && spec.password) ? undefined : 'Please enter your credentials first.'
            }
            lookup={tenants}
            options={sortBy(tenants.data, ({name}) => name).map(({name = ''}) => name)}
            required={!isDisabled && !projectID}
            disabled={isDisabled || !!projectID}
          />
          <TextField
            control={control}
            name="cloud.projectID"
            label="Project ID"
            description="Enter either the project or its ID."
            required={!isDisabled && !project}
            disabled={isDisabled || !!project}
          />
        </>
      ) : (
        <>
          <TextField
            control={control}
            name="cloud.applicationCredentialID"
            label="Application Credential ID"
            required={!isDisabled}
            disabled={isDisabled}
          />
          <TextField
            control={control}
            name="cloud.applicationCredentialSecret"
            label="Application Credential Secret"
            secret
            required={!isDisabled}
            disabled={isDisabled}
          />
        </>
      )}
    </>
  );
}
