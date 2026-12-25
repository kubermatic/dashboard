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

import {EventEmitter, NO_ERRORS_SCHEMA} from '@angular/core';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {ReactiveFormsModule} from '@angular/forms';
import {ClusterSpecService} from '@core/services/cluster-spec';
import {DatacenterService} from '@core/services/datacenter';
import {PresetsService} from '@core/services/wizard/presets';
import {KubeVirtMachineDeploymentSecureBoot} from '@shared/entity/cluster';
import {KubeVirtSecureBootEnforcement} from '@shared/entity/datacenter';
import {NodeProvider} from '@shared/model/NodeProviderConstants';
import {EMPTY, of} from 'rxjs';
import {Controls, KubeVirtProviderBasicComponent} from './component';

describe('KubeVirtProviderBasicComponent', () => {
  let fixture: ComponentFixture<KubeVirtProviderBasicComponent>;
  let component: KubeVirtProviderBasicComponent;
  let clusterSpecService: any;
  let enforcement: KubeVirtSecureBootEnforcement;

  const setup = (existingSetting?: KubeVirtMachineDeploymentSecureBoot): void => {
    clusterSpecService = {
      provider: NodeProvider.KUBEVIRT,
      datacenter: 'dc',
      providerChanges: new EventEmitter<NodeProvider>(),
      datacenterChanges: new EventEmitter<string>(),
      clusterChanges: new EventEmitter<void>(),
      cluster: {spec: {cloud: {kubevirt: {machineDeploymentSecureBoot: existingSetting}}}},
    };

    TestBed.configureTestingModule({
      imports: [ReactiveFormsModule],
      declarations: [KubeVirtProviderBasicComponent],
      providers: [
        {provide: ClusterSpecService, useValue: clusterSpecService},
        {
          provide: DatacenterService,
          useValue: {getDatacenter: () => of({spec: {kubevirt: {secureBootEnforcement: enforcement}}})},
        },
        {provide: PresetsService, useValue: {presetChanges: EMPTY, enablePresets: () => {}}},
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).overrideComponent(KubeVirtProviderBasicComponent, {set: {template: '<div></div>'}});

    fixture = TestBed.createComponent(KubeVirtProviderBasicComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  const control = () => component.form.get(Controls.MachineDeploymentSecureBoot);
  const setting = () => clusterSpecService.cluster.spec.cloud.kubevirt.machineDeploymentSecureBoot;

  beforeEach(() => (enforcement = undefined));

  it('should leave the setting off by default', () => {
    setup();

    expect(control().value).toBe(false);
    expect(control().enabled).toBe(true);
    expect(setting()).toBeUndefined();
  });

  it('should set and remove the setting on the cluster', () => {
    enforcement = KubeVirtSecureBootEnforcement.Audit;
    setup();

    control().setValue(true);
    expect(setting()).toBe(KubeVirtMachineDeploymentSecureBoot.Enabled);

    control().setValue(false);
    expect('machineDeploymentSecureBoot' in clusterSpecService.cluster.spec.cloud.kubevirt).toBe(false);
  });

  it('should show the setting of a cluster template', () => {
    setup(KubeVirtMachineDeploymentSecureBoot.Enabled);

    expect(control().value).toBe(true);
    expect(setting()).toBe(KubeVirtMachineDeploymentSecureBoot.Enabled);
  });

  it('should turn the setting on and lock it under Enforce', () => {
    enforcement = KubeVirtSecureBootEnforcement.Enforce;
    setup();

    expect(control().value).toBe(true);
    expect(control().disabled).toBe(true);
    expect(component.isSecureBootEnforced).toBe(true);
    expect(setting()).toBe(KubeVirtMachineDeploymentSecureBoot.Enabled);
  });

  it('should follow a datacenter change', () => {
    enforcement = KubeVirtSecureBootEnforcement.Enforce;
    setup();

    enforcement = undefined;
    clusterSpecService.datacenterChanges.emit('other');
    expect(control().enabled).toBe(true);
    expect(control().value).toBe(false);
    expect(setting()).toBeUndefined();

    enforcement = KubeVirtSecureBootEnforcement.Enforce;
    clusterSpecService.datacenterChanges.emit('dc');
    expect(control().disabled).toBe(true);
    expect(setting()).toBe(KubeVirtMachineDeploymentSecureBoot.Enabled);
  });

  it('should not let the setting decide whether presets can be used', () => {
    setup();
    const enablePresets = jest.spyOn(TestBed.inject(PresetsService), 'enablePresets');

    control().setValue(true);
    expect(enablePresets).toHaveBeenLastCalledWith(true);
  });
});
