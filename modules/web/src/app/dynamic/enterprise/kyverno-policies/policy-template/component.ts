//                Kubermatic Enterprise Read-Only License
//                       Version 1.0 ("KERO-1.0”)
//                   Copyright © 2025 Kubermatic GmbH
//
// 1. You may only view, read and display for studying purposes the source
//    code of the software licensed under this license, and, to the extent
//    explicitly provided under this license, the binary code.
// 2. Any use of the software which exceeds the foregoing right, including,
//    without limitation, its execution, compilation, copying, modification
//    and distribution, is expressly prohibited.
// 3. THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND,
//    EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
//    MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
//    IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
//    CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
//    TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
//    SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
//
// END OF TERMS AND CONDITIONS

import {Component, OnDestroy, OnInit, ViewChild, ChangeDetectionStrategy} from '@angular/core';
import {MatDialog, MatDialogConfig} from '@angular/material/dialog';
import {MatTableDataSource} from '@angular/material/table';
import {KyvernoService} from '@app/core/services/kyverno';
import {PolicyTemplate, Scopes} from '@app/shared/entity/kyverno';
import {filter, Subject, switchMap, take, takeUntil} from 'rxjs';
import {
  AddPolicyTemplateDialogComponent,
  AddPolicyTemplateDialogConfig,
  PolicyTemplateDialogMode,
} from './add-template/component';
import {UserService} from '@app/core/services/user';
import {MemberUtils, Permission} from '@app/shared/utils/member';
import {View} from '@app/shared/entity/common';
import {MatSort} from '@angular/material/sort';
import {MatPaginator} from '@angular/material/paginator';
import _ from 'lodash';
import {
  ConfirmationDialogComponent,
  ConfirmationDialogConfig,
} from '@app/shared/components/confirmation-dialog/component';
import {NotificationService} from '@app/core/services/notification';
import {MatSlideToggleChange} from '@angular/material/slide-toggle';
import {ParamsService} from '@app/core/services/params';
import {HealthStatus, StatusIcon} from '@app/shared/utils/health-status';
import {DEFAULT_POLICY_TOOLTIP, DISABLED_TOOLTIP_MESSAGE, ENFORCED_POLICY_TOOLTIP} from '@app/shared/constants/common';

enum PolicyTemplateStatus {
  Active = 'Active',
  Inactive = 'Inactive',
}
@Component({
  selector: 'km-kyverno-policiy-template-list',
  templateUrl: './template.html',
  styleUrl: './style.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class KyvernoPoliciyTemplateListComponent implements OnInit, OnDestroy {
  readonly DEFAULT_POLICY_TOOLTIP = DEFAULT_POLICY_TOOLTIP;
  readonly ENFORCED_POLICY_TOOLTIP = ENFORCED_POLICY_TOOLTIP;
  readonly DISABLED_TOOLTIP_MESSAGE = DISABLED_TOOLTIP_MESSAGE;
  @ViewChild(MatSort, {static: true}) sort: MatSort;
  @ViewChild(MatPaginator, {static: true}) paginator: MatPaginator;
  projectID: string;
  mode = PolicyTemplateDialogMode;
  private readonly _unsubscribe = new Subject<void>();
  dataSource = new MatTableDataSource<PolicyTemplate>();
  policyTemplates: PolicyTemplate[] = [];
  columns = ['status', 'name', 'default', 'enforce', 'category', 'scope', 'actions'];
  loadingTemplates = false;
  canCreate = false;
  canEdit = false;
  canDelete = false;
  scopes = Scopes;

  constructor(
    private _kyvernoService: KyvernoService,
    private readonly _matDialog: MatDialog,
    private readonly _userService: UserService,
    private readonly _notificationService: NotificationService,
    private readonly _ParamsService: ParamsService
  ) {}

  ngOnInit(): void {
    this.projectID = this._ParamsService.get('projectID');
    if (!this.projectID) {
      this.columns.shift();
    }
    this.dataSource.sort = this.sort;
    this.dataSource.paginator = this.paginator;
    this.sort.direction = 'asc';
    this.sort.active = 'name';

    this.dataSource.sortingDataAccessor = (policyTemplate, property) => {
      switch (property) {
        case 'name':
          return policyTemplate.name;
        case 'category':
          return policyTemplate.spec.category;
        case 'scope':
          return policyTemplate.spec.visibility;
        default:
          return policyTemplate[property];
      }
    };

    this.getPolicyTemplates();

    this._userService.currentUser.pipe(takeUntil(this._unsubscribe)).subscribe(user => {
      const groupConfig = this._userService.getCurrentUserGroupConfig(
        MemberUtils.getGroupInProject(user, this.projectID)
      );
      this.canCreate = MemberUtils.hasPermission(user, groupConfig, View.KyvernoPolicies, Permission.Create);
      this.canEdit = MemberUtils.hasPermission(user, groupConfig, View.KyvernoPolicies, Permission.Edit);
      this.canDelete = MemberUtils.hasPermission(user, groupConfig, View.KyvernoPolicies, Permission.Delete);
    });

    this._userService.currentUserSettings.pipe(takeUntil(this._unsubscribe)).subscribe(settings => {
      this.paginator.pageSize = settings.itemsPerPage;
      this.dataSource.paginator = this.paginator;
    });
  }

  ngOnDestroy(): void {
    this._unsubscribe.next();
    this._unsubscribe.complete();
  }

  isToggleDisabled(template: PolicyTemplate): boolean {
    return !this.canEdit || (template.spec.visibility === Scopes.Global && !!this.projectID);
  }

  isDeleteDisabled(template: PolicyTemplate): boolean {
    return !this.canDelete || (template.spec.visibility === Scopes.Global && !!this.projectID);
  }

  getDisabledActionTooltip(template: PolicyTemplate, hasPermission: boolean): string {
    if (!hasPermission) {
      return this.DISABLED_TOOLTIP_MESSAGE;
    }
    if (template.spec.visibility === Scopes.Global && !!this.projectID) {
      return 'Global policy templates cannot be modified from a project';
    }
    return '';
  }

  onSearch(query: string): void {
    this.dataSource.filter = query;
  }

  addTemplate(mode: PolicyTemplateDialogMode, template?: PolicyTemplate): void {
    const config: MatDialogConfig = {
      data: {
        mode,
        projectID: this.projectID,
        template,
      } as AddPolicyTemplateDialogConfig,
    };
    this._matDialog
      .open(AddPolicyTemplateDialogComponent, config)
      .afterClosed()
      .pipe(filter(confirmed => confirmed))
      .pipe(take(1))
      .subscribe(_ => this.getPolicyTemplates());
  }

  deleteTemplate(name: string): void {
    const config: MatDialogConfig = {
      data: {
        title: 'Delete Policy Template',
        message: `Delete <b>${_.escape(name)}</b> policy template permanently?`,
        confirmLabel: 'Delete',
      } as ConfirmationDialogConfig,
    };
    this._matDialog
      .open(ConfirmationDialogComponent, config)
      .afterClosed()
      .pipe(filter(confirmed => confirmed))
      .pipe(take(1))
      .pipe(switchMap(_ => this._kyvernoService.deletePolicyTemplate(name, this.projectID)))
      .subscribe(_ => {
        this.getPolicyTemplates();
        this._notificationService.success(`Deleting the ${name} policy template`);
      });
  }
  getPolicyTemplates(): void {
    this.loadingTemplates = true;
    this._kyvernoService
      .listPolicyTemplates(this.projectID)
      .pipe(takeUntil(this._unsubscribe))
      .subscribe(templates => {
        this.policyTemplates = templates;
        this.dataSource.data = templates;
        this.loadingTemplates = false;
      });
  }

  onDefaultChange(event: MatSlideToggleChange, template: PolicyTemplate): void {
    const patchedTemplate = template;
    patchedTemplate.spec.default = event.checked;
    this._patchPolicyTemplate(patchedTemplate);
  }

  onEnforcedChange(event: MatSlideToggleChange, template: PolicyTemplate): void {
    const patchedTemplate = template;
    patchedTemplate.spec.enforced = event.checked;
    this._patchPolicyTemplate(patchedTemplate);
  }

  getStatusIcon(policyTemplate: PolicyTemplate): HealthStatus {
    if (policyTemplate.spec.enforced || policyTemplate.spec.default) {
      return new HealthStatus(PolicyTemplateStatus.Active, StatusIcon.Running);
    }
    return new HealthStatus(PolicyTemplateStatus.Inactive, StatusIcon.Stopped);
  }

  private _patchPolicyTemplate(patchedTemplate: PolicyTemplate): void {
    this._kyvernoService
      .patchPolicyTemplate(patchedTemplate)
      .pipe(take(1))
      .subscribe(_ => {
        this._notificationService.success(`Updated the ${patchedTemplate.name} policy template.`);
        this.getPolicyTemplates();
      });
  }
}
