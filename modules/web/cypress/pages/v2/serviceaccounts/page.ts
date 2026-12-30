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

import {Condition, Group, Page, PageOptions, ServiceAccountStrategy} from '@kmtypes';
import {Config} from '@utils/config';
import {ServiceAccountStrategyFactory} from './strategy/factory';

export class ServiceAccounts extends PageOptions implements Page {
  private readonly _strategy: ServiceAccountStrategy | undefined;

  readonly Buttons = new Buttons();
  readonly Elements = new Elements();

  constructor(isAPIMocked: boolean) {
    super();

    this._strategy = ServiceAccountStrategyFactory.new(isAPIMocked);
  }

  static getName(): string {
    return 'test-sa';
  }

  static getTokenName(): string {
    return 'test-token';
  }

  visit(): void {
    this.Buttons.nav.click();
  }

  create(name: string, group: Group): void {
    this.Buttons.openDialog.click();
    this.Elements.createDialogNameInput.type(name);
    this.Elements.createDialogGroupSelect(group).click();
    this.Buttons.createDialogConfirm.click().then(_ => this._strategy?.onCreate());
  }

  delete(name: string): void {
    this.Buttons.deleteDialog(name).click();
    this.Buttons.deleteDialogConfirm.click().then(_ => this._strategy?.onDelete());
  }

  openTokens(name: string): void {
    this.Buttons.serviceAccountNameColumn(name).parent().click();
    this.Buttons.tokenTable.should(Condition.BeVisible);
  }

  /** The new UI shows the tokens in a drawer, the classic one in a row of the table. */
  closeTokens(name: string): void {
    if (Config.isNewUI()) {
      cy.get('body').type('{esc}');
    } else {
      this.Buttons.serviceAccountNameColumn(name).parent().click();
    }
    this.expectTokensClosed();
  }

  expectTokensClosed(): void {
    this.Buttons.tokenTable.should(Config.isNewUI() ? Condition.NotExist : Condition.NotBeVisible);
  }

  addToken(name: string): void {
    this.Buttons.openTokenDialog.click({force: true});
    this.Elements.addTokenDialogNameInput.type(name);
    this.Buttons.addToken.click();
    this.Buttons.gotIt.click().then(_ => this._strategy?.onTokenCreate());
  }
}

class Elements extends PageOptions {
  get createDialogNameInput(): Cypress.Chainable {
    return this._get('#km-create-serviceaccount-dialog-name-input');
  }

  get addTokenDialogNameInput(): Cypress.Chainable {
    return this._get('#km-serviceaccount-token-dialog-name-input');
  }

  createDialogGroupSelect(group: Group): Cypress.Chainable {
    return this._get(this._byUI('mat-radio-button', '[role=dialog] label')).contains(this._byUI('div', '*'), group);
  }
}

class Buttons extends PageOptions {
  get nav(): Cypress.Chainable {
    return this._get('#km-nav-item-service-accounts');
  }

  get addToken(): Cypress.Chainable {
    return this._get('#km-serviceaccount-token-dialog-update-btn');
  }

  get gotIt(): Cypress.Chainable {
    return this._get('#km-serviceaccount-token-dialog-confirm-btn');
  }

  get openTokenDialog(): Cypress.Chainable {
    return this._get('#km-add-serviceaccount-token');
  }

  get createDialogConfirm(): Cypress.Chainable {
    return this._get('#km-create-serviceaccount-dialog-create-btn');
  }

  get deleteDialogConfirm(): Cypress.Chainable {
    return this._getDeleteConfirmation();
  }

  get openDialog(): Cypress.Chainable {
    return this._get('#km-create-serviceaccount-top-btn');
  }

  get table(): Cypress.Chainable {
    return this._get('tbody');
  }

  get tokenTable(): Cypress.Chainable {
    return this._get(this._byUI('km-serviceaccount-token', '[data-slot=drawer-content]'));
  }

  get noTokensAvailable(): Cypress.Chainable {
    return Config.isNewUI()
      ? this._contains('No tokens available')
      : this._get('#km-serviceaccount-tokens-not-available');
  }

  deleteDialog(name: string): Cypress.Chainable {
    return this._get(`#km-delete-serviceaccount-${CSS.escape(name)}`);
  }

  serviceAccountNameColumn(name: string): Cypress.Chainable {
    return this._get(this._byUI(`td#km-serviceaccount-name-${name}`, `td #km-serviceaccount-name-${name}`));
  }

  tokenName(name: string): Cypress.Chainable {
    return this._get(
      this._byUI(`td > div#km-serviceaccount-token-name-${name}`, `td #km-serviceaccount-token-name-${name}`)
    );
  }
}
