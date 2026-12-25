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

import {Injector, NO_ERRORS_SCHEMA} from '@angular/core';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {ReactiveFormsModule} from '@angular/forms';
import {MatDialog} from '@angular/material/dialog';
import {ClusterSpecService} from '@core/services/cluster-spec';
import {DatacenterService} from '@core/services/datacenter';
import {GlobalModule} from '@core/services/global/module';
import {NodeDataService} from '@core/services/node-data/service';
import {KubeVirtBootMode, KubeVirtNodeSpec} from '@shared/entity/node';
import {OperatingSystem} from '@shared/model/NodeProviderConstants';
import {NodeData} from '@shared/model/NodeSpecChange';
import {MatDialogMock} from '@test/services/mat-dialog-mock';
import _ from 'lodash';
import {EMPTY, of, ReplaySubject} from 'rxjs';
import {KubeVirtBasicNodeDataComponent} from './component';

// Merges node data as the real NodeDataService does.
class NodeDataServiceMock {
  private _nodeData = NodeData.NewEmptyNodeData();
  readonly nodeDataChanges = new ReplaySubject<NodeData>();
  readonly operatingSystemChanges = new ReplaySubject<OperatingSystem>();
  readonly kubeVirt = {
    osImageVersion: '',
    instanceTypes: () => EMPTY,
    preferences: () => EMPTY,
    storageClasses: () => EMPTY,
    osImages: () => EMPTY,
    subnets: () => EMPTY,
  };

  constructor(kubevirt?: Partial<KubeVirtNodeSpec>) {
    this._nodeData.spec.cloud.kubevirt = kubevirt as KubeVirtNodeSpec;
  }

  set nodeData(data: NodeData) {
    this._nodeData = _.merge(this._nodeData, data);
  }

  get nodeData(): NodeData {
    return this._nodeData;
  }

  isInWizardMode(): boolean {
    return false;
  }
}

describe('KubeVirtBasicNodeDataComponent', () => {
  let fixture: ComponentFixture<KubeVirtBasicNodeDataComponent>;
  let component: KubeVirtBasicNodeDataComponent;
  let nodeDataService: NodeDataServiceMock;

  const existingMachineDeployment = (bootMode?: KubeVirtBootMode): Partial<KubeVirtNodeSpec> => ({
    cpus: '2',
    memory: '4096M',
    primaryDiskOSImage: 'http://example.com/ubuntu.img',
    primaryDiskStorageClassName: 'standard',
    primaryDiskSize: '25',
    ...(bootMode ? {bootMode} : {}),
  });

  const setup = (kubevirt?: Partial<KubeVirtNodeSpec>): void => {
    nodeDataService = new NodeDataServiceMock(kubevirt);

    TestBed.configureTestingModule({
      imports: [ReactiveFormsModule],
      declarations: [KubeVirtBasicNodeDataComponent],
      providers: [
        {provide: NodeDataService, useValue: nodeDataService},
        {provide: ClusterSpecService, useValue: {datacenterChanges: EMPTY, datacenter: '', cluster: {}}},
        {provide: DatacenterService, useValue: {getDatacenter: () => of(undefined)}},
        {provide: MatDialog, useClass: MatDialogMock},
      ],
      schemas: [NO_ERRORS_SCHEMA],
    }).overrideComponent(KubeVirtBasicNodeDataComponent, {set: {template: '<div></div>'}});

    // the component reads the quota service from the global injector in the enterprise edition
    GlobalModule.injector = {get: () => ({refreshQuotaCalculations: () => {}})} as unknown as Injector;
    fixture = TestBed.createComponent(KubeVirtBasicNodeDataComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  };

  const setSecureBoot = (value: boolean): void => component.form.get(component.Controls.SecureBoot).setValue(value);
  const bootMode = (): string => nodeDataService.nodeData.spec.cloud.kubevirt.bootMode;

  it('should leave the boot mode unset for a new machine deployment', () => {
    setup();

    expect(component.form.get(component.Controls.SecureBoot).value).toBe(false);
    expect(bootMode()).toBe('');
  });

  it('should set and remove Secure Boot for a new machine deployment', () => {
    setup();

    setSecureBoot(true);
    expect(bootMode()).toBe(KubeVirtBootMode.UEFISecureBoot);

    setSecureBoot(false);
    expect(bootMode()).toBe('');
  });

  it('should leave the boot mode of an existing machine deployment unset', () => {
    setup(existingMachineDeployment());

    component.form.get(component.Controls.PrimaryDiskSize).setValue('50');
    expect(bootMode()).toBe('');
  });

  [KubeVirtBootMode.BIOS, KubeVirtBootMode.UEFI].forEach(initial => {
    it(`should keep ${initial} of an existing machine deployment while the checkbox is off`, () => {
      setup(existingMachineDeployment(initial));

      expect(component.form.get(component.Controls.SecureBoot).value).toBe(false);
      component.form.get(component.Controls.PrimaryDiskSize).setValue('50');
      expect(bootMode()).toBe(initial);

      setSecureBoot(true);
      expect(bootMode()).toBe(KubeVirtBootMode.UEFISecureBoot);

      setSecureBoot(false);
      expect(bootMode()).toBe(initial);
    });
  });

  it('should show and remove Secure Boot of an existing machine deployment', () => {
    setup(existingMachineDeployment(KubeVirtBootMode.UEFISecureBoot));

    expect(component.form.get(component.Controls.SecureBoot).value).toBe(true);
    component.form.get(component.Controls.PrimaryDiskSize).setValue('50');
    expect(bootMode()).toBe(KubeVirtBootMode.UEFISecureBoot);

    setSecureBoot(false);
    expect(bootMode()).toBe('');
  });

  it('should warn about Flatcar only while Secure Boot is on', () => {
    setup();

    nodeDataService.operatingSystemChanges.next(OperatingSystem.Flatcar);
    expect(component.isFlatcarSecureBootWarningVisible).toBe(false);

    setSecureBoot(true);
    expect(component.isFlatcarSecureBootWarningVisible).toBe(true);

    nodeDataService.operatingSystemChanges.next(OperatingSystem.Ubuntu);
    expect(component.isFlatcarSecureBootWarningVisible).toBe(false);
  });
});
