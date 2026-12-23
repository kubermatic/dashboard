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

import {Clipboard} from '@angular/cdk/clipboard';
import {
  Component,
  DoCheck,
  ElementRef,
  Input,
  OnDestroy,
  OnInit,
  ViewChild,
  ChangeDetectionStrategy,
} from '@angular/core';
import {FormControl, FormGroup} from '@angular/forms';
import {MatDialogRef} from '@angular/material/dialog';
import {GoogleAnalyticsService} from '@app/google-analytics.service';
import {ClusterService} from '@core/services/cluster';
import {NotificationService} from '@core/services/notification';
import {SettingsService} from '@core/services/settings';
import {Cluster, Finalizer} from '@shared/entity/cluster';
import {AdminSettings} from '@shared/entity/settings';
import {CLICK_TO_COPY_TOOLTIP} from '@app/shared/constants/common';
import {Observable, Subject} from 'rxjs';
import {take, takeUntil} from 'rxjs/operators';

@Component({
  selector: 'km-cluster-delete-confirmation',
  templateUrl: './template.html',
  styleUrls: ['style.scss'],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class ClusterDeleteConfirmationComponent implements OnInit, DoCheck, OnDestroy {
  readonly CLICK_TO_COPY_TOOLTIP = CLICK_TO_COPY_TOOLTIP;
  @Input() cluster: Cluster;
  @Input() projectID: string;
  @ViewChild('clusterNameInput', {static: true})
  clusterNameInputRef: ElementRef;
  deleteForm: FormGroup;
  inputName = '';
  settings: AdminSettings;
  private _unsubscribe = new Subject<void>();

  constructor(
    private readonly _clusterService: ClusterService,
    private readonly _settingsService: SettingsService,
    private readonly _dialogRef: MatDialogRef<ClusterDeleteConfirmationComponent>,
    private readonly _googleAnalyticsService: GoogleAnalyticsService,
    private readonly _clipboardService: Clipboard,
    private readonly _notificationService: NotificationService
  ) {}

  ngOnInit(): void {
    this.deleteForm = new FormGroup({
      clusterLBCleanupCheckbox: new FormControl(false),
      clusterVolumeCleanupCheckbox: new FormControl(false),
      clusterRetainedVolumeCleanupCheckbox: new FormControl({value: false, disabled: true}),
    });

    // Has to be subscribed before the admin settings, as those set the volume checkbox. The admin cleanup options are
    // not applied to the retained volume checkbox, because it deletes data that was explicitly meant to be kept.
    this.deleteForm.controls.clusterVolumeCleanupCheckbox.valueChanges
      .pipe(takeUntil(this._unsubscribe))
      .subscribe(cleanupVolumes => {
        const retainedVolumeControl = this.deleteForm.controls.clusterRetainedVolumeCleanupCheckbox;
        if (cleanupVolumes) {
          retainedVolumeControl.enable();
        } else {
          retainedVolumeControl.reset(false);
          retainedVolumeControl.disable();
        }
      });

    this._settingsService.adminSettings.pipe(takeUntil(this._unsubscribe)).subscribe(settings => {
      this.settings = settings;
      this.deleteForm.controls.clusterLBCleanupCheckbox.setValue(this.settings.cleanupOptions.enabled);
      this.deleteForm.controls.clusterVolumeCleanupCheckbox.setValue(this.settings.cleanupOptions.enabled);
      if (this.settings.cleanupOptions.enforced) {
        this.deleteForm.controls.clusterLBCleanupCheckbox.disable();
        this.deleteForm.controls.clusterVolumeCleanupCheckbox.disable();
      } else {
        this.deleteForm.controls.clusterLBCleanupCheckbox.enable();
        this.deleteForm.controls.clusterVolumeCleanupCheckbox.enable();
      }
      this.deleteForm.updateValueAndValidity();
    });

    this._googleAnalyticsService.emitEvent('clusterOverview', 'deleteClusterDialogOpened');
  }

  getCheckboxTooltip(): string {
    return this.settings && this.settings.cleanupOptions.enforced
      ? 'These settings are enforced by the admin and cannot be changed.'
      : '';
  }

  ngDoCheck(): void {
    this.clusterNameInputRef.nativeElement.focus();
  }

  ngOnDestroy(): void {
    this._unsubscribe.next();
    this._unsubscribe.complete();
  }

  getObservable(): Observable<void> {
    return this._clusterService
      .delete(this.projectID, this.cluster.id, {
        [Finalizer.DeleteLoadBalancers]: !!this.deleteForm.controls.clusterLBCleanupCheckbox.value,
        [Finalizer.DeleteVolumes]: !!this.deleteForm.controls.clusterVolumeCleanupCheckbox.value,
        [Finalizer.DeleteRetainedVolumes]: !!this.deleteForm.controls.clusterRetainedVolumeCleanupCheckbox.value,
      })
      .pipe(take(1));
  }

  onNext(): void {
    this._dialogRef.close(true);
    this._clusterService.refreshClusters();
    this._googleAnalyticsService.emitEvent('clusterOverview', 'clusterDeleted');
    this._notificationService.success(`Deleting the ${this.cluster.name} cluster`);
  }

  showWarning(): boolean {
    return (
      !this.settings?.cleanupOptions.enforced &&
      (!this.deleteForm.controls.clusterLBCleanupCheckbox.value ||
        !this.deleteForm.controls.clusterVolumeCleanupCheckbox.value)
    );
  }

  onChange(event: any): void {
    this.inputName = event.target.value;
  }

  copy(clipboard: string): void {
    this._clipboardService.copy(clipboard);
  }
}
