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

import {CUSTOM_ELEMENTS_SCHEMA} from '@angular/core';
import {TestBed} from '@angular/core/testing';
import {ReactiveFormsModule} from '@angular/forms';
import {MAT_DIALOG_DATA, MatDialogRef} from '@angular/material/dialog';
import {MatStepperModule} from '@angular/material/stepper';
import {NoopAnimationsModule} from '@angular/platform-browser/animations';
import {PresetDialogService} from '@app/settings/admin/presets/dialog/steps/service';
import {NotificationService} from '@core/services/notification';
import {PresetsService} from '@core/services/wizard/presets';
import {NodeProvider} from '@shared/model/NodeProviderConstants';
import {MatDialogRefMock} from '@test/services/mat-dialog-ref-mock';
import {of} from 'rxjs';
import {Mode, PresetDialogComponent} from './component';

describe('PresetDialogComponent', () => {
  const update = jest.fn();

  beforeEach(() => {
    update.mockReset().mockReturnValue(of({}));

    TestBed.configureTestingModule({
      imports: [NoopAnimationsModule, ReactiveFormsModule, MatStepperModule],
      declarations: [PresetDialogComponent],
      providers: [
        PresetDialogService,
        {provide: MatDialogRef, useClass: MatDialogRefMock},
        {provide: MAT_DIALOG_DATA, useValue: {mode: Mode.Edit, steps: [], preset: {name: 'edited', providers: []}}},
        {provide: PresetsService, useValue: {update}},
        {provide: NotificationService, useValue: {success: jest.fn()}},
      ],
      schemas: [CUSTOM_ELEMENTS_SCHEMA],
    }).overrideTemplate(PresetDialogComponent, '<mat-horizontal-stepper #stepper></mat-horizontal-stepper>');
  });

  it.each([[['other.com']], [[]]])('should start with a new model: %j', requiredEmails => {
    const service = TestBed.inject(PresetDialogService);
    service.preset.metadata.name = 'created';
    service.preset.spec.requiredEmails = requiredEmails;
    service.preset.spec.projects = ['other-project'];
    service.preset.spec.enabled = true;

    const fixture = TestBed.createComponent(PresetDialogComponent);
    fixture.detectChanges();
    service.provider = NodeProvider.DIGITALOCEAN;
    service.preset.spec.digitalocean.token = 'updated';
    fixture.componentInstance.getObservable().subscribe();

    expect(update).toHaveBeenCalledTimes(1);
    expect(JSON.parse(JSON.stringify(update.mock.calls[0][0]))).toEqual({
      metadata: {name: 'edited'},
      spec: {digitalocean: {token: 'updated'}},
    });
  });
});
