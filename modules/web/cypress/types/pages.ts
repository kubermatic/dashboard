// Copyright 2022 The Kubermatic Kubernetes Platform contributors.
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

import {Config} from '@utils/config';
import {AdminSettings as SettingsSpec} from '../../src/app/shared/entity/settings';
import {Provider} from './provider';

export interface Page {
  visit(...params: string[]): void;
}

export abstract class PageOptions {
  protected _get(selector: string, timeout = this._elementLoadTimeout): Cypress.Chainable {
    return cy.get(selector, {timeout});
  }

  /** Picks the selector for the UI under test. Needed only where the new UI has no element with the same ID. */
  protected _byUI(classic: string, newUI: string): string {
    return Config.isNewUI() ? newUI : classic;
  }

  /** The button that confirms a deletion. */
  protected _getDeleteConfirmation(classic = '#km-confirmation-dialog-confirm-btn'): Cypress.Chainable {
    return Config.isNewUI()
      ? cy.contains('[role=dialog] button, [role=alertdialog] button', /^(Delete|Remove)/, {
          timeout: this._elementLoadTimeout,
        })
      : this._get(classic);
  }

  /** Opens a group of the menu. In the new UI a group stays open, so another click would close it. */
  openNavGroup(group: string, item: string): void {
    this._get(group).then($group => {
      if (!Config.isNewUI() || !Cypress.$(item).is(':visible')) {
        cy.wrap($group).click();
      }
    });
  }

  protected _contains(match: string): Cypress.Chainable {
    return cy.contains(match, {timeout: this._elementLoadTimeout});
  }

  protected _getContains(selector: string, match: string, timeout = this._elementLoadTimeout): Cypress.Chainable {
    return cy.get(selector, {timeout}).contains(match, {timeout: this._elementLoadTimeout});
  }

  constructor(
    protected readonly _elementLoadTimeout = Config.defaultElementLoadTimeout,
    protected readonly _pageLoadTimeout = Config.defaultPageLoadTimeout
  ) {}
}

export interface ClusterListStrategy {
  onCreate(): void;
  onDelete(): void;
}

export interface ClusterDetailStrategy {
  onSSHKeyDelete(provider: Provider): void;
  onCreate(provider: Provider): void;
  onDelete(provider: Provider): void;
}

export interface MembersStrategy {
  onCreate(): void;
  onDelete(): void;
}

export interface ProjectStrategy {
  onCreate(): void;
  onDelete(): void;
}

export interface LoginStrategy {
  login(email: string, password: string, isAdmin: boolean): void;
  logout(): void;
}

export interface ServiceAccountStrategy {
  onCreate(): void;
  onDelete(): void;
  onTokenCreate(): void;
  onTokenDelete(): void;
}

export interface SSHKeyStrategy {
  onCreate(): void;
  onDelete(): void;
}

export interface WizardStrategy {
  onCreate(provider: Provider): void;
  onSSHKeyAdd(provider: Provider): void;
}

export interface AdminSettingsDefaultsStrategy {
  onSettingsChange(settings: Partial<SettingsSpec>): void;
}

export interface AdminSettingsInterfaceStrategy {
  onSettingsChange(settings: Partial<SettingsSpec>): void;
}

export interface AdminSettingsDatacentersStrategy {
  onDatacenterDelete(): void;
}
