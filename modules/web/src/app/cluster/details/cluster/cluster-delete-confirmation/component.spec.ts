// Copyright 2020 The Kubermatic Kubernetes Platform contributors.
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

import {HttpClientModule} from '@angular/common/http';
import {ComponentFixture, fakeAsync, flush, TestBed, tick, waitForAsync} from '@angular/core/testing';
import {MatDialogRef} from '@angular/material/dialog';
import {BrowserModule, By} from '@angular/platform-browser';
import {NoopAnimationsModule} from '@angular/platform-browser/animations';
import {Router} from '@angular/router';
import {AppConfigService} from '@app/config.service';
import {GoogleAnalyticsService} from '@app/google-analytics.service';
import {ClusterService} from '@core/services/cluster';
import {DatacenterService} from '@core/services/datacenter';
import {NotificationService} from '@core/services/notification';
import {SettingsService} from '@core/services/settings';
import {SharedModule} from '@shared/module';
import {fakeDigitaloceanCluster} from '@test/data/cluster';
import {fakeProject} from '@test/data/project';
import {AppConfigMockService} from '@test/services/app-config-mock';
import {ClusterMockService} from '@test/services/cluster-mock';
import {DatacenterMockService} from '@test/services/datacenter-mock';
import {MatDialogRefMock} from '@test/services/mat-dialog-ref-mock';
import {RouterStub} from '@test/services/router-stubs';
import {DEFAULT_ADMIN_SETTINGS_MOCK, SettingsMockService} from '@test/services/settings-mock';
import {of} from 'rxjs';
import {ClusterDeleteConfirmationComponent} from './component';

describe('ClusterDeleteConfirmationComponent', () => {
  let fixture: ComponentFixture<ClusterDeleteConfirmationComponent>;
  let component: ClusterDeleteConfirmationComponent;
  let clusterService: ClusterService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [BrowserModule, HttpClientModule, NoopAnimationsModule, SharedModule],
      declarations: [ClusterDeleteConfirmationComponent],
      providers: [
        {provide: MatDialogRef, useClass: MatDialogRefMock},
        {provide: ClusterService, useClass: ClusterMockService},
        {provide: DatacenterService, useClass: DatacenterMockService},
        {provide: Router, useClass: RouterStub},
        GoogleAnalyticsService,
        {provide: AppConfigService, useClass: AppConfigMockService},
        {provide: SettingsService, useClass: SettingsMockService},
        NotificationService,
      ],
      teardown: {destroyAfterEach: false},
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(ClusterDeleteConfirmationComponent);
    component = fixture.componentInstance;

    clusterService = fixture.debugElement.injector.get(ClusterService);
    fixture.debugElement.injector.get(Router);
  });

  it('should initialize', waitForAsync(() => {
    expect(component).toBeTruthy();
  }));

  it('should able add button', () => {
    component.projectID = fakeProject().id;
    component.cluster = fakeDigitaloceanCluster();

    fixture.detectChanges();

    const input = fixture.debugElement.query(By.css('#km-delete-cluster-dialog-input'));
    const inputElement = input.nativeElement;
    inputElement.value = fakeDigitaloceanCluster().name;

    inputElement.dispatchEvent(new Event('blur'));

    expect(component.inputName === component.cluster.name).toBeTruthy();
  });

  describe('retained volume checkbox', () => {
    const initWithCleanupOptions = (enabled: boolean, enforced: boolean): void => {
      const settingsService = fixture.debugElement.injector.get(SettingsService);
      jest
        .spyOn(settingsService, 'adminSettings', 'get')
        .mockReturnValue(of({...DEFAULT_ADMIN_SETTINGS_MOCK, cleanupOptions: {enabled, enforced}}));
      component.cluster = fakeDigitaloceanCluster();
      component.projectID = fakeProject().id;
      fixture.detectChanges();
    };

    const getWarning = () => fixture.debugElement.query(By.css('#km-delete-cluster-retained-volume-warning'));

    it('should be unticked and disabled while volumes are not cleaned up', () => {
      initWithCleanupOptions(false, false);

      const retained = component.deleteForm.controls.clusterRetainedVolumeCleanupCheckbox;
      expect(retained.value).toBe(false);
      expect(retained.disabled).toBe(true);
    });

    it.each([false, true])('should be available but unticked if cleanup is enabled (enforced: %s)', enforced => {
      initWithCleanupOptions(true, enforced);

      const retained = component.deleteForm.controls.clusterRetainedVolumeCleanupCheckbox;
      expect(retained.value).toBe(false);
      expect(retained.enabled).toBe(true);
    });

    it('should be reset when the volume checkbox is unticked', () => {
      initWithCleanupOptions(false, false);
      const {clusterVolumeCleanupCheckbox: volume, clusterRetainedVolumeCleanupCheckbox: retained} =
        component.deleteForm.controls;

      volume.setValue(true);
      expect(retained.enabled).toBe(true);
      retained.setValue(true);

      volume.setValue(false);
      expect(retained.value).toBe(false);
      expect(retained.disabled).toBe(true);
    });

    it('should show the data loss warning only while ticked', () => {
      initWithCleanupOptions(true, false);
      expect(getWarning()).toBeNull();

      component.deleteForm.controls.clusterRetainedVolumeCleanupCheckbox.setValue(true);
      fixture.detectChanges();
      expect(getWarning()).not.toBeNull();
    });

    it.each([false, true])('should pass its value to the delete call (ticked: %s)', ticked => {
      initWithCleanupOptions(true, false);
      const spyDeleteCluster = jest.spyOn(clusterService, 'delete').mockReturnValue(of(null));

      component.deleteForm.controls.clusterRetainedVolumeCleanupCheckbox.setValue(ticked);
      component.getObservable().subscribe();

      expect(spyDeleteCluster).toHaveBeenCalledWith(component.projectID, component.cluster.id, {
        DeleteLoadBalancers: true,
        DeleteVolumes: true,
        DeleteRetainedVolumes: ticked,
      });
    });
  });

  it('should call deleteCluster method', fakeAsync(() => {
    component.cluster = fakeDigitaloceanCluster();
    component.inputName = fakeDigitaloceanCluster().name;
    component.projectID = fakeProject().id;

    fixture.detectChanges();
    const spyDeleteCluster = jest.spyOn(clusterService, 'delete').mockReturnValue(of(null));

    component.getObservable().subscribe();
    tick();
    flush();

    expect(spyDeleteCluster).toHaveBeenCalled();
  }));
});
