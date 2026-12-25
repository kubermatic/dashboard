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

import {
  AfterViewChecked,
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  forwardRef,
  OnDestroy,
  OnInit,
  ViewChild,
  ChangeDetectionStrategy,
} from '@angular/core';
import {FormBuilder, NG_VALIDATORS, NG_VALUE_ACCESSOR, Validators} from '@angular/forms';
import {MatDialog} from '@angular/material/dialog';
import {ClusterSpecService} from '@app/core/services/cluster-spec';
import {DynamicModule} from '@app/dynamic/module-registry';
import {InstanceDetailsDialogComponent} from '@app/node-data/basic/provider/kubevirt/instance-details/component';
import {DatacenterService} from '@core/services/datacenter';
import {GlobalModule} from '@core/services/global/module';
import {NodeDataService} from '@core/services/node-data/service';
import {QuotaCalculationService} from '@dynamic/enterprise/quotas/services/quota-calculation';
import {ComboboxControls, FilteredComboboxComponent} from '@shared/components/combobox/component';
import {KubeVirtMachineDeploymentSecureBoot} from '@shared/entity/cluster';
import {KubeVirtNodeDefaults, KubeVirtSecureBootEnforcement} from '@shared/entity/datacenter';
import {
  KubeVirtBootMode,
  KubeVirtNodeAffinityPreset,
  KubeVirtNodeSpec,
  NodeCloudSpec,
  NodeSpec,
} from '@shared/entity/node';
import {
  KubeVirtAffinityPreset,
  KubeVirtInstanceType,
  KubeVirtInstanceTypeCategory,
  KubeVirtInstanceTypeKind,
  KubeVirtInstanceTypeList,
  KubeVirtNodeInstanceType,
  KubeVirtNodePreference,
  KubeVirtNodeSize,
  KubeVirtOSImage,
  KubeVirtOSImageList,
  KubeVirtPreference,
  KubeVirtPreferenceKind,
  KubeVirtPreferenceList,
  KubeVirtStorageClass,
  KubeVirtSubnet,
  KubeVirtTopologySpreadConstraint,
} from '@shared/entity/provider/kubevirt';
import {ResourceQuotaCalculationPayload} from '@shared/entity/quota';
import {NodeProviderConstants, OperatingSystem} from '@shared/model/NodeProviderConstants';
import {NodeData} from '@shared/model/NodeSpecChange';
import {BaseFormValidator} from '@shared/validators/base-form.validator';
import {KUBERNETES_RESOURCE_NAME_PATTERN} from '@shared/validators/others';
import _ from 'lodash';
import {merge, Observable, of} from 'rxjs';
import {filter, map, switchMap, take, takeUntil} from 'rxjs/operators';

enum Controls {
  InstanceType = 'instancetype',
  Preference = 'preference',
  CPUs = 'cpus',
  Memory = 'memory',
  PrimaryDiskOSImage = 'primaryDiskOSImage',
  PrimaryDiskStorageClassName = 'primaryDiskStorageClassName',
  PrimaryDiskSize = 'primaryDiskSize',
  NodeAffinityPreset = 'nodeAffinityPreset',
  NodeAffinityPresetKey = 'nodeAffinityPresetKey',
  NodeAffinityPresetValues = 'nodeAffinityPresetValues',
  TopologySpreadConstraints = 'topologySpreadConstraints',
  Subnet = 'subnet',
  SecureBoot = 'secureBoot',
}

enum ConfigurationMode {
  PredefinedInstanceType = 'predefined',
  CustomResources = 'custom',
}

enum InstanceTypeState {
  Ready = 'Instance Type',
  Loading = 'Loading...',
  Empty = 'No Instance Types Available',
}

enum PreferenceState {
  Ready = 'Preference',
  Loading = 'Loading...',
  Empty = 'No Preferences Available',
}

enum StorageClassState {
  Ready = 'Storage Class',
  Loading = 'Loading...',
  Empty = 'No Storage Classes Available',
}

enum SubnetState {
  Ready = 'Subnet',
  Loading = 'Loading...',
  Empty = 'No Subnets available or VPC not selected',
}

class OSImageState {
  static Loading = 'Loading...';

  static Ready(os?: OperatingSystem) {
    return `${this.getOSMessage(os)} System Image`;
  }

  static Empty(os?: OperatingSystem) {
    return `No ${this.getOSMessage(os)} System Images Available`;
  }

  private static getOSMessage(os?: OperatingSystem): string {
    return os ? NodeProviderConstants.getOperatingSystemDisplayName(os) : 'Operating';
  }
}

class OSImageDropdownOption {
  version: string;
  link: string;
}

@Component({
  selector: 'km-kubevirt-basic-node-data',
  templateUrl: './template.html',
  styleUrls: ['./style.scss'],
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => KubeVirtBasicNodeDataComponent),
      multi: true,
    },
    {
      provide: NG_VALIDATORS,
      useExisting: forwardRef(() => KubeVirtBasicNodeDataComponent),
      multi: true,
    },
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class KubeVirtBasicNodeDataComponent
  extends BaseFormValidator
  implements OnInit, OnDestroy, AfterViewChecked, AfterViewInit
{
  @ViewChild('preferenceCombobox') private _preferenceCombobox: FilteredComboboxComponent;
  @ViewChild('storageClassCombobox') private _storageClassCombobox: FilteredComboboxComponent;
  @ViewChild('osImageCombobox') private _osImageCombobox: FilteredComboboxComponent;
  @ViewChild('subnetCombobox') private readonly _subnetCombobox: FilteredComboboxComponent;
  readonly Controls = Controls;
  readonly ConfigurationMode = ConfigurationMode;
  readonly affinityPresetOptions = [KubeVirtAffinityPreset.Hard, KubeVirtAffinityPreset.Soft];
  selectedConfigurationMode = ConfigurationMode.CustomResources;
  private readonly _instanceTypeIDSeparator = ':';
  private readonly _staticNodeDefaults: KubeVirtNodeDefaults = {cpus: '2', memory: '4000', primaryDiskSize: '25'};
  private readonly _initialData = _.cloneDeep(this._nodeDataService.nodeData.spec.cloud.kubevirt);
  private readonly _isExistingMachineDeployment =
    !this._nodeDataService.isInWizardMode() && !!this._nodeDataService.nodeData.creationTimestamp;
  private _isSecureBootEnforced = false;
  private _nodeDefaults: KubeVirtNodeDefaults = this._staticNodeDefaults;
  private _quotaCalculationService: QuotaCalculationService;
  private _initialQuotaCalculationPayload: ResourceQuotaCalculationPayload;
  private _instanceTypes: KubeVirtInstanceTypeList;
  private _preferences: KubeVirtPreferenceList;
  private _osImages: KubeVirtOSImageList;
  isEnterpriseEdition = DynamicModule.isEnterpriseEdition;
  selectedInstanceType: KubeVirtInstanceType;
  instanceTypeLabel = InstanceTypeState.Empty;
  instanceTypesForSelector: KubeVirtInstanceTypeList;
  instanceTypesLoading = false;
  selectedPreference: KubeVirtPreference;
  preferenceLabel = PreferenceState.Empty;
  osImageDropdownOptions: OSImageDropdownOption[];
  selectedOSImage: KubeVirtOSImage;
  osImageLabel: string = OSImageState.Empty();
  storageClasses: KubeVirtStorageClass[] = [];
  selectedStorageClass = '';
  selectedSubnet = '';
  subnets: KubeVirtSubnet[] = [];
  storageClassLabel = StorageClassState.Empty;
  subnetLabel = SubnetState.Empty;
  nodeAffinityPresetValues: string[] = [];
  selectedInstanceTypeCpus: string;
  selectedInstanceTypeMemory: string;
  // Accelerator resource name -> device count for the currently selected instance type.
  selectedInstanceTypeAccelerators: Record<string, number> = {};
  nodeAffinityPresetValuesPattern = KUBERNETES_RESOURCE_NAME_PATTERN;
  nodeAffinityPresetValuesPatternError =
    'Field can only contain <b>alphanumeric characters</b> and <b>dashes</b> (a-z, 0-9 and -). <b>Must not start or end with dash</b>.';
  selectedOS: OperatingSystem;

  constructor(
    private readonly _builder: FormBuilder,
    private readonly _nodeDataService: NodeDataService,
    private readonly _cdr: ChangeDetectorRef,
    private readonly _matDialog: MatDialog,
    private readonly _clusterSpecService: ClusterSpecService,
    private readonly _datacenterService: DatacenterService
  ) {
    super();

    if (this.isEnterpriseEdition) {
      this._quotaCalculationService = GlobalModule.injector.get(QuotaCalculationService);
    }
  }

  ngOnInit(): void {
    this.form = this._builder.group({
      [Controls.InstanceType]: this._builder.control(''),
      [Controls.Preference]: this._builder.control(''),
      [Controls.CPUs]: this._builder.control(this._nodeDefaults.cpus, Validators.required),
      [Controls.Memory]: this._builder.control(this._nodeDefaults.memory, Validators.required),
      [Controls.PrimaryDiskOSImage]: this._builder.control('', Validators.required),
      [Controls.PrimaryDiskStorageClassName]: this._builder.control('', Validators.required),
      [Controls.PrimaryDiskSize]: this._builder.control(`${this._nodeDefaults.primaryDiskSize}G`, Validators.required),
      [Controls.NodeAffinityPreset]: this._builder.control(''),
      [Controls.NodeAffinityPresetKey]: this._builder.control('', Validators.required),
      [Controls.NodeAffinityPresetValues]: this._builder.control(''),
      [Controls.TopologySpreadConstraints]: this._builder.control(''),
      [Controls.Subnet]: this._builder.control(''),
      [Controls.SecureBoot]: this._builder.control(false),
    });

    this.form.get(Controls.Preference).disable();
    this.form.get(Controls.NodeAffinityPresetKey).disable();
    this.form.get(Controls.NodeAffinityPresetValues).disable();

    this._nodeDataService.operatingSystemChanges.pipe(takeUntil(this._unsubscribe)).subscribe(operatingSystem => {
      this.selectedOS = operatingSystem;
      this._setOSImageDropdownOptions();
      this._setOSImageLabel();
      this._updateSecureBootLock();
    });

    this.form
      .get(Controls.InstanceType)
      .valueChanges.pipe(takeUntil(this._unsubscribe))
      .subscribe(value => {
        // Call onInstanceTypeChange to handle all instance type logic
        this.onInstanceTypeChange(value);
      });

    this.form
      .get(Controls.NodeAffinityPreset)
      .valueChanges.pipe(takeUntil(this._unsubscribe))
      .subscribe(value => {
        if (value) {
          this.form.get(Controls.NodeAffinityPresetKey).enable();
          this.form.get(Controls.NodeAffinityPresetValues).enable();
        } else {
          this.form.get(Controls.NodeAffinityPresetKey).reset();
          this.form.get(Controls.NodeAffinityPresetKey).disable();
          this.form.get(Controls.NodeAffinityPresetValues).reset();
          this.form.get(Controls.NodeAffinityPresetValues).disable();
          this.nodeAffinityPresetValues = [];
        }
      });

    this._init();
    this._nodeDataService.nodeData = this._getNodeData();

    this.form.valueChanges
      .pipe(takeUntil(this._unsubscribe))
      .subscribe(_ => (this._nodeDataService.nodeData = this._getNodeData()));

    merge(
      this.form.get(Controls.CPUs).valueChanges,
      this.form.get(Controls.Memory).valueChanges,
      this.form.get(Controls.PrimaryDiskSize).valueChanges
    )
      .pipe(filter(_ => this.isEnterpriseEdition))
      .pipe(takeUntil(this._unsubscribe))
      .subscribe(_ => {
        const payload = this._getQuotaCalculationPayload();
        if (payload) {
          this._quotaCalculationService.refreshQuotaCalculations(payload);
        }
      });

    this._subnetsObservable().pipe(takeUntil(this._unsubscribe)).subscribe(this._setDefaultSubnet.bind(this));

    merge(this._clusterSpecService.datacenterChanges, of(this._clusterSpecService.datacenter))
      .pipe(filter(dc => !!dc))
      .pipe(switchMap(dc => this._datacenterService.getDatacenter(dc).pipe(take(1))))
      .pipe(takeUntil(this._unsubscribe))
      .subscribe(dc => {
        this._nodeDefaults = dc?.spec?.kubevirt?.nodeDefaults ?? this._staticNodeDefaults;
        this._applyNodeDefaults();
        this._isSecureBootEnforced =
          dc?.spec?.kubevirt?.secureBootEnforcement === KubeVirtSecureBootEnforcement.Enforce;
        this._updateSecureBootLock();
      });

    this._clusterSpecService.clusterChanges
      .pipe(takeUntil(this._unsubscribe))
      .subscribe(_ => this._updateSecureBootLock());
  }

  ngAfterViewChecked(): void {
    // Force initial form validation.
    this.form.updateValueAndValidity();
  }

  ngAfterViewInit(): void {
    this._instanceTypesObservable.pipe(takeUntil(this._unsubscribe)).subscribe(this._setInstanceTypes.bind(this));
    this._preferencesObservable.pipe(takeUntil(this._unsubscribe)).subscribe(this._setPreferences.bind(this));
    this._storageClassesObservable
      .pipe(takeUntil(this._unsubscribe))
      .subscribe(this._setDefaultStorageClass.bind(this));
    this._osImagesObservable.pipe(takeUntil(this._unsubscribe)).subscribe(this._setOSImages.bind(this));
  }

  ngOnDestroy(): void {
    this._unsubscribe.next();
    this._unsubscribe.complete();
  }

  get preferenceCategories(): string[] {
    return Object.keys(this._preferences?.preferences || {});
  }

  get selectedInstanceTypeMemoryDisplay(): string {
    if (!this.selectedInstanceTypeMemory) {
      return '';
    }
    return KubeVirtInstanceType.getFormattedMemory(this.selectedInstanceTypeMemory);
  }

  get topologySpreadConstraints(): KubeVirtTopologySpreadConstraint[] {
    return this._nodeDataService.nodeData.spec.cloud.kubevirt?.topologySpreadConstraints || [];
  }

  get isSecureBootLocked(): boolean {
    return this.form.get(Controls.SecureBoot).disabled;
  }

  get secureBootTooltip(): string {
    if (this._isSecureBootEnforced) {
      return this.isSecureBootLocked
        ? 'The administrator enforces Secure Boot for this datacenter.'
        : 'The administrator enforces Secure Boot for this datacenter. This machine deployment was created without Secure Boot and keeps its nodes. Changes to its machine settings are only accepted with Secure Boot turned on.';
    }

    if (this.isSecureBootLocked) {
      return 'Secure Boot is turned on for all machine deployments of this cluster.';
    }

    return 'The nodes boot with UEFI firmware and Secure Boot. The operating system image must support Secure Boot.';
  }

  get flatcarSecureBootWarning(): string {
    if (this.selectedOS !== OperatingSystem.Flatcar || !this.form.get(Controls.SecureBoot).value) {
      return '';
    }

    return this._isSecureBootEnforced
      ? 'Secure Boot is enforced for this datacenter and Flatcar does not support Secure Boot on KubeVirt. Flatcar machine deployments will not get working nodes.'
      : 'Flatcar does not support Secure Boot on KubeVirt. The nodes of this machine deployment will not join the cluster.';
  }

  get isSubnetsRequired(): boolean {
    return !!this._clusterSpecService.cluster?.spec?.cloud?.kubevirt?.vpcName || this.subnets?.length > 0;
  }

  getPreferenceOptions(group: string): KubeVirtPreference[] {
    return this._preferences?.preferences?.[group] || [];
  }

  getSubnetOptionName(subnetName: string): string {
    const subnet = this.subnets.find(subnet => subnet.name === subnetName);
    if (!subnet) {
      return subnetName;
    }

    let result = `${subnet.name}`;
    if (subnet.cidr) {
      result = `${result} (${subnet.cidr})`;
    }

    return `${result}`;
  }

  preferenceDisplayName(preferenceId: string): string {
    if (preferenceId && typeof preferenceId === 'string') {
      // only display name of selected preference
      return preferenceId.substring(preferenceId.indexOf(this._instanceTypeIDSeparator) + 1);
    }
    return preferenceId || '';
  }

  osImageDisplayName(osImageLink: string): string {
    const osImage = this.osImageDropdownOptions?.find(image => image.link === osImageLink);
    return osImage ? `${osImage.version} - ${osImage.link}` : osImageLink;
  }

  onConfigurationModeChange(mode: ConfigurationMode): void {
    this.form.get(Controls.InstanceType).setValue('');
    this.selectedConfigurationMode = mode;

    const isCustomMode = mode === ConfigurationMode.CustomResources;
    const preferenceControl = this.form.get(Controls.Preference);

    // Configure CPU and Memory
    const cpuControl = this.form.get(Controls.CPUs);
    const memoryControl = this.form.get(Controls.Memory);

    cpuControl.setValue(isCustomMode ? this._nodeDefaults.cpus : null);
    cpuControl.setValidators(isCustomMode ? Validators.required : []);
    isCustomMode ? cpuControl.enable() : cpuControl.disable();

    memoryControl.setValue(isCustomMode ? this._nodeDefaults.memory : null);
    memoryControl.setValidators(isCustomMode ? Validators.required : []);
    isCustomMode ? memoryControl.enable() : memoryControl.disable();

    // Configure Instance Type validation
    this.form.get(Controls.InstanceType).setValidators(isCustomMode ? [] : Validators.required);
    this.form.get(Controls.InstanceType).updateValueAndValidity();

    // Configure Preference
    if (isCustomMode) {
      if (preferenceControl.enabled) {
        preferenceControl.reset();
        preferenceControl.disable();
      }
    } else {
      preferenceControl.setValue('');
      if (this.selectedInstanceType && preferenceControl.disabled) {
        preferenceControl.enable();
      }
    }

    this._cdr.detectChanges();
  }

  onInstanceTypeChange(instanceTypeId: string): void {
    if (!instanceTypeId) {
      this.selectedInstanceType = null;
      this._nodeDataService.nodeData.spec.cloud.kubevirt.instancetype = null;
      this._nodeDataService.nodeDataChanges.next(this._nodeDataService.nodeData);

      this.selectedInstanceTypeCpus = null;
      this.selectedInstanceTypeMemory = null;
      this._setSelectedInstanceTypeAccelerators({});

      // Disable preference when no instance type selected
      const preferenceControl = this.form.get(Controls.Preference);
      if (preferenceControl.enabled) {
        preferenceControl.reset();
        preferenceControl.disable();
      }
    } else if (this._instanceTypes) {
      const tokens = instanceTypeId.split(this._instanceTypeIDSeparator);
      const category = tokens.shift();
      const kind = tokens.shift();
      const name = tokens.join(this._instanceTypeIDSeparator);
      this.selectedInstanceType = this._instanceTypes?.instancetypes?.[category]?.find(
        instanceType => instanceType.name === name && (!kind || instanceType.kind === kind)
      );
      const existingInstancetype = this._nodeDataService.nodeData.spec.cloud.kubevirt.instancetype;
      const existingKind = existingInstancetype?.name === name ? existingInstancetype?.kind : undefined;
      const kindFromToken = Object.values(KubeVirtInstanceTypeKind).includes(kind as KubeVirtInstanceTypeKind)
        ? (kind as KubeVirtInstanceTypeKind)
        : undefined;
      this._nodeDataService.nodeData.spec.cloud.kubevirt.instancetype = {
        name,
        kind: this.selectedInstanceType?.kind ?? existingKind ?? kindFromToken,
      };
      this._nodeDataService.nodeDataChanges.next(this._nodeDataService.nodeData);

      const selectedInstanceTypeSpec = this.selectedInstanceType?.spec;
      let accelerators: Record<string, number> = {};
      try {
        const parsedSpec = JSON.parse(selectedInstanceTypeSpec);
        if (parsedSpec) {
          this.selectedInstanceTypeCpus = parsedSpec.cpu?.guest;
          this.selectedInstanceTypeMemory = parsedSpec.memory?.guest;
          accelerators = this._parseAcceleratorDeviceCounts(parsedSpec);
        }
        // eslint-disable-next-line no-empty
      } catch (_) {}

      this._setSelectedInstanceTypeAccelerators(accelerators);

      // Enable preference when instance type is selected
      const preferenceControl = this.form.get(Controls.Preference);
      if (preferenceControl.disabled && this.selectedConfigurationMode === ConfigurationMode.PredefinedInstanceType) {
        preferenceControl.enable();
      }

      // Trigger quota calculation
      if (this.isEnterpriseEdition) {
        const payload = this._getQuotaCalculationPayload();
        if (payload) {
          this._quotaCalculationService.refreshQuotaCalculations(payload);
        }
      }
    }
    this.form.updateValueAndValidity();
  }

  onPreferenceChange(preferenceId: string): void {
    if (!preferenceId || typeof preferenceId !== 'string') {
      this.form.get(Controls.Preference).setValue('', {emitEvent: false});
      this.selectedPreference = null;
      this._nodeDataService.nodeData.spec.cloud.kubevirt.preference = null;
      this._nodeDataService.nodeDataChanges.next(this._nodeDataService.nodeData);
    } else if (this._preferences) {
      const tokens = preferenceId.split(this._instanceTypeIDSeparator);
      const category = tokens.shift();
      const name = tokens.join(this._instanceTypeIDSeparator);
      let kind;
      switch (category) {
        case KubeVirtInstanceTypeCategory.Kubermatic:
          kind = KubeVirtPreferenceKind.VirtualMachinePreference;
          break;
        case KubeVirtInstanceTypeCategory.Custom:
          kind = KubeVirtPreferenceKind.VirtualMachineClusterPreference;
          break;
      }
      this.selectedPreference = this._preferences?.preferences?.[category]?.find(
        preference => preference.name === name
      );
      this._nodeDataService.nodeData.spec.cloud.kubevirt.preference = {
        name,
        kind,
      };
      this._nodeDataService.nodeDataChanges.next(this._nodeDataService.nodeData);
    }
  }

  onOSImageChange(osImageLink: string): void {
    this._setOSImageDropdownOptions(osImageLink);
    this._nodeDataService.nodeData.spec.cloud.kubevirt.primaryDiskOSImage = osImageLink;
    this._nodeDataService.nodeDataChanges.next(this._nodeDataService.nodeData);
  }

  viewInstanceDetails(): void {
    this._matDialog.open(InstanceDetailsDialogComponent, {
      data: {instanceType: this.selectedInstanceType, preference: this.selectedPreference},
    });
  }

  resetNodeAffinityPresetControl(): void {
    this.form.get(Controls.NodeAffinityPreset).reset();
  }

  onNodeAffinityPresetValuesChange(values: string[]): void {
    this.nodeAffinityPresetValues = values;
    this._nodeDataService.nodeData.spec.cloud.kubevirt.nodeAffinityPreset.Values = values;
  }

  onTopologySpreadConstraintsChange(constraints: KubeVirtTopologySpreadConstraint[]): void {
    this._nodeDataService.nodeData.spec.cloud.kubevirt.topologySpreadConstraints = constraints;
    this._nodeDataService.nodeDataChanges.next(this._nodeDataService.nodeData);
  }

  onSubnetChange(subnet: string): void {
    this.selectedSubnet = subnet;
    this._nodeDataService.nodeData.spec.cloud.kubevirt.subnet = subnet;
    this._nodeDataService.nodeDataChanges.next(this._nodeDataService.nodeData);
  }

  private _subnetsObservable(storageClass?: string): Observable<KubeVirtSubnet[]> {
    return this._nodeDataService.kubeVirt.subnets(
      this._clearSubnet.bind(this),
      this._onSubnetLoading.bind(this),
      storageClass
    );
  }

  private _onSubnetLoading(): void {
    this.subnetLabel = SubnetState.Loading;
    this._cdr.detectChanges();
  }

  private _clearSubnet(): void {
    this.selectedSubnet = '';
    this.subnets = [];
    this.subnetLabel = SubnetState.Empty;
    this._subnetCombobox.reset();
    this._cdr.detectChanges();
  }

  private _setDefaultSubnet(subnets: KubeVirtSubnet[]): void {
    this.subnets = subnets;
    this.selectedSubnet = this._nodeDataService.nodeData.spec.cloud.kubevirt.subnet;

    if (this.selectedSubnet && !subnets?.find(subnet => subnet.name === this.selectedSubnet)) {
      this.selectedSubnet = '';
      this._clearSubnet();
    }

    this.subnetLabel = subnets?.length ? SubnetState.Ready : SubnetState.Empty;
    this._cdr.detectChanges();
  }

  private get _instanceTypesObservable(): Observable<KubeVirtInstanceTypeList> {
    return this._nodeDataService.kubeVirt.instanceTypes(
      this._clearInstanceType.bind(this),
      this._onInstanceTypeLoading.bind(this)
    );
  }

  private _clearInstanceType(): void {
    this._instanceTypes = null;
    this.selectedInstanceType = null;
    this.instanceTypeLabel = InstanceTypeState.Empty;
    this.instanceTypesForSelector = null;
    this.instanceTypesLoading = false;
    this.form.get(Controls.InstanceType).setValue('');
    this._cdr.detectChanges();
  }

  private _onInstanceTypeLoading(): void {
    this.instanceTypeLabel = InstanceTypeState.Loading;
    this.instanceTypesLoading = true;
    this._cdr.detectChanges();
  }

  private _setInstanceTypes(instanceTypes: KubeVirtInstanceTypeList): void {
    this._instanceTypes = instanceTypes;
    this.instanceTypesForSelector = instanceTypes;
    this.instanceTypesLoading = false;
    if (this._initialData?.instancetype) {
      const instanceTypeId = this._getSelectedInstanceTypeId(this._initialData.instancetype);
      // Set form value which will trigger valueChanges subscription that calls onInstanceTypeChange
      this.form.get(Controls.InstanceType).setValue(instanceTypeId);
    }
    this.instanceTypeLabel = Object.keys(this._instanceTypes?.instancetypes || {}).some(
      category => this._instanceTypes?.instancetypes?.[category]?.length
    )
      ? InstanceTypeState.Ready
      : InstanceTypeState.Empty;
    this._cdr.detectChanges();
  }

  private get _preferencesObservable(): Observable<KubeVirtPreferenceList> {
    return this._nodeDataService.kubeVirt
      .preferences(this._clearPreference.bind(this), this._onPreferenceLoading.bind(this))
      .pipe(
        map(preferences => {
          if (preferences?.preferences) {
            Object.keys(preferences.preferences).forEach(category => {
              preferences.preferences[category] = preferences.preferences[category].map(
                (preference: KubeVirtPreference) => ({
                  _id: `${category}${this._instanceTypeIDSeparator}${preference.name}`,
                  ...preference,
                })
              );
            });
          }
          return preferences;
        })
      );
  }

  private _clearPreference(): void {
    this._preferences = null;
    this.selectedPreference = null;
    this.preferenceLabel = PreferenceState.Empty;
    this._preferenceCombobox?.reset();
    this._cdr.detectChanges();
  }

  private _onPreferenceLoading(): void {
    this.preferenceLabel = PreferenceState.Loading;
    this._cdr.detectChanges();
  }

  private _setPreferences(preferences: KubeVirtPreferenceList): void {
    this._preferences = preferences;
    if (this._initialData?.preference) {
      const preferenceId = this._getSelectedPreferenceId(this._initialData.preference);
      this.onPreferenceChange(preferenceId);
    }
    this.preferenceLabel = Object.keys(this._preferences?.preferences || {}).some(
      category => this._preferences?.preferences?.[category]?.length
    )
      ? PreferenceState.Ready
      : PreferenceState.Empty;
    this._cdr.detectChanges();
  }

  private get _osImagesObservable(): Observable<KubeVirtOSImageList> {
    return this._nodeDataService.kubeVirt.osImages(this._clearOSImage.bind(this), this._onOSImagesLoading.bind(this));
  }

  private _clearOSImage(): void {
    this._osImages = null;
    this.selectedOSImage = null;
    this.osImageLabel = OSImageState.Empty(this.selectedOS);
    this._osImageCombobox.reset();
    this._cdr.detectChanges();
  }

  private _onOSImagesLoading(): void {
    this.osImageLabel = OSImageState.Loading;
    this._cdr.detectChanges();
  }

  private _setOSImages(osImages: KubeVirtOSImageList): void {
    this._osImages = osImages;
    this._setOSImageDropdownOptions();
    this._setOSImageLabel();
    this._cdr.detectChanges();
  }

  private _setOSImageDropdownOptions(osImageLink?: string): void {
    if (!this.selectedOS) {
      this.osImageDropdownOptions = [];
    }
    if (!this._osImages) return;
    const osVersions = this._osImages?.standard?.operatingSystems?.[this.selectedOS];
    this.osImageDropdownOptions = osVersions
      ? Object.keys(osVersions).map(version => ({
          version,
          link: osVersions[version],
        }))
      : [];
    // osImageLink will be set when onOSImageChange is called, since it fires before the form updates the new value.
    const selectedOSImage = osImageLink || this.form.get(Controls.PrimaryDiskOSImage).value?.[ComboboxControls?.Select];
    if (selectedOSImage) {
      this._nodeDataService.kubeVirt.osImageVersion =
        this.osImageDropdownOptions?.find(image => image.link === selectedOSImage)?.version || '';
    } else {
      this._nodeDataService.kubeVirt.osImageVersion = '';
    }
    if (selectedOSImage && !this.osImageDropdownOptions.find(osImage => osImage.link === selectedOSImage)) {
      this._osImageCombobox.reset();
    }
  }

  private _setOSImageLabel(): void {
    this.osImageLabel = this.osImageDropdownOptions?.length
      ? OSImageState.Ready(this.selectedOS)
      : OSImageState.Empty(this.selectedOS);
  }

  onStorageClassChange(storageClass: string): void {
    this._nodeDataService.nodeData.spec.cloud.kubevirt.primaryDiskStorageClassName = storageClass;
    this._subnetsObservable(storageClass).pipe(take(1)).subscribe(this._setDefaultSubnet.bind(this));
    this._nodeDataService.nodeDataChanges.next(this._nodeDataService.nodeData);
  }

  private get _storageClassesObservable(): Observable<KubeVirtStorageClass[]> {
    return this._nodeDataService.kubeVirt
      .storageClasses(this._clearStorageClass.bind(this), this._onStorageClassLoading.bind(this))
      .pipe(map(storageClasses => _.sortBy(storageClasses, sc => sc.name.toLowerCase())));
  }

  private _clearStorageClass(): void {
    this.storageClasses = [];
    this.selectedStorageClass = '';
    this.storageClassLabel = StorageClassState.Empty;
    this._storageClassCombobox.reset();
    this._cdr.detectChanges();
  }

  private _onStorageClassLoading(): void {
    this.storageClassLabel = StorageClassState.Loading;
    this._cdr.detectChanges();
  }

  private _setDefaultStorageClass(storageClasses: KubeVirtStorageClass[]): void {
    this.storageClasses = storageClasses;
    this.selectedStorageClass = this._initialData?.primaryDiskStorageClassName;

    if (!this.selectedStorageClass && !_.isEmpty(this.storageClasses)) {
      this.selectedStorageClass = this.storageClasses[0].name;
    }

    this.storageClassLabel = this.selectedStorageClass ? StorageClassState.Ready : StorageClassState.Empty;
    this._cdr.detectChanges();
  }

  private _applyNodeDefaults(): void {
    this.form
      .get(Controls.PrimaryDiskSize)
      .setValue(this._initialData?.primaryDiskSize ?? this._nodeDefaults.primaryDiskSize);

    if (this.selectedConfigurationMode !== ConfigurationMode.CustomResources) {
      return;
    }

    this.form
      .get(Controls.CPUs)
      .setValue(
        this._initialData?.vcpus?.cores
          ? this._initialData.vcpus.cores
          : (this._initialData?.cpus ?? this._nodeDefaults.cpus)
      );
    this.form.get(Controls.Memory).setValue(this._initialData?.memory ?? this._nodeDefaults.memory);
  }

  private _init(): void {
    if (!_.isEmpty(this._initialData)) {
      this.form.get(Controls.PrimaryDiskSize).setValue(this._initialData.primaryDiskSize);
      this.form.get(Controls.PrimaryDiskOSImage).setValue(this._initialData.primaryDiskOSImage);
      this.form.get(Controls.SecureBoot).setValue(this._initialData.bootMode === KubeVirtBootMode.UEFISecureBoot);
      this.form.get(Controls.NodeAffinityPreset).setValue(this._initialData.nodeAffinityPreset?.Type);
      this.form.get(Controls.NodeAffinityPresetKey).setValue(this._initialData.nodeAffinityPreset?.Key);
      this.nodeAffinityPresetValues = this._initialData.nodeAffinityPreset?.Values || [];

      // Detect initial configuration mode based on existing data
      if (this._initialData.instancetype) {
        // Has instance type: use predefined mode
        this.selectedConfigurationMode = ConfigurationMode.PredefinedInstanceType;
        this.form.get(Controls.InstanceType).setValue(this._getSelectedInstanceTypeId(this._initialData.instancetype));

        if (this._initialData.preference) {
          this.form.get(Controls.Preference).setValue(this._getSelectedPreferenceId(this._initialData.preference));
        }

        // Set instance type as required in predefined mode
        this.form.get(Controls.InstanceType).setValidators(Validators.required);

        // Disable custom CPU/Memory fields in predefined mode
        this.form.get(Controls.CPUs).setValue(null);
        this.form.get(Controls.CPUs).setValidators([]);
        this.form.get(Controls.CPUs).disable();
        this.form.get(Controls.Memory).setValue(null);
        this.form.get(Controls.Memory).setValidators([]);
        this.form.get(Controls.Memory).disable();
      } else {
        // No instance type: use custom mode
        this.selectedConfigurationMode = ConfigurationMode.CustomResources;

        const cpuValue = this._initialData.vcpus?.cores
          ? this._initialData.vcpus.cores
          : parseInt(this._initialData.cpus) || parseInt(this._nodeDefaults.cpus);
        const memoryValue = parseInt(this._initialData.memory) || parseInt(this._nodeDefaults.memory);

        // Instance type is not required in custom mode
        this.form.get(Controls.InstanceType).setValidators([]);

        this.form.get(Controls.CPUs).setValue(cpuValue);
        this.form.get(Controls.CPUs).setValidators(Validators.required);
        this.form.get(Controls.CPUs).enable();
        this.form.get(Controls.Memory).setValue(memoryValue);
        this.form.get(Controls.Memory).setValidators(Validators.required);
        this.form.get(Controls.Memory).enable();

        // Ensure preference is disabled in custom mode
        this.form.get(Controls.Preference).disable();
      }
    }
  }

  // Builds the 3-part selector ID "{category}:{kind}:{name}" used by the form control and
  // machine-type-selector. Prefers a live lookup in the loaded instancetype list so the ID
  // always reflects the actual API kind. Falls back to getCategory only when the name is not
  // present in the list (e.g. before the list loads or after the type is deleted).
  private _getSelectedInstanceTypeId(instanceType: KubeVirtNodeInstanceType): string {
    const sep = this._instanceTypeIDSeparator;
    if (this._instanceTypes?.instancetypes) {
      if (instanceType.kind) {
        // kind present: try exact name+kind match first
        for (const [cat, items] of Object.entries(this._instanceTypes.instancetypes)) {
          const found = items.find(it => it.name === instanceType.name && it.kind === instanceType.kind);
          if (found) {
            return `${cat}${sep}${found.kind}${sep}${instanceType.name}`;
          }
        }
        // No exact match — saved kind may be stale (e.g. namespaced custom previously stored
        // as VirtualMachineClusterInstancetype). Fall back to name-only to recover gracefully.
        for (const [cat, items] of Object.entries(this._instanceTypes.instancetypes)) {
          const found = items.find(it => it.name === instanceType.name);
          if (found) {
            return `${cat}${sep}${found.kind ?? ''}${sep}${instanceType.name}`;
          }
        }
      } else {
        // kind absent (saved before kind was added to the API): resolve by name from the
        // loaded list. When exactly one category contains the name the result is unambiguous.
        // When multiple categories share the name, prefer custom — ambiguous but consistent
        // with existing behaviour and anchored to real API data rather than getCategory.
        const matches = Object.entries(this._instanceTypes.instancetypes).filter(([, items]) =>
          items.some(it => it.name === instanceType.name)
        );
        if (matches.length === 1) {
          const found = matches[0][1].find(it => it.name === instanceType.name);
          return `${matches[0][0]}${sep}${found?.kind ?? ''}${sep}${instanceType.name}`;
        } else if (matches.length > 1) {
          const preferred = matches.find(([cat]) => cat === KubeVirtInstanceTypeCategory.Custom) ?? matches[0];
          const found = preferred[1].find(it => it.name === instanceType.name);
          return `${preferred[0]}${sep}${found?.kind ?? ''}${sep}${instanceType.name}`;
        }
      }
    }
    // Final fallback: _instanceTypes not loaded or name absent from every category.
    const category = KubeVirtNodeInstanceType.getCategory(instanceType) ?? KubeVirtInstanceTypeCategory.Custom;
    return `${category}${sep}${instanceType.kind ?? ''}${sep}${instanceType.name}`;
  }

  private _getSelectedPreferenceId(preference: KubeVirtNodePreference): string {
    const category = KubeVirtNodePreference.getCategory(preference);
    return `${category}${this._instanceTypeIDSeparator}${preference.name}`;
  }

  private _getNodeData(): NodeData {
    const instanceType = this.form.get(Controls.InstanceType).value;
    const cpus = this.form.get(Controls.CPUs).value;
    const memory = this.form.get(Controls.Memory).value;
    const nodeAffinityPreset = this.form.get(Controls.NodeAffinityPreset).value;
    const nodeAffinityPresetData: KubeVirtNodeAffinityPreset = {
      Type: nodeAffinityPreset ? nodeAffinityPreset : '',
      Key: nodeAffinityPreset ? this.form.get(Controls.NodeAffinityPresetKey).value : '',
      Values: nodeAffinityPreset ? this.nodeAffinityPresetValues : [],
    };

    return {
      spec: {
        cloud: {
          kubevirt: {
            cpus: !instanceType && cpus ? `${cpus}` : '',
            memory: !instanceType && memory ? `${memory}M` : '',
            primaryDiskStorageClassName: this.form.get(Controls.PrimaryDiskStorageClassName).value[
              ComboboxControls.Select
            ],
            primaryDiskSize: `${this.form.get(Controls.PrimaryDiskSize).value}G`,
            nodeAffinityPreset: nodeAffinityPresetData,
            bootMode: this._getBootMode(),
          } as KubeVirtNodeSpec,
        } as NodeCloudSpec,
      } as NodeSpec,
    } as NodeData;
  }

  private get _isClusterSecureBootEnabled(): boolean {
    return (
      this._clusterSpecService.cluster?.spec?.cloud?.kubevirt?.machineDeploymentSecureBoot ===
      KubeVirtMachineDeploymentSecureBoot.Enabled
    );
  }

  private _isSecureBootRequired(): boolean {
    if (!this._isSecureBootEnforced && !this._isClusterSecureBootEnabled) {
      return false;
    }

    // KKP does not switch an existing machine deployment without Secure Boot on an edit, so it is
    // not forced here either: that would replace its nodes on an unrelated edit. Once it has
    // Secure Boot, KKP rejects switching it back.
    if (this._isExistingMachineDeployment) {
      return this._initialData?.bootMode === KubeVirtBootMode.UEFISecureBoot;
    }

    // the cluster setting alone leaves Flatcar machine deployments as they are
    return this._isSecureBootEnforced || this.selectedOS !== OperatingSystem.Flatcar;
  }

  private _updateSecureBootLock(): void {
    const control = this.form.get(Controls.SecureBoot);

    if (this._isSecureBootRequired()) {
      if (control.enabled) {
        control.setValue(true);
        control.disable();
      }
    } else if (control.disabled) {
      control.enable();
      control.setValue(this._initialData?.bootMode === KubeVirtBootMode.UEFISecureBoot);
    }
  }

  // The checkbox only knows Secure Boot on or off. While it is off, a BIOS or UEFI value that the
  // machine deployment already has is kept, so that an unrelated edit does not replace the nodes.
  // An empty value removes the setting.
  private _getBootMode(): KubeVirtBootMode | '' {
    if (this.form.get(Controls.SecureBoot).value) {
      return KubeVirtBootMode.UEFISecureBoot;
    }

    const initialBootMode = this._initialData?.bootMode;
    return initialBootMode && initialBootMode !== KubeVirtBootMode.UEFISecureBoot ? initialBootMode : '';
  }

  private _getQuotaCalculationPayload(): ResourceQuotaCalculationPayload {
    const instanceTypeId = this.form.get(Controls.InstanceType).value;
    const cpus = instanceTypeId ? this.selectedInstanceTypeCpus : this.form.get(Controls.CPUs).value;
    const memory = instanceTypeId ? this.selectedInstanceTypeMemory : this.form.get(Controls.Memory).value;
    const diskSize = this.form.get(Controls.PrimaryDiskSize).value;

    if (!cpus || !memory || !diskSize) {
      return null;
    }

    const accelerators = Object.fromEntries(
      Object.entries(this.selectedInstanceTypeAccelerators).map(([deviceName, count]) => [deviceName, `${count}`])
    );

    let payload: ResourceQuotaCalculationPayload = {
      replicas: this._nodeDataService.nodeData.count,
      kubevirtNodeSize: {
        cpus: `${cpus}`,
        // Instance types carry their own unit, custom resources are a bare number of mebibytes.
        memory: `${memory}`,
        primaryDiskSize: `${diskSize}`,
        ...(Object.keys(accelerators).length ? {accelerators} : {}),
      } as KubeVirtNodeSize,
    };

    if (
      !this._nodeDataService.isInWizardMode() &&
      !this._initialQuotaCalculationPayload &&
      !!this._nodeDataService.nodeData.creationTimestamp
    ) {
      this._initialQuotaCalculationPayload = {
        ...payload,
      };
    }

    if (this._initialQuotaCalculationPayload) {
      payload = {
        ...payload,
        replacedResources: this._initialQuotaCalculationPayload,
      } as ResourceQuotaCalculationPayload;
    }

    return payload;
  }

  private _parseAcceleratorDeviceCounts(parsedSpec: {
    gpus?: {deviceName?: string}[];
    hostDevices?: {deviceName?: string}[];
  }): Record<string, number> {
    const counts: Record<string, number> = {};
    const devices = [...(parsedSpec?.gpus ?? []), ...(parsedSpec?.hostDevices ?? [])];
    devices.forEach(device => {
      if (device?.deviceName) {
        counts[device.deviceName] = (counts[device.deviceName] ?? 0) + 1;
      }
    });
    return counts;
  }

  // The enterprise edition check is the null guard for _quotaCalculationService, which is only
  // resolved from the injector in EE builds.
  private _setSelectedInstanceTypeAccelerators(accelerators: Record<string, number>): void {
    this.selectedInstanceTypeAccelerators = accelerators;
    if (this.isEnterpriseEdition) {
      this._quotaCalculationService.relevantAcceleratorNames = Object.keys(accelerators);
    }
  }
}
