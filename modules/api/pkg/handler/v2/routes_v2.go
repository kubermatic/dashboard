/*
Copyright 2020 The Kubermatic Kubernetes Platform contributors.

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
*/

package v2

import (
	"net/http"

	"github.com/go-kit/kit/endpoint"
	httptransport "github.com/go-kit/kit/transport/http"
	"github.com/gorilla/mux"

	"k8c.io/dashboard/v2/pkg/handler"
	handlerauth "k8c.io/dashboard/v2/pkg/handler/auth"
	"k8c.io/dashboard/v2/pkg/handler/middleware"
	"k8c.io/dashboard/v2/pkg/handler/v1/common"
	"k8c.io/dashboard/v2/pkg/handler/v2/addon"
	"k8c.io/dashboard/v2/pkg/handler/v2/alertmanager"
	allowedregistry "k8c.io/dashboard/v2/pkg/handler/v2/allowed_registry"
	applicationdefinition "k8c.io/dashboard/v2/pkg/handler/v2/application_definition"
	applicationinstallation "k8c.io/dashboard/v2/pkg/handler/v2/application_installation"
	applicationsettings "k8c.io/dashboard/v2/pkg/handler/v2/application_settings"
	"k8c.io/dashboard/v2/pkg/handler/v2/authflow"
	"k8c.io/dashboard/v2/pkg/handler/v2/backupcredentials"
	"k8c.io/dashboard/v2/pkg/handler/v2/backupdestinations"
	"k8c.io/dashboard/v2/pkg/handler/v2/cluster"
	clusterdefault "k8c.io/dashboard/v2/pkg/handler/v2/cluster_default"
	clustertemplate "k8c.io/dashboard/v2/pkg/handler/v2/cluster_template"
	clusterbackup "k8c.io/dashboard/v2/pkg/handler/v2/clusterbackup/backup"
	"k8c.io/dashboard/v2/pkg/handler/v2/clusterbackup/backupstoragelocation"
	clusterrestore "k8c.io/dashboard/v2/pkg/handler/v2/clusterbackup/restore"
	clusterbackupschedule "k8c.io/dashboard/v2/pkg/handler/v2/clusterbackup/schedule"
	storagelocation "k8c.io/dashboard/v2/pkg/handler/v2/clusterbackup/storage-location"
	"k8c.io/dashboard/v2/pkg/handler/v2/cniversion"
	"k8c.io/dashboard/v2/pkg/handler/v2/constraint"
	constrainttemplate "k8c.io/dashboard/v2/pkg/handler/v2/constraint_template"
	"k8c.io/dashboard/v2/pkg/handler/v2/etcdbackupconfig"
	"k8c.io/dashboard/v2/pkg/handler/v2/etcdrestore"
	externalcluster "k8c.io/dashboard/v2/pkg/handler/v2/external_cluster"
	featuregates "k8c.io/dashboard/v2/pkg/handler/v2/feature_gates"
	"k8c.io/dashboard/v2/pkg/handler/v2/gatekeeperconfig"
	groupprojectbinding "k8c.io/dashboard/v2/pkg/handler/v2/group-project-binding"
	ipampool "k8c.io/dashboard/v2/pkg/handler/v2/ipampool"
	kubernetesdashboard "k8c.io/dashboard/v2/pkg/handler/v2/kubernetes-dashboard"
	policybinding "k8c.io/dashboard/v2/pkg/handler/v2/kyverno/policy-binding"
	policytemplate "k8c.io/dashboard/v2/pkg/handler/v2/kyverno/policy-template"
	"k8c.io/dashboard/v2/pkg/handler/v2/machine"
	mlaadminsetting "k8c.io/dashboard/v2/pkg/handler/v2/mla_admin_setting"
	"k8c.io/dashboard/v2/pkg/handler/v2/networkdefaults"
	operatingsystemprofile "k8c.io/dashboard/v2/pkg/handler/v2/operatingsystemprofile"
	"k8c.io/dashboard/v2/pkg/handler/v2/preset"
	"k8c.io/dashboard/v2/pkg/handler/v2/provider"
	resourcequota "k8c.io/dashboard/v2/pkg/handler/v2/resource_quota"
	"k8c.io/dashboard/v2/pkg/handler/v2/rulegroup"
	rulegroupadmin "k8c.io/dashboard/v2/pkg/handler/v2/rulegroup_admin"
	"k8c.io/dashboard/v2/pkg/handler/v2/seedoverview"
	"k8c.io/dashboard/v2/pkg/handler/v2/seedsettings"
	"k8c.io/dashboard/v2/pkg/handler/v2/user"
	userclusterconfig "k8c.io/dashboard/v2/pkg/handler/v2/user_cluster_config"
	"k8c.io/dashboard/v2/pkg/handler/v2/version"
	"k8c.io/dashboard/v2/pkg/handler/v2/webterminal"
	"k8c.io/kubermatic/v2/pkg/features"
)

// RegisterV2 declares all router paths for v2.
func (r Routing) RegisterV2(mux *mux.Router, oidcKubeConfEndpoint bool) {
	// Defines a set of HTTP endpoint for generating kubeconfig secret for a cluster that will contain OIDC tokens.
	// The Secret is only used by the web terminal, which doesn't need it when it runs as a ServiceAccount.
	if oidcKubeConfEndpoint && !r.features.Enabled(features.WebTerminalServiceAccount) {
		mux.Methods(http.MethodGet).
			Path("/kubeconfig/secret").
			Handler(r.createOIDCKubeconfigSecret())
	}

	// Defines a set of HTTP endpoint for interacting with
	// various cloud providers
	mux.Methods(http.MethodGet).
		Path("/providers/gke/images").
		Handler(r.listGKEImages())

	mux.Methods(http.MethodGet).
		Path("/providers/gke/zones").
		Handler(r.listGKEZones())

	mux.Methods(http.MethodGet).
		Path("/providers/gke/vmsizes").
		Handler(r.listGKEVMSizes())

	mux.Methods(http.MethodGet).
		Path("/providers/gke/disktypes").
		Handler(r.listGKEDiskTypes())

	mux.Methods(http.MethodGet).
		Path("/providers/gke/versions").
		Handler(r.listGKEVersions())

	mux.Methods(http.MethodGet).
		Path("/providers/gke/validatecredentials").
		Handler(r.validateGKECredentials())

	mux.Methods(http.MethodGet).
		Path("/providers/eks/validatecredentials").
		Handler(r.validateEKSCredentials())

	mux.Methods(http.MethodGet).
		Path("/providers/eks/vpcs").
		Handler(r.listEKSVPCS())

	mux.Methods(http.MethodGet).
		Path("/providers/eks/subnets").
		Handler(r.listEKSSubnets())

	mux.Methods(http.MethodGet).
		Path("/providers/eks/securitygroups").
		Handler(r.listEKSSecurityGroups())

	mux.Methods(http.MethodGet).
		Path("/providers/eks/regions").
		Handler(r.listEKSRegions())

	mux.Methods(http.MethodGet).
		Path("/providers/eks/clusterroles").
		Handler(r.listEKSClusterRoles())

	mux.Methods(http.MethodGet).
		Path("/providers/eks/versions").
		Handler(r.listEKSVersions())

	mux.Methods(http.MethodGet).
		Path("/providers/eks/amitypes").
		Handler(r.listEKSAMITypes())

	mux.Methods(http.MethodGet).
		Path("/providers/eks/capacitytypes").
		Handler(r.listEKSCapacityTypes())

	mux.Methods(http.MethodGet).
		Path("/providers/aks/validatecredentials").
		Handler(r.validateAKSCredentials())

	mux.Methods(http.MethodGet).
		Path("/providers/aks/vmsizes").
		Handler(r.listAKSVMSizes())

	mux.Methods(http.MethodGet).
		Path("/providers/aks/resourcegroups").
		Handler(r.listAKSResourceGroups())

	mux.Methods(http.MethodGet).
		Path("/providers/aks/locations").
		Handler(r.listAKSLocations())

	mux.Methods(http.MethodGet).
		Path("/providers/aks/modes").
		Handler(r.listAKSNodePoolModes())

	mux.Methods(http.MethodGet).
		Path("/providers/aks/versions").
		Handler(r.listAKSVersions())

	mux.Methods(http.MethodGet).
		Path("/featuregates").
		Handler(r.getFeatureGates())

	mux.Methods(http.MethodGet).
		Path("/userclusterconfig/admissionplugins").
		Handler(r.getAdmissionPluginsConfiguration())

	mux.Methods(http.MethodPatch).
		Path("/userclusterconfig/admissionplugins").
		Handler(r.updateAdmissionPluginsConfiguration())

	// Defines a set of HTTP endpoints for interacting with Baremetal clusters
	mux.Methods(http.MethodGet).
		Path("/providers/baremetal/tinkerbell/dc/{dc}/images").
		Handler(r.listTinkerbellImages())

	// Defines a set of HTTP endpoints for interacting with KubeVirt clusters
	mux.Methods(http.MethodGet).
		Path("/providers/kubevirt/instancetypes").
		Handler(r.listKubeVirtInstancetypes())

	mux.Methods(http.MethodGet).
		Path("/providers/kubevirt/preferences").
		Handler(r.listKubeVirtPreferences())

	mux.Methods(http.MethodGet).
		Path("/providers/kubevirt/storageclasses").
		Handler(r.listKubevirtStorageClasses())

	mux.Methods(http.MethodGet).
		Path("/providers/kubevirt/dc/{dc}/images").
		Handler(r.listKubevirtImages())

	// Defines a set of HTTP endpoints for cluster that belong to a project.
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/gke/clusters").
		Handler(r.listGKEClusters())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/eks/clusters").
		Handler(r.listEKSClusters())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/aks/clusters").
		Handler(r.listAKSClusters())

	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clusters").
		Handler(r.createCluster())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters").
		Handler(r.listClusters())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}").
		Handler(r.getCluster())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/clusters/{cluster_id}").
		Handler(r.deleteCluster())

	mux.Methods(http.MethodPatch).
		Path("/projects/{project_id}/clusters/{cluster_id}").
		Handler(r.patchCluster())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/events").
		Handler(r.getClusterEvents())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/health").
		Handler(r.getClusterHealth())

	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clusters/{cluster_id}/externalccmmigration").
		Handler(r.migrateClusterToExternalCCM())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/kubeconfig").
		Handler(r.getClusterKubeconfig())

	mux.Methods(http.MethodPut).
		Path("/projects/{project_id}/clusters/{cluster_id}/token").
		Handler(r.revokeClusterAdminToken())

	mux.Methods(http.MethodPut).
		Path("/projects/{project_id}/clusters/{cluster_id}/viewertoken").
		Handler(r.revokeClusterViewerToken())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/oidckubeconfig").
		Handler(r.getOidcClusterKubeconfig())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/oidc").
		Handler(r.getClusterOidc())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/metrics").
		Handler(r.getClusterMetrics())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/namespaces").
		Handler(r.listNamespace())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/upgrades").
		Handler(r.getClusterUpgrades())

	mux.Methods(http.MethodPut).
		Path("/projects/{project_id}/clusters/{cluster_id}/nodes/upgrades").
		Handler(r.upgradeClusterNodeDeployments())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/clusterroles").
		Handler(r.listClusterRole())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/clusterrolenames").
		Handler(r.listClusterRoleNames())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/roles").
		Handler(r.listRole())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/rolenames").
		Handler(r.listRoleNames())

	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clusters/{cluster_id}/roles/{namespace}/{role_id}/bindings").
		Handler(r.bindUserToRole())

	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clusters/{cluster_id}/clusterroles/{role_id}/clusterbindings").
		Handler(r.bindUserToClusterRole())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/clusters/{cluster_id}/roles/{namespace}/{role_id}/bindings").
		Handler(r.unbindUserFromRoleBinding())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/clusters/{cluster_id}/clusterroles/{role_id}/clusterbindings").
		Handler(r.unbindUserFromClusterRoleBinding())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/bindings").
		Handler(r.listRoleBinding())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/clusterbindings").
		Handler(r.listClusterRoleBinding())

	// Defines a set of HTTP endpoint for machine deployments that belong to a cluster
	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clusters/{cluster_id}/machinedeployments").
		Handler(r.createMachineDeployment())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/clusters/{cluster_id}/machinedeployments/nodes/{node_id}").
		Handler(r.deleteMachineDeploymentNode())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/machinedeployments").
		Handler(r.listMachineDeployments())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/machinedeployments/{machinedeployment_id}").
		Handler(r.getMachineDeployment())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/machinedeployments/{machinedeployment_id}/joiningscript").
		Handler(r.getMachineDeploymentJoinScript())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/machinedeployments/{machinedeployment_id}/nodes").
		Handler(r.listMachineDeploymentNodes())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/nodes").
		Handler(r.listNodesForCluster())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/machinedeployments/{machinedeployment_id}/nodes/metrics").
		Handler(r.listMachineDeploymentMetrics())

	mux.Methods(http.MethodPatch).
		Path("/projects/{project_id}/clusters/{cluster_id}/machinedeployments/{machinedeployment_id}").
		Handler(r.patchMachineDeployment())

	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clusters/{cluster_id}/machinedeployments/{machinedeployment_id}/restart").
		Handler(r.restartMachineDeployment())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/machinedeployments/{machinedeployment_id}/nodes/events").
		Handler(r.listMachineDeploymentNodesEvents())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/clusters/{cluster_id}/machinedeployments/{machinedeployment_id}").
		Handler(r.deleteMachineDeployment())

	// Defines set of HTTP endpoints for SSH Keys that belong to a cluster
	mux.Methods(http.MethodPut).
		Path("/projects/{project_id}/clusters/{cluster_id}/sshkeys/{key_id}").
		Handler(r.assignSSHKeyToCluster())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/clusters/{cluster_id}/sshkeys/{key_id}").
		Handler(r.detachSSHKeyFromCluster())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/sshkeys").
		Handler(r.listSSHKeysAssignedToCluster())

	// Defines a set of HTTP endpoints for external cluster that belong to a project.
	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/kubernetes/clusters").
		Handler(r.createExternalCluster())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}").
		Handler(r.deleteExternalCluster())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters").
		Handler(r.listExternalClusters())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}").
		Handler(r.getExternalCluster())

	mux.Methods(http.MethodPatch).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}").
		Handler(r.patchExternalCluster())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/metrics").
		Handler(r.getExternalClusterMetrics())

	mux.Methods(http.MethodPut).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}").
		Handler(r.updateExternalCluster())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/upgrades").
		Handler(r.getExternalClusterUpgrades())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/machinedeployments/{machinedeployment_id}").
		Handler(r.getExternalClusterMachineDeployment())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/machinedeployments").
		Handler(r.listExternalClusterMachineDeployments())

	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/machinedeployments").
		Handler(r.createExternalClusterMachineDeployment())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/machinedeployments/{machinedeployment_id}").
		Handler(r.deleteExternalClusterMachineDeployment())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/machinedeployments/{machinedeployment_id}/nodes").
		Handler(r.listExternalClusterMachineDeploymentNodes())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/nodes").
		Handler(r.listExternalClusterNodes())

	mux.Methods(http.MethodPatch).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/machinedeployments/{machinedeployment_id}").
		Handler(r.patchExternalClusterMachineDeployments())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/machinedeployments/{machinedeployment_id}/upgrades").
		Handler(r.getExternalClusterMachineDeploymentUpgrades())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/machinedeployments/{machinedeployment_id}/nodes/metrics").
		Handler(r.listExternalClusterMachineDeploymentMetrics())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/machinedeployments/{machinedeployment_id}/nodes/events").
		Handler(r.listExternalClusterMachineDeploymentEvents())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/nodes/{node_id}").
		Handler(r.getExternalClusterNode())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/nodesmetrics").
		Handler(r.listExternalClusterNodesMetrics())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/events").
		Handler(r.listExternalClusterEvents())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/kubeconfig").
		Handler(r.getExternalClusterKubeconfig())

	// Defines a set of HTTP endpoint for ApplicationInstallations that belong to a cluster
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/applicationinstallations").
		Handler(r.listApplicationInstallations())

	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clusters/{cluster_id}/applicationinstallations").
		Handler(r.createApplicationInstallation())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/clusters/{cluster_id}/applicationinstallations/{namespace}/{appinstall_name}").
		Handler(r.deleteApplicationInstallation())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/applicationinstallations/{namespace}/{appinstall_name}").
		Handler(r.getApplicationInstallation())

	mux.Methods(http.MethodPut).
		Path("/projects/{project_id}/clusters/{cluster_id}/applicationinstallations/{namespace}/{appinstall_name}").
		Handler(r.updateApplicationInstallation())

	// Defines a set of HTTP endpoint for ApplicationDefinitions which are available in the KKP installation
	mux.Methods(http.MethodGet).
		Path("/applicationdefinitions").
		Handler(r.listApplicationDefinitions())

	mux.Methods(http.MethodGet).
		Path("/applicationdefinitions/{appdef_name}").
		Handler(r.getApplicationDefinition())

	mux.Methods(http.MethodPost).
		Path("/applicationdefinitions").
		Handler(r.createApplicationDefinition())

	mux.Methods(http.MethodPut).
		Path("/applicationdefinitions/{appdef_name}").
		Handler(r.updateApplicationDefinition())

	mux.Methods(http.MethodPatch).
		Path("/applicationdefinitions/{appdef_name}").
		Handler(r.patchApplicationDefinition())

	mux.Methods(http.MethodDelete).
		Path("/applicationdefinitions/{appdef_name}").
		Handler(r.deleteApplicationDefinition())

	// Defines a set of endpoints for application settings
	mux.Methods(http.MethodGet).
		Path("/applicationsettings").
		Handler(r.getApplicationSettings())

	// Define a set of endpoints for gatekeeper constraint templates
	mux.Methods(http.MethodGet).
		Path("/constrainttemplates").
		Handler(r.listConstraintTemplates())

	mux.Methods(http.MethodGet).
		Path("/constrainttemplates/{ct_name}").
		Handler(r.getConstraintTemplate())

	mux.Methods(http.MethodPost).
		Path("/constrainttemplates").
		Handler(r.createConstraintTemplate())

	mux.Methods(http.MethodPatch).
		Path("/constrainttemplates/{ct_name}").
		Handler(r.patchConstraintTemplate())

	mux.Methods(http.MethodDelete).
		Path("/constrainttemplates/{ct_name}").
		Handler(r.deleteConstraintTemplate())

	// Define a set of endpoints for default constraints
	mux.Methods(http.MethodPost).
		Path("/constraints").
		Handler(r.createDefaultConstraint())

	mux.Methods(http.MethodGet).
		Path("/constraints").
		Handler(r.listDefaultConstraint())

	mux.Methods(http.MethodGet).
		Path("/constraints/{constraint_name}").
		Handler(r.getDefaultConstraint())

	mux.Methods(http.MethodDelete).
		Path("/constraints/{constraint_name}").
		Handler(r.deleteDefaultConstraint())

	mux.Methods(http.MethodPatch).
		Path("/constraints/{constraint_name}").
		Handler(r.patchDefaultConstraint())

	// Define a set of endpoints for gatekeeper constraints
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/constraints").
		Handler(r.listConstraints())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/constraints/{constraint_name}").
		Handler(r.getConstraint())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/clusters/{cluster_id}/constraints/{constraint_name}").
		Handler(r.deleteConstraint())

	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clusters/{cluster_id}/constraints").
		Handler(r.createConstraint())

	mux.Methods(http.MethodPatch).
		Path("/projects/{project_id}/clusters/{cluster_id}/constraints/{constraint_name}").
		Handler(r.patchConstraint())

	// Defines a set of HTTP endpoints for managing gatekeeper config
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/gatekeeper/config").
		Handler(r.getGatekeeperConfig())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/clusters/{cluster_id}/gatekeeper/config").
		Handler(r.deleteGatekeeperConfig())

	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clusters/{cluster_id}/gatekeeper/config").
		Handler(r.createGatekeeperConfig())

	mux.Methods(http.MethodPatch).
		Path("/projects/{project_id}/clusters/{cluster_id}/gatekeeper/config").
		Handler(r.patchGatekeeperConfig())

	// Defines a set of HTTP endpoints for managing addons
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/installableaddons").
		Handler(r.listInstallableAddons())

	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clusters/{cluster_id}/addons").
		Handler(r.createAddon())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/addons").
		Handler(r.listAddons())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/addons/{addon_id}").
		Handler(r.getAddon())

	mux.Methods(http.MethodPatch).
		Path("/projects/{project_id}/clusters/{cluster_id}/addons/{addon_id}").
		Handler(r.patchAddon())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/clusters/{cluster_id}/addons/{addon_id}").
		Handler(r.deleteAddon())

	// Defines a set of HTTP endpoints for managing alertmanager
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/alertmanager/config").
		Handler(r.getAlertmanager())

	mux.Methods(http.MethodPut).
		Path("/projects/{project_id}/clusters/{cluster_id}/alertmanager/config").
		Handler(r.updateAlertmanager())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/clusters/{cluster_id}/alertmanager/config").
		Handler(r.resetAlertmanager())

	// Defines a set of HTTP endpoints for various cloud providers
	// These endpoints are required to use project-scoped presets as credentials

	// GKE endpoints
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/gke/images").
		Handler(r.listProjectGKEImages())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/gke/zones").
		Handler(r.listProjectGKEZones())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/gke/vmsizes").
		Handler(r.listProjectGKEVMSizes())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/gke/disktypes").
		Handler(r.listProjectGKEDiskTypes())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/gke/versions").
		Handler(r.listProjectGKEVersions())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/gke/validatecredentials").
		Handler(r.validateProjectGKECredentials())

	// GCP endpoints
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/gcp/disktypes").
		Handler(r.listProjectGCPDiskTypes())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/gcp/sizes").
		Handler(r.listProjectGCPVMSizes())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/gcp/{dc}/zones").
		Handler(r.listProjectGCPZones())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/gcp/networks").
		Handler(r.listProjectGCPNetworks())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/gcp/{dc}/subnetworks").
		Handler(r.listProjectGCPSubnetworks())

	// EKS endpoints
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/eks/validatecredentials").
		Handler(r.validateProjectEKSCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/eks/vpcs").
		Handler(r.listProjectEKSVPCs())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/eks/subnets").
		Handler(r.listProjectEKSSubnets())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/eks/securitygroups").
		Handler(r.listProjectEKSSecurityGroups())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/eks/regions").
		Handler(r.listProjectEKSRegions())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/eks/clusterroles").
		Handler(r.listProjectEKSClusterRoles())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/eks/versions").
		Handler(r.listProjectEKSVersions())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/eks/amitypes").
		Handler(r.listProjectEKSAMITypes())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/eks/capacitytypes").
		Handler(r.listProjectEKSCapacityTypes())

	// TODO: implement provider-specific API endpoints and uncomment providers you implement.

	// Kubevirt endpoints
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/kubevirt/instancetypes").
		Handler(r.listProjectKubeVirtInstancetypes())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/kubevirt/preferences").
		Handler(r.listProjectKubeVirtPreferences())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/kubevirt/storageclasses").
		Handler(r.listProjectKubevirtStorageClasses())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/kubevirt/vpcs").
		Handler(r.listProjectKubevirtVPCs())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/kubevirt/subnets").
		Handler(r.listProjectKubevirtSubnets())

	// Azure endpoints
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/azure/sizes").
		Handler(r.listProjectAzureSizes())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/azure/availabilityzones").
		Handler(r.listProjectAzureSKUAvailabilityZones())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/azure/securitygroups").
		Handler(r.listProjectAzureSecurityGroups())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/azure/resourcegroups").
		Handler(r.listProjectAzureResourceGroups())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/azure/routetables").
		Handler(r.listProjectAzureRouteTables())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/azure/subnets").
		Handler(r.listProjectAzureSubnets())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/azure/vnets").
		Handler(r.listProjectAzureVnets())

	// AKS endpoints
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/aks/validatecredentials").
		Handler(r.validateProjectAKSCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/aks/vmsizes").
		Handler(r.listProjectAKSVMSizes())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/aks/resourcegroups").
		Handler(r.listProjectAKSResourceGroups())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/aks/locations").
		Handler(r.listProjectAKSLocations())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/aks/versions").
		Handler(r.listProjectAKSVersions())

	// vSphere endpoints
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/vsphere/networks").
		Handler(r.listProjectVSphereNetworks())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/vsphere/folders").
		Handler(r.listProjectVSphereFolders())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/vsphere/datastores").
		Handler(r.listProjectVSphereDatastores())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/vsphere/datastoreclusters").
		Handler(r.listProjectVSphereDatastoreClusters())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/vsphere/resourcepools").
		Handler(r.listProjectVSphereResourcePools())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/vsphere/vmgroups").
		Handler(r.listProjectVSphereVMGroups())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/vsphere/tagcategories").
		Handler(r.listProjectVSphereTagCategories())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/vsphere/tagcategories/{tag_category}/tags").
		Handler(r.listProjectVSphereTagsForTagCategories())

	// Nutanix endpoints
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/nutanix/{dc}/clusters").
		Handler(r.listProjectNutanixClusters())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/nutanix/{dc}/projects").
		Handler(r.listProjectNutanixProjects())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/nutanix/{dc}/subnets").
		Handler(r.listProjectNutanixSubnets())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/nutanix/{dc}/categories").
		Handler(r.listProjectNutanixCategories())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/nutanix/{dc}/categories/{category}/values").
		Handler(r.listProjectNutanixCategoryValues())

	// VMware Cloud Director endpoints
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/vmwareclouddirector/{dc}/networks").
		Handler(r.listProjectVMwareCloudDirectorNetworks())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/vmwareclouddirector/{dc}/storageprofiles").
		Handler(r.listProjectVMwareCloudDirectorStorageProfiles())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/vmwareclouddirector/{dc}/catalogs").
		Handler(r.listProjectVMwareCloudDirectorCatalogs())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/vmwareclouddirector/{dc}/templates/{catalog_name}").
		Handler(r.listProjectVMwareCloudDirectorTemplates())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/vmwareclouddirector/{dc}/computepolicies").
		Handler(r.listProjectVMwareCloudDirectorComputePolicies())

	// AWS endpoints
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/aws/sizes").
		Handler(r.listProjectAWSSizes())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/aws/{dc}/subnets").
		Handler(r.listProjectAWSSubnets())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/aws/{dc}/vpcs").
		Handler(r.listProjectAWSVPCs())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/aws/{dc}/securitygroups").
		Handler(r.listProjectAWSSecurityGroups())

	// Digitalocean endpoints
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/digitalocean/sizes").
		Handler(r.listProjectDigitaloceanSizes())

	// Openstack endpoints
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/openstack/sizes").
		Handler(r.listProjectOpenstackSizes())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/openstack/tenants").
		Handler(r.listProjectOpenstackTenants())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/openstack/networks").
		Handler(r.listProjectOpenstackNetworks())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/openstack/securitygroups").
		Handler(r.listProjectOpenstackSecurityGroups())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/openstack/subnets").
		Handler(r.listProjectOpenstackSubnets())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/openstack/availabilityzones").
		Handler(r.listProjectOpenstackAvailabilityZones())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/openstack/subnetpools").
		Handler(r.listProjectOpenstackSubnetPools())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/openstack/servergroups").
		Handler(r.listProjectOpenstackServerGroups())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/openstack/images").
		Handler(r.listProjectOpenstackImages())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/openstack/membersubnets").
		Handler(r.listProjectOpenstackMemberSubnets())

	// Hetzner endpoints
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/hetzner/sizes").
		Handler(r.listProjectHetznerSizes())

	// Alibaba endpoints
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/alibaba/instancetypes").
		Handler(r.listProjectAlibabaInstanceTypes())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/alibaba/zones").
		Handler(r.listProjectAlibabaZones())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/alibaba/vswitches").
		Handler(r.listProjectAlibabaVSwitches())

	// Anexia endpoints
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/anexia/vlans").
		Handler(r.listProjectAnexiaVlans())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/anexia/templates").
		Handler(r.listProjectAnexiaTemplates())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/anexia/disk-types").
		Handler(r.listProjectAnexiaDiskTypes())

	// Defines a set of HTTP endpoints for various cloud providers
	// Note that these endpoints don't require credentials as opposed to the ones defined under
	// /providers/* and /projects/{project_id}/providers/*.
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/aws/sizes").
		Handler(r.listAWSSizesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/aws/subnets").
		Handler(r.listAWSSubnetsNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/gcp/disktypes").
		Handler(r.listGCPDiskTypesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/gcp/sizes").
		Handler(r.listGCPSizesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/gcp/zones").
		Handler(r.listGCPZonesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/gcp/networks").
		Handler(r.listGCPNetworksNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/gcp/subnetworks").
		Handler(r.listGCPSubnetworksNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/hetzner/sizes").
		Handler(r.listHetznerSizesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/digitalocean/sizes").
		Handler(r.listDigitaloceanSizesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/openstack/sizes").
		Handler(r.listOpenstackSizesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/openstack/tenants").
		Handler(r.listOpenstackTenantsNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/openstack/networks").
		Handler(r.listOpenstackNetworksNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/openstack/securitygroups").
		Handler(r.listOpenstackSecurityGroupsNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/openstack/servergroups").
		Handler(r.listOpenstackServerGroupsNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/openstack/subnets").
		Handler(r.listOpenstackSubnetsNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/openstack/availabilityzones").
		Handler(r.listOpenstackAvailabilityZonesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/openstack/images").
		Handler(r.listOpenstackImagesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/providers/openstack/subnetpools").
		Handler(r.listOpenstackSubnetPools())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/azure/sizes").
		Handler(r.listAzureSizesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/azure/availabilityzones").
		Handler(r.listAzureAvailabilityZonesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/vsphere/networks").
		Handler(r.listVSphereNetworksNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/vsphere/folders").
		Handler(r.listVSphereFoldersNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/vsphere/tagcategories").
		Handler(r.listVSphereTagCategoriesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/vsphere/tagcategories/{tag_category}/tags").
		Handler(r.listVSphereTagsForTagCategoryNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/vsphere/vmgroups").
		Handler(r.listVSphereVMGroupsNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/alibaba/instancetypes").
		Handler(r.listAlibabaInstanceTypesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/alibaba/zones").
		Handler(r.listAlibabaZonesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/alibaba/vswitches").
		Handler(r.listAlibabaVSwitchesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/anexia/vlans").
		Handler(r.listAnexiaVlansNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/anexia/templates").
		Handler(r.listAnexiaTemplatesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/anexia/disk-types").
		Handler(r.listAnexiaDiskTypesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/kubevirt/instancetypes").
		Handler(r.listKubeVirtInstancetypesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/kubevirt/preferences").
		Handler(r.listKubeVirtPreferencesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/kubevirt/storageclasses").
		Handler(r.listKubevirtStorageClassesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/kubevirt/vpcs").
		Handler(r.listKubeVirtVPCsNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/kubevirt/subnets").
		Handler(r.listKubeVirtSubnetsNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/nutanix/subnets").
		Handler(r.listNutanixSubnetsNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/nutanix/categories").
		Handler(r.listNutanixCategoriesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/nutanix/categories/{category}/values").
		Handler(r.listNutanixCategoryValuesNoCredentials())

	// Endpoints for VMware Cloud Director
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/vmwareclouddirector/networks").
		Handler(r.listVMwareCloudDirectorNetworksNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/vmwareclouddirector/storageprofiles").
		Handler(r.listVMwareCloudDirectorStorageProfilesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/vmwareclouddirector/catalogs").
		Handler(r.listVMwareCloudDirectorCatalogsNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/vmwareclouddirector/templates/{catalog_name}").
		Handler(r.listVMwareCloudDirectorTemplatesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/providers/vmwareclouddirector/computepolicies").
		Handler(r.listVMwareCloudDirectorComputePoliciesNoCredentials())

	authflow.
		NewAuthHandler(r.oidcLoginVerifier, r.userProvider, r.kubermaticConfigGetter).
		Install(mux)

	kubernetesdashboard.
		NewLoginHandler(r.settingsProvider).
		Middlewares(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.OIDCProviders(r.clusterProviderGetter, r.oidcIssuerVerifierProviderGetter, r.seedsGetter),
		).
		Options(append(r.defaultServerOptions(), httptransport.ServerErrorEncoder(handlerauth.OIDCCallbackErrorEncoder))...).
		Install(mux)

	kubernetesdashboard.
		NewProxyHandler(r.log, r.settingsProvider, r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter).
		RequestFuncs(
			middleware.TokenExtractor(r.tokenExtractors),
			middleware.SetSeedsGetter(r.seedsGetter)).
		Middlewares(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		).
		Options(r.defaultServerOptions()...).
		Install(mux)

	// Defines a set of HTTP endpoint for interacting with
	// various cloud providers
	mux.Methods(http.MethodGet).
		Path("/providers/azure/securitygroups").
		Handler(r.listAzureSecurityGroups())

	mux.Methods(http.MethodGet).
		Path("/providers/azure/resourcegroups").
		Handler(r.listAzureResourceGroups())

	mux.Methods(http.MethodGet).
		Path("/providers/azure/routetables").
		Handler(r.listAzureRouteTables())

	mux.Methods(http.MethodGet).
		Path("/providers/azure/subnets").
		Handler(r.listAzureSubnets())

	mux.Methods(http.MethodGet).
		Path("/providers/azure/vnets").
		Handler(r.listAzureVnets())

	mux.Methods(http.MethodGet).
		Path("/providers/vsphere/datastores").
		Handler(r.listVSphereDatastores())

	mux.Methods(http.MethodGet).
		Path("/providers/vsphere/datastoreclusters").
		Handler(r.listVSphereDatastoreClusters())

	mux.Methods(http.MethodGet).
		Path("/providers/vsphere/resourcepools").
		Handler(r.listVSphereResourcePools())

	mux.Methods(http.MethodGet).
		Path("/providers/vsphere/vmgroups").
		Handler(r.listVSphereVMGroups())

	mux.Methods(http.MethodGet).
		Path("/providers/nutanix/{dc}/clusters").
		Handler(r.listNutanixClusters())

	mux.Methods(http.MethodGet).
		Path("/providers/nutanix/{dc}/projects").
		Handler(r.listNutanixProjects())

	mux.Methods(http.MethodGet).
		Path("/providers/nutanix/{dc}/subnets").
		Handler(r.listNutanixSubnets())

	mux.Methods(http.MethodGet).
		Path("/providers/nutanix/{dc}/categories").
		Handler(r.listNutanixCategories())

	mux.Methods(http.MethodGet).
		Path("/providers/nutanix/{dc}/categories/{category}/values").
		Handler(r.listNutanixCategoryValues())

	mux.Methods(http.MethodGet).
		Path("/providers/openstack/servergroups").
		Handler(r.listOpenstackServerGroups())

	// Endpoints for VMware Cloud Director
	mux.Methods(http.MethodGet).
		Path("/providers/vmwareclouddirector/{dc}/networks").
		Handler(r.listVMwareCloudDirectorNetworks())

	mux.Methods(http.MethodGet).
		Path("/providers/vmwareclouddirector/{dc}/storageprofiles").
		Handler(r.listVMwareCloudDirectorStorageProfiles())

	mux.Methods(http.MethodGet).
		Path("/providers/vmwareclouddirector/{dc}/catalogs").
		Handler(r.listVMwareCloudDirectorCatalogs())

	mux.Methods(http.MethodGet).
		Path("/providers/vmwareclouddirector/{dc}/templates/{catalog_name}").
		Handler(r.listVMwareCloudDirectorTemplates())

	// Define a set of endpoints for preset management
	mux.Methods(http.MethodGet).
		Path("/presets").
		Handler(r.listPresets())

	mux.Methods(http.MethodDelete).
		Path("/presets/{preset_name}").
		Handler(r.deletePreset())

	mux.Methods(http.MethodGet).
		Path("/presets/{preset_name}/stats").
		Handler(r.getPresetStats())

	mux.Methods(http.MethodGet).
		Path("/presets/{preset_name}/linkages").
		Handler(r.getPresetLinkages())

	mux.Methods(http.MethodPut).
		Path("/presets/{preset_name}/status").
		Handler(r.updatePresetStatus())

	mux.Methods(http.MethodDelete).
		Path("/presets/{preset_name}/provider/{provider_name}").
		Handler(r.deletePresetProvider())

	mux.Methods(http.MethodGet).
		Path("/providers/{provider_name}/presets").
		Handler(r.listProviderPresets())

	mux.Methods(http.MethodPost).
		Path("/providers/{provider_name}/presets").
		Handler(r.createPreset())

	mux.Methods(http.MethodPut).
		Path("/providers/{provider_name}/presets").
		Handler(r.updatePreset())

	mux.Methods(http.MethodDelete).
		Path("/providers/{provider_name}/presets/{preset_name}").
		Handler(r.deleteProviderPreset())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/presets").
		Handler(r.listProjectPresets())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/providers/{provider_name}/presets").
		Handler(r.listProjectProviderPresets())

	mux.Methods(http.MethodGet).
		Path("/seeds/{seed_name}/settings").
		Handler(r.getSeedSettings())

	// Define an endpoint to retrieve the Kubernetes versions supported by the given provider
	mux.Methods(http.MethodGet).
		Path("/providers/{provider_name}/versions").
		Handler(r.listVersionsByProvider())

	// Define a set of endpoints for cluster templates management
	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clustertemplates").
		Handler(r.createClusterTemplate())
	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clustertemplates/import").
		Handler(r.importClusterTemplate())
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clustertemplates").
		Handler(r.listClusterTemplates())
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clustertemplates/{template_id}").
		Handler(r.getClusterTemplate())
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clustertemplates/{template_id}/export").
		Handler(r.exportClusterTemplate())
	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/clustertemplates/{template_id}").
		Handler(r.deleteClusterTemplate())
	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clustertemplates/{template_id}/instances").
		Handler(r.createClusterTemplateInstance())
	mux.Methods(http.MethodPut).
		Path("/projects/{project_id}/clustertemplates/{template_id}").
		Handler(r.updateClusterTemplate())
	// Defines a set of HTTP endpoints for managing rule groups
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/rulegroups/{rulegroup_id}").
		Handler(r.getRuleGroup())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/rulegroups").
		Handler(r.listRuleGroups())

	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clusters/{cluster_id}/rulegroups").
		Handler(r.createRuleGroup())

	mux.Methods(http.MethodPut).
		Path("/projects/{project_id}/clusters/{cluster_id}/rulegroups/{rulegroup_id}").
		Handler(r.updateRuleGroup())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/clusters/{cluster_id}/rulegroups/{rulegroup_id}").
		Handler(r.deleteRuleGroup())

	// Defines a set of HTTP endpoints for managing allowed registries
	mux.Methods(http.MethodPost).
		Path("/allowedregistries").
		Handler(r.createAllowedRegistry())

	mux.Methods(http.MethodGet).
		Path("/allowedregistries").
		Handler(r.listAllowedRegistries())

	mux.Methods(http.MethodGet).
		Path("/allowedregistries/{allowed_registry}").
		Handler(r.getAllowedRegistry())

	mux.Methods(http.MethodDelete).
		Path("/allowedregistries/{allowed_registry}").
		Handler(r.deleteAllowedRegistry())

	mux.Methods(http.MethodPatch).
		Path("/allowedregistries/{allowed_registry}").
		Handler(r.patchAllowedRegistry())

	// Defines a set of HTTP endpoints for creating backup storage location
	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clusters/{cluster_id}/backupstoragelocation").
		Handler(r.createBackupStorageLocation())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/backupstoragelocation/{bsl_name}").
		Handler(r.getBackupStorageLocation())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/backupstoragelocation").
		Handler(r.listBackupStorageLocation())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/clusters/{cluster_id}/backupstoragelocation/{bsl_name}").
		Handler(r.deleteBackupStorageLocation())

	// Defines a set of HTTP endpoints for managing cluster backup configs
	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clusters/{cluster_id}/clusterbackup").
		Handler(r.createClusterBackup())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/clusterbackup").
		Handler(r.listClusterBackup())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/clusterbackup/{clusterBackup}").
		Handler(r.getClusterBackup())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/clusters/{cluster_id}/clusterbackup/{clusterBackup}").
		Handler(r.deleteClusterBackup())

	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clusters/{cluster_id}/clusterbackup/{cluster_backup}/downloadurl").
		Handler(r.clusterBackupDownloadURL())

	// Defines a set of HTTP endpoints for managing cluster restore configs
	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clusters/{cluster_id}/clusterrestore").
		Handler(r.createClusterRestore())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/clusterrestore").
		Handler(r.listClusterRestore())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/clusterrestore/{clusterrestore}").
		Handler(r.getClusterRestore())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/clusters/{cluster_id}/clusterrestore/{clusterrestore}").
		Handler(r.deleteClusterRestore())

	// Defines a set of HTTP endpoints for managing cluster schedules
	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clusters/{cluster_id}/clusterbackupschedule").
		Handler(r.createClusterBackupSchedule())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/clusterbackupschedule").
		Handler(r.listClusterBackupSchedule())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/clusterbackupschedule/{clusterBackupSchedule}").
		Handler(r.getClusterBackupSchedule())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/clusters/{cluster_id}/clusterbackupschedule/{clusterBackupSchedule}").
		Handler(r.deleteClusterBackupSchedule())

	// Defines a set of HTTP endpoints for managing cluster backup storage locations
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusterbackupstoragelocation").
		Handler(r.listProjectCBSL())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusterbackupstoragelocation/{cbsl_name}").
		Handler(r.getCBSL())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusterbackupstoragelocation/{cbsl_name}/bucketobjects").
		Handler(r.listCBSLBucketObjects())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusterbackupstoragelocation/{cbsl_name}/credentials").
		Handler(r.getCBSLCredentials())

	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clusterbackupstoragelocation").
		Handler(r.createCBSL())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/clusterbackupstoragelocation/{cbsl_name}").
		Handler(r.deleteCBSL())

	mux.Methods(http.MethodPatch).
		Path("/projects/{project_id}/clusterbackupstoragelocation/{cbsl_name}").
		Handler(r.patchCBSL())

	// Defines a set of HTTP endpoints for managing etcd backup configs
	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clusters/{cluster_id}/etcdbackupconfigs").
		Handler(r.createEtcdBackupConfig())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/etcdbackupconfigs/{ebc_id}").
		Handler(r.getEtcdBackupConfig())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/etcdbackupconfigs").
		Handler(r.listEtcdBackupConfig())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/clusters/{cluster_id}/etcdbackupconfigs/{ebc_id}").
		Handler(r.deleteEtcdBackupConfig())

	mux.Methods(http.MethodPatch).
		Path("/projects/{project_id}/clusters/{cluster_id}/etcdbackupconfigs/{ebc_id}").
		Handler(r.patchEtcdBackupConfig())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/etcdbackupconfigs").
		Handler(r.listProjectEtcdBackupConfig())

	// Defines a set of HTTP endpoints for managing etcd backup restores
	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clusters/{cluster_id}/etcdrestores").
		Handler(r.createEtcdRestore())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/etcdrestores/{er_name}").
		Handler(r.getEtcdRestore())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/etcdrestores").
		Handler(r.listEtcdRestore())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/clusters/{cluster_id}/etcdrestores/{er_name}").
		Handler(r.deleteEtcdRestore())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/etcdrestores").
		Handler(r.listProjectEtcdRestore())

	// Defines a set of HTTP endpoints for managing etcd backup restores
	mux.Methods(http.MethodPut).
		Path("/seeds/{seed_name}/backupcredentials").
		Handler(r.createOrUpdateBackupCredentials())

	// Defines a set of HTTP endpoints for managing MLA admin setting
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/mlaadminsetting").
		Handler(r.getMLAAdminSetting())

	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clusters/{cluster_id}/mlaadminsetting").
		Handler(r.createMLAAdminSetting())

	mux.Methods(http.MethodPut).
		Path("/projects/{project_id}/clusters/{cluster_id}/mlaadminsetting").
		Handler(r.updateMLAAdminSetting())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/clusters/{cluster_id}/mlaadminsetting").
		Handler(r.deleteMLAAdminSetting())

	// Defines a set of HTTP endpoints for managing users
	mux.Methods(http.MethodGet).
		Path("/users").
		Handler(r.listUser())

	// Defines a set of HTTP endpoints for managing rule groups for admins
	mux.Methods(http.MethodGet).
		Path("/seeds/{seed_name}/rulegroups/{rulegroup_id}").
		Handler(r.getAdminRuleGroup())

	mux.Methods(http.MethodGet).
		Path("/seeds/{seed_name}/rulegroups").
		Handler(r.listAdminRuleGroups())

	mux.Methods(http.MethodPost).
		Path("/seeds/{seed_name}/rulegroups").
		Handler(r.createAdminRuleGroup())

	mux.Methods(http.MethodPut).
		Path("/seeds/{seed_name}/rulegroups/{rulegroup_id}").
		Handler(r.updateAdminRuleGroup())

	mux.Methods(http.MethodDelete).
		Path("/seeds/{seed_name}/rulegroups/{rulegroup_id}").
		Handler(r.deleteAdminRuleGroup())

	// Defines a set of HTTP endpoints for various cloud providers
	// Note that these endpoints don't require credentials as opposed to the ones defined under /providers/*
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/providers/aks/versions").
		Handler(r.listAKSNodeVersionsNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/providers/aks/vmsizes").
		Handler(r.listAKSVMSizesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/providers/gke/images").
		Handler(r.listGKEClusterImages())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/providers/gke/zones").
		Handler(r.listGKEClusterZones())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/providers/gke/sizes").
		Handler(r.listGKEClusterSizes())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/providers/gke/disktypes").
		Handler(r.listGKEClusterDiskTypes())

	// Define an endpoint for getting seed backup destination names for a cluster
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/backupdestinations").
		Handler(r.getBackupDestinationNames())

	// Defines endpoints for CNI versions
	mux.Methods(http.MethodGet).
		Path("/cni/{cni_plugin_type}/versions").
		Handler(r.listVersionsByCNIPlugin())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/cniversions").
		Handler(r.listCNIPluginVersionsForCluster())

	// Defines a set of HTTP endpoints for various cloud providers
	// Note that these endpoints don't require credentials as opposed to the ones defined under /providers/*
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/providers/eks/instancetypes").
		Handler(r.listEKSInstanceTypesNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/providers/eks/subnets").
		Handler(r.listEKSSubnetsNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/providers/eks/vpcs").
		Handler(r.listEKSVPCsNoCredentials())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/kubernetes/clusters/{cluster_id}/providers/eks/noderoles").
		Handler(r.listEKSNodeRolesNoCredentials())

	// Defines an endpoint to retrieve the cluster networking defaults for the given provider and CNI.
	mux.Methods(http.MethodGet).
		Path("/providers/{provider_name}/dc/{dc}/networkdefaults").
		Handler(r.getNetworkDefaults())

	// Defines an endpoint to retrieve the default cluster spec for a given provider and datacenter.
	mux.Methods(http.MethodGet).
		Path("/providers/{provider_name}/dc/{dc}/defaultcluster").
		Handler(r.getDefaultCluster())

	// Defines endpoints to interact with resource quotas
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/quota").
		Handler(r.getProjectQuota())

	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/quotacalculation").
		Handler(r.calculateProjectResourceQuotaUpdate())

	mux.Methods(http.MethodGet).
		Path("/quotas/{quota_name}").
		Handler(r.getResourceQuota())

	mux.Methods(http.MethodGet).
		Path("/quotas").
		Handler(r.listResourceQuotas())

	mux.Methods(http.MethodPost).
		Path("/quotas").
		Handler(r.createResourceQuota())

	mux.Methods(http.MethodPut).
		Path("/quotas/{quota_name}").
		Handler(r.putResourceQuota())

	mux.Methods(http.MethodDelete).
		Path("/quotas/{quota_name}").
		Handler(r.deleteResourceQuota())

	// Defines endpoints to interact with group project bindings
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/groupbindings").
		Handler(r.listGroupProjectBindings())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/groupbindings/{binding_name}").
		Handler(r.getGroupProjectBinding())

	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/groupbindings").
		Handler(r.createGroupProjectBinding())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/groupbindings/{binding_name}").
		Handler(r.deleteGroupProjectBinding())

	mux.Methods(http.MethodPatch).
		Path("/projects/{project_id}/groupbindings/{binding_name}").
		Handler(r.patchGroupProjectBinding())

	// Defines endpoints to manage IPAM pools
	mux.Methods(http.MethodGet).
		Path("/seeds/{seed_name}/ipampools").
		Handler(r.listIPAMPools())

	mux.Methods(http.MethodGet).
		Path("/seeds/{seed_name}/ipampools/{ipampool_name}").
		Handler(r.getIPAMPool())

	mux.Methods(http.MethodPost).
		Path("/seeds/{seed_name}/ipampools").
		Handler(r.createIPAMPool())

	mux.Methods(http.MethodPatch).
		Path("/seeds/{seed_name}/ipampools/{ipampool_name}").
		Handler(r.patchIPAMPool())

	mux.Methods(http.MethodDelete).
		Path("/seeds/{seed_name}/ipampools/{ipampool_name}").
		Handler(r.deleteIPAMPool())

	// Define endpoints to manage operating system profiles.
	mux.Methods(http.MethodGet).
		Path("/seeds/{seed_name}/operatingsystemprofiles").
		Handler(r.listOperatingSystemProfiles())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/operatingsystemprofiles").
		Handler(r.listOperatingSystemProfilesForCluster())

	// Define endpoints to manage cluster service accounts
	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/serviceaccount").
		Handler(r.listClusterServiceAccount())

	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clusters/{cluster_id}/serviceaccount").
		Handler(r.createClusterServiceAccount())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/serviceaccount/{namespace}/{service_account_id}/permissions").
		Handler(r.getClusterServiceAccountPermissions())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/serviceaccount/{namespace}/{service_account_id}/kubeconfig").
		Handler(r.getClusterServiceAccountKubeconfig())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/clusters/{cluster_id}/serviceaccount/{namespace}/{service_account_id}").
		Handler(r.deleteClusterServiceAccount())

	mux.Methods(http.MethodGet).
		Path("/seeds/{seed_name}/overview").
		Handler(r.getSeedOverview())

	mux.Methods(http.MethodGet).
		Path("/seeds/status").
		Handler(r.listSeedStatus())

	// Define endpoints to manage kyverno policies
	mux.Methods(http.MethodGet).
		Path("/policytemplates").
		Handler(r.listKyvernoPolicyTemplates())

	mux.Methods(http.MethodPost).
		Path("/policytemplates").
		Handler(r.createKyvernoPolicyTemplate())

	mux.Methods(http.MethodGet).
		Path("/policytemplates/{template_name}").
		Handler(r.getKyvernoPolicyTemplate())

	mux.Methods(http.MethodPatch).
		Path("/policytemplates/{template_name}").
		Handler(r.patchKyvernoPolicyTemplate())

	mux.Methods(http.MethodDelete).
		Path("/policytemplates/{template_name}").
		Handler(r.deleteKyvernoPolicyTemplate())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/policybindings").
		Handler(r.listKyvernoPolicyBindings())

	mux.Methods(http.MethodGet).
		Path("/projects/{project_id}/clusters/{cluster_id}/policybindings/{binding_name}").
		Handler(r.getKyvernoPolicyBinding())

	mux.Methods(http.MethodPost).
		Path("/projects/{project_id}/clusters/{cluster_id}/policybindings").
		Handler(r.createKyvernoPolicyBinding())

	mux.Methods(http.MethodPatch).
		Path("/projects/{project_id}/clusters/{cluster_id}/policybindings/{binding_name}").
		Handler(r.patchKyvernoPolicyBinding())

	mux.Methods(http.MethodDelete).
		Path("/projects/{project_id}/clusters/{cluster_id}/policybindings/{binding_name}").
		Handler(r.deleteKyvernoPolicyBinding())
}

// swagger:route GET /api/v2/projects/{project_id}/providers/aws/sizes project listProjectAWSSizes
//
// Lists available AWS sizes
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AWSSizeList
func (r Routing) listProjectAWSSizes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.ListProjectAWSSizes(r.userInfoGetter, r.settingsProvider, r.seedsGetter)),
		provider.DecodeProjectAWSSizesReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/aws/{dc}/subnets project listProjectAWSSubnets
//
// Lists available AWS subnets
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AWSSubnetList
func (r Routing) listProjectAWSSubnets() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.ListProjectAWSSubnets(r.userInfoGetter, r.seedsGetter, r.presetProvider)),
		provider.DecodeProjectAWSDCReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/aws/{dc}/vpcs project listProjectAWSVPCs
//
// Lists available AWS VPCs
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AWSVPCList
func (r Routing) listProjectAWSVPCs() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.ListProjectAWSVPCs(r.userInfoGetter, r.seedsGetter, r.presetProvider)),
		provider.DecodeProjectAWSDCReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/aws/{dc}/securitygroups project listProjectAWSSecurityGroups
//
// Lists available AWS security groups
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AWSSecurityGroupList
func (r Routing) listProjectAWSSecurityGroups() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.ListProjectAWSSecurityGroups(r.userInfoGetter, r.seedsGetter, r.presetProvider)),
		provider.DecodeProjectAWSDCReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/gcp/disktypes project listProjectGCPDiskTypes
//
//	List disktypes for a given project
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GCPDiskTypeList
func (r Routing) listProjectGCPDiskTypes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.ListProjectGCPDiskTypes(r.presetProvider, r.userInfoGetter)),
		provider.DecodeProjectGCPDisktypes,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/gcp/{dc}/subnetworks gcp listProjectGCPSubnetworks
//
// Lists available GCP subnetworks
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GCPSubnetworkList
func (r Routing) listProjectGCPSubnetworks() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.ListProjectGCPSubnetworks(r.presetProvider, r.userInfoGetter, r.seedsGetter)),
		provider.DecodeProjectGCPSubnetworks,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/gcp/networks gcp listProjectGCPNetworks
//
// Lists available GCP networks
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GCPNetworkList
func (r Routing) listProjectGCPNetworks() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.ListProjectGCPNetworks(r.presetProvider, r.userInfoGetter)),
		provider.DecodeProjectGCPCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/gcp/{dc}/zones gke listProjectGCPZones
//
// Lists GCP zones.
//
//	Produces
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GCPZoneList
func (r Routing) listProjectGCPZones() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.ListProjectGCPZones(r.presetProvider, r.userInfoGetter, r.seedsGetter)),
		provider.DecodeProjectGCPZones,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/gcp/vmsizes gke listProjectGCPVMSizes
//
// Lists GCP VM sizes.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GCPMachineSizeList
func (r Routing) listProjectGCPVMSizes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.ListProjectGCPVMSizes(r.presetProvider, r.userInfoGetter, r.settingsProvider, r.seedsGetter)),
		provider.DecodeProjectGCPVMSizes,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/clusters project createClusterV2
//
//	Creates a cluster for the given project.
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  201: Cluster
//	  401: empty
//	  403: empty
func (r Routing) createCluster() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.CreateEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter,
			r.presetProvider, r.exposeStrategy, r.userInfoGetter, r.settingsProvider, r.caBundle, r.kubermaticConfigGetter, r.features)),
		cluster.DecodeCreateReq,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters project listClustersV2
//
//	Lists clusters for the specified project. If query parameter `show_dm_count` is set to `true` then the endpoint will also return the number of machine deployments of each cluster.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: ProjectClusterList
//	  401: empty
//	  403: empty
func (r Routing) listClusters() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(cluster.ListEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.clusterProviderGetter, r.userInfoGetter, r.kubermaticConfigGetter)),
		cluster.DecodeListClustersReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id} project getClusterV2
//
//	Gets the cluster with the given name
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: Cluster
//	  401: empty
//	  403: empty
func (r Routing) getCluster() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.GetEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter, r.kubermaticConfigGetter)),
		cluster.DecodeGetClusterReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// Delete the cluster
// swagger:route DELETE /api/v2/projects/{project_id}/clusters/{cluster_id} project deleteClusterV2
//
//	Deletes the specified cluster
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  401: empty
//	  403: empty
func (r Routing) deleteCluster() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.DeleteEndpoint(r.sshKeyProvider, r.privilegedSSHKeyProvider, r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		cluster.DecodeDeleteReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PATCH /api/v2/projects/{project_id}/clusters/{cluster_id} project patchClusterV2
//
//	Patches the given cluster using JSON Merge Patch method (https://tools.ietf.org/html/rfc7396).
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: Cluster
//	  401: empty
//	  403: empty
func (r Routing) patchCluster() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.PatchEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter, r.caBundle, r.kubermaticConfigGetter, r.features, r.settingsProvider)),
		cluster.DecodePatchReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// getClusterEvents returns events related to the cluster.
// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/events project getClusterEventsV2
//
//	Gets the events related to the specified cluster.
//
//	Produces:
//	- application/yaml
//
//	Responses:
//	  default: errorResponse
//	  200: []Event
//	  401: empty
//	  403: empty
func (r Routing) getClusterEvents() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.GetClusterEventsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		cluster.DecodeGetClusterEvents,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/health project getClusterHealthV2
//
//	Returns the cluster's component health status
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: ClusterHealth
//	  401: empty
//	  403: empty
func (r Routing) getClusterHealth() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.HealthEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		cluster.DecodeGetClusterReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// getClusterKubeconfig returns the kubeconfig for the cluster.
// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/kubeconfig project getClusterKubeconfigV2
//
//	Gets the kubeconfig for the specified cluster.
//
//	Produces:
//	- application/octet-stream
//	- text/html
//
//	Responses:
//	  default: errorResponse
//	  200: Kubeconfig
//	  401: empty
//	  403: empty
func (r Routing) getClusterKubeconfig() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.GetAdminKubeconfigEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter, r.settingsProvider)),
		cluster.DecodeGetClusterReq,
		cluster.EncodeKubeconfig,
		append(r.defaultServerOptions(), httptransport.ServerErrorEncoder(handlerauth.OIDCCallbackErrorEncoder))...,
	)
}

// getOidcClusterKubeconfig returns the oidc kubeconfig for the cluster.
// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/oidckubeconfig project getOidcClusterKubeconfigV2
//
//	Gets the kubeconfig for the specified cluster with oidc authentication.
//
//	Produces:
//	- application/octet-stream
//
//	Responses:
//	  default: errorResponse
//	  200: Kubeconfig
//	  401: empty
//	  403: empty
func (r Routing) getOidcClusterKubeconfig() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.GetOidcKubeconfigEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		cluster.DecodeGetClusterReq,
		cluster.EncodeKubeconfig,
		r.defaultServerOptions()...,
	)
}

// getClusterOidc returns the OIDC spec for the user cluster.
// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/oidc project getClusterOidc
//
//	Gets the OIDC params for the specified cluster with OIDC authentication.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: OIDCSpec
//	  401: empty
//	  403: empty
func (r Routing) getClusterOidc() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.GetClusterOidcEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		cluster.DecodeGetClusterReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/metrics project getClusterMetricsV2
//
//	Gets cluster metrics
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: ClusterMetrics
//	   401: empty
//	   403: empty
func (r Routing) getClusterMetrics() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.GetMetricsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		cluster.DecodeGetClusterReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/namespaces project listNamespaceV2
//
//	Lists all namespaces in the cluster
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []Namespace
//	  401: empty
//	  403: empty
func (r Routing) listNamespace() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.ListNamespaceEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		cluster.DecodeGetClusterReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/upgrades project getClusterUpgradesV2
//
//	Gets possible cluster upgrades
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: []MasterVersion
//	   401: empty
//	   403: empty
func (r Routing) getClusterUpgrades() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.GetUpgradesEndpoint(r.kubermaticConfigGetter, r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		cluster.DecodeGetClusterReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PUT /api/v2/projects/{project_id}/clusters/{cluster_id}/nodes/upgrades project upgradeClusterNodeDeploymentsV2
//
//	Upgrades node deployments in a cluster
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: empty
//	   401: empty
//	   403: empty
func (r Routing) upgradeClusterNodeDeployments() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.UpgradeNodeDeploymentsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		cluster.DecodeUpgradeNodeDeploymentsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PUT /api/v2/projects/{project_id}/clusters/{cluster_id}/sshkeys/{key_id} project assignSSHKeyToClusterV2
//
//	Assigns an existing ssh key to the given cluster
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  201: SSHKey
//	  401: empty
//	  403: empty
func (r Routing) assignSSHKeyToCluster() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.AssignSSHKeyEndpoint(r.sshKeyProvider, r.privilegedSSHKeyProvider, r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		cluster.DecodeAssignSSHKeyReq,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/projects/{project_id}/clusters/{cluster_id}/sshkeys/{key_id} project detachSSHKeyFromClusterV2
//
//	Unassignes an ssh key from the given cluster
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  401: empty
//	  403: empty
func (r Routing) detachSSHKeyFromCluster() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.DetachSSHKeyEndpoint(r.sshKeyProvider, r.privilegedSSHKeyProvider, r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		cluster.DecodeAssignSSHKeyReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/sshkeys project listSSHKeysAssignedToClusterV2
//
//	Lists ssh keys that are assigned to the cluster
//	The returned collection is sorted by creation timestamp.
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []SSHKey
//	  401: empty
//	  403: empty
func (r Routing) listSSHKeysAssignedToCluster() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.ListSSHKeysEndpoint(r.sshKeyProvider, r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		cluster.DecodeListSSHKeysReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/kubernetes/clusters project createExternalCluster
//
//	Creates an external cluster for the given project.
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  201: ExternalCluster
//	  401: empty
//	  403: empty
func (r Routing) createExternalCluster() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.CreateEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider, r.settingsProvider, r.presetProvider)),
		externalcluster.DecodeCreateReq,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

// Delete the external cluster
// swagger:route DELETE /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id} project deleteExternalCluster
//
//	Deletes the specified external cluster
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  401: empty
//	  403: empty
func (r Routing) deleteExternalCluster() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.DeleteEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider, r.settingsProvider)),
		externalcluster.DecodeDeleteReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters project listExternalClusters
//
//	Lists external clusters for the specified project.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []ExternalCluster
//	  401: empty
//	  403: empty
func (r Routing) listExternalClusters() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider, r.settingsProvider)),
		externalcluster.DecodeListReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id} project getExternalCluster
//
//	Gets an external cluster for the given project.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: ExternalCluster
//	  401: empty
//	  403: empty
func (r Routing) getExternalCluster() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.GetEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider, r.settingsProvider)),
		externalcluster.DecodeGetReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PATCH /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id} project patchExternalCluster
//
//	Patches the given cluster using JSON Merge Patch method (https://tools.ietf.org/html/rfc7396).
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: ExternalCluster
//	  401: empty
//	  403: empty
func (r Routing) patchExternalCluster() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.PatchEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider, r.settingsProvider)),
		externalcluster.DecodePatchReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PUT /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id} project updateExternalCluster
//
//	Updates an external cluster for the given project.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: ExternalCluster
//	  401: empty
//	  403: empty
func (r Routing) updateExternalCluster() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.UpdateEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider, r.settingsProvider)),
		externalcluster.DecodeUpdateReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/upgrades project getExternalClusterUpgrades
//
//	Gets an external cluster upgrades.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []MasterVersion
//	  401: empty
//	  403: empty
func (r Routing) getExternalClusterUpgrades() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.GetUpgradesEndpoint(r.kubermaticConfigGetter, r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider, r.settingsProvider)),
		externalcluster.DecodeGetReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/machinedeployments project listExternalClusterMachineDeployments
//
//	Gets an external cluster machine deployments.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []ExternalClusterMachineDeployment
//	  401: empty
//	  403: empty
func (r Routing) listExternalClusterMachineDeployments() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListMachineDeploymentEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider)),
		externalcluster.DecodeListMachineDeploymentReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/machinedeployments project createExternalClusterMachineDeployment
//
//	Create an external cluster machine deployments.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: ExternalClusterMachineDeployment
//	  401: empty
//	  403: empty
func (r Routing) createExternalClusterMachineDeployment() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.CreateMachineDeploymentEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider)),
		externalcluster.DecodeCreateMachineDeploymentReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/machinedeployments/{machinedeployment_id} project deleteExternalClusterMachineDeployment
//
//	Delete an external cluster machine deployment.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  401: empty
//	  403: empty
func (r Routing) deleteExternalClusterMachineDeployment() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.DeleteMachineDeploymentEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider)),
		externalcluster.DecodeGetMachineDeploymentReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/nodes project listExternalClusterNodes
//
//	Gets an external cluster nodes.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []ExternalClusterNode
//	  401: empty
//	  403: empty
func (r Routing) listExternalClusterNodes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListNodesEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider, r.settingsProvider)),
		externalcluster.DecodeListNodesReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/nodes/{node_id} project getExternalClusterNode
//
//	Gets an external cluster node.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: ExternalClusterNode
//	  401: empty
//	  403: empty
func (r Routing) getExternalClusterNode() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.GetNodeEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider, r.settingsProvider)),
		externalcluster.DecodeGetNodeReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/metrics project getExternalClusterMetrics
//
//	Gets cluster metrics
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: ClusterMetrics
//	  401: empty
//	  403: empty
func (r Routing) getExternalClusterMetrics() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.GetMetricsEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider, r.settingsProvider)),
		externalcluster.DecodeGetReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/nodesmetrics project listExternalClusterNodesMetrics
//
//	Gets an external cluster nodes metrics.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []NodeMetric
//	  401: empty
//	  403: empty
func (r Routing) listExternalClusterNodesMetrics() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListNodesMetricsEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider, r.settingsProvider)),
		externalcluster.DecodeListNodesReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/events project listExternalClusterEvents
//
//	Gets an external cluster events.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []Event
//	  401: empty
//	  403: empty
func (r Routing) listExternalClusterEvents() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListEventsEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider, r.settingsProvider)),
		externalcluster.DecodeListEventsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/constrainttemplates constrainttemplates listConstraintTemplates
//
//	List constraint templates.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []ConstraintTemplate
//	  401: empty
//	  403: empty
func (r Routing) listConstraintTemplates() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(constrainttemplate.ListEndpoint(r.constraintTemplateProvider)),
		common.DecodeEmptyReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/constrainttemplates/{ct_name} constrainttemplates getConstraintTemplate
//
//	Get constraint templates specified by name
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: ConstraintTemplate
//	  401: empty
//	  403: empty
func (r Routing) getConstraintTemplate() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(constrainttemplate.GetEndpoint(r.constraintTemplateProvider)),
		constrainttemplate.DecodeConstraintTemplateRequest,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/constrainttemplates constrainttemplates createConstraintTemplate
//
//	Create constraint template
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: ConstraintTemplate
//	  401: empty
//	  403: empty
func (r Routing) createConstraintTemplate() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(constrainttemplate.CreateEndpoint(r.userInfoGetter, r.constraintTemplateProvider)),
		constrainttemplate.DecodeCreateConstraintTemplateRequest,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PATCH /api/v2/constrainttemplates/{ct_name} constrainttemplates patchConstraintTemplate
//
//	Patch a specified constraint template
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: ConstraintTemplate
//	  401: empty
//	  403: empty
func (r Routing) patchConstraintTemplate() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(constrainttemplate.PatchEndpoint(r.userInfoGetter, r.constraintTemplateProvider)),
		constrainttemplate.DecodePatchConstraintTemplateReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/constrainttemplates/{ct_name} constrainttemplates deleteConstraintTemplate
//
//	Deletes the specified cluster
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  401: empty
//	  403: empty
func (r Routing) deleteConstraintTemplate() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(constrainttemplate.DeleteEndpoint(r.userInfoGetter, r.constraintTemplateProvider)),
		constrainttemplate.DecodeConstraintTemplateRequest,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/constraints project listConstraints
//
//	Lists constraints for the specified cluster.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []Constraint
//	  401: empty
//	  403: empty
func (r Routing) listConstraints() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.Constraints(r.clusterProviderGetter, r.constraintProviderGetter, r.seedsGetter),
		)(constraint.ListEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		constraint.DecodeListConstraintsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/constraints/{constraint_name} project getConstraint
//
//	Gets an specified constraint for the given cluster.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: Constraint
//	  401: empty
//	  403: empty
func (r Routing) getConstraint() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.Constraints(r.clusterProviderGetter, r.constraintProviderGetter, r.seedsGetter),
		)(constraint.GetEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		constraint.DecodeConstraintReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/projects/{project_id}/clusters/{cluster_id}/constraints/{constraint_name} project deleteConstraint
//
//	Deletes a specified constraint for the given cluster.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  401: empty
//	  403: empty
func (r Routing) deleteConstraint() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.Constraints(r.clusterProviderGetter, r.constraintProviderGetter, r.seedsGetter),
			middleware.PrivilegedConstraints(r.clusterProviderGetter, r.constraintProviderGetter, r.seedsGetter),
		)(constraint.DeleteEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		constraint.DecodeConstraintReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/clusters/{cluster_id}/constraints project createConstraint
//
//	Creates a given constraint for the specified cluster.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: Constraint
//	  401: empty
//	  403: empty
func (r Routing) createConstraint() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.Constraints(r.clusterProviderGetter, r.constraintProviderGetter, r.seedsGetter),
			middleware.PrivilegedConstraints(r.clusterProviderGetter, r.constraintProviderGetter, r.seedsGetter),
		)(constraint.CreateEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.constraintTemplateProvider)),
		constraint.DecodeCreateConstraintReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/constraints constraint createDefaultConstraint
//
//	Creates default constraint
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: Constraint
//	  401: empty
//	  403: empty
func (r Routing) createDefaultConstraint() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(constraint.CreateDefaultEndpoint(r.userInfoGetter, r.defaultConstraintProvider, r.constraintTemplateProvider)),
		constraint.DecodeCreateDefaultConstraintReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/constraints constraint listDefaultConstraint
//
//	List default constraint.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []Constraint
//	  401: empty
//	  403: empty
func (r Routing) listDefaultConstraint() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(constraint.ListDefaultEndpoint(r.defaultConstraintProvider)),
		common.DecodeEmptyReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/constraints/{constraint_name} constraint getDefaultConstraint
//
//	Gets an specified default constraint
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: Constraint
//	  401: empty
//	  403: empty
func (r Routing) getDefaultConstraint() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(constraint.GetDefaultEndpoint(r.defaultConstraintProvider)),
		constraint.DecodeDefaultConstraintReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/constraints/{constraint_name} constraints deleteDefaultConstraint
//
//	Deletes a specified default constraint.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  401: empty
//	  403: empty
func (r Routing) deleteDefaultConstraint() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(constraint.DeleteDefaultEndpoint(r.userInfoGetter, r.defaultConstraintProvider)),
		constraint.DecodeDefaultConstraintReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PATCH /api/v2/constraints/{constraint_name} constraint patchDefaultConstraint
//
//	Patch a specified default constraint
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: Constraint
//	  401: empty
//	  403: empty
func (r Routing) patchDefaultConstraint() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(constraint.PatchDefaultEndpoint(r.userInfoGetter, r.defaultConstraintProvider, r.constraintTemplateProvider)),
		constraint.DecodePatchDefaultConstraintReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PATCH /api/v2/projects/{project_id}/clusters/{cluster_id}/constraints/{constraint_name} project patchConstraint
//
//	Patches a given constraint for the specified cluster.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: Constraint
//	  401: empty
//	  403: empty
func (r Routing) patchConstraint() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.Constraints(r.clusterProviderGetter, r.constraintProviderGetter, r.seedsGetter),
			middleware.PrivilegedConstraints(r.clusterProviderGetter, r.constraintProviderGetter, r.seedsGetter),
		)(constraint.PatchEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.constraintTemplateProvider)),
		constraint.DecodePatchConstraintReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/gatekeeper/config project getGatekeeperConfig
//
//	Gets the gatekeeper sync config for the specified cluster.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GatekeeperConfig
//	  401: empty
//	  403: empty
func (r Routing) getGatekeeperConfig() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(gatekeeperconfig.GetEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		gatekeeperconfig.DecodeGatkeeperConfigReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/projects/{project_id}/clusters/{cluster_id}/gatekeeper/config project deleteGatekeeperConfig
//
//	Deletes the gatekeeper sync config for the specified cluster.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  401: empty
//	  403: empty
func (r Routing) deleteGatekeeperConfig() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(gatekeeperconfig.DeleteEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		gatekeeperconfig.DecodeGatkeeperConfigReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/clusters/{cluster_id}/gatekeeper/config project createGatekeeperConfig
//
//	Creates a gatekeeper config for the given cluster
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  201: GatekeeperConfig
//	  401: empty
//	  403: empty
func (r Routing) createGatekeeperConfig() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(gatekeeperconfig.CreateEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		gatekeeperconfig.DecodeCreateGatkeeperConfigReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PATCH /api/v2/projects/{project_id}/clusters/{cluster_id}/gatekeeper/config project patchGatekeeperConfig
//
//	Patches the gatekeeper config for the specified cluster.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GatekeeperConfig
//	  401: empty
//	  403: empty
func (r Routing) patchGatekeeperConfig() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(gatekeeperconfig.PatchEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		gatekeeperconfig.DecodePatchGatekeeperConfigReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/clusters/{cluster_id}/machinedeployments project createMachineDeployment
//
//	Creates a machine deployment that will belong to the given cluster
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  201: NodeDeployment
//	  401: empty
//	  403: empty
func (r Routing) createMachineDeployment() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(machine.CreateMachineDeployment(r.sshKeyProvider, r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter, r.settingsProvider)),
		machine.DecodeCreateMachineDeployment,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/projects/{project_id}/clusters/{cluster_id}/machinedeployments/nodes/{node_id} project deleteMachineDeploymentNode
//
//	Deletes the given node that belongs to the machine deployment.
//
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: empty
//	   401: empty
//	   403: empty
func (r Routing) deleteMachineDeploymentNode() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(machine.DeleteMachineDeploymentNode(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		machine.DecodeDeleteMachineDeploymentNode,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/machinedeployments project listMachineDeployments
//
//	Lists machine deployments that belong to the given cluster
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []NodeDeployment
//	  401: empty
//	  403: empty
func (r Routing) listMachineDeployments() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(machine.ListMachineDeployments(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		machine.DecodeListMachineDeployments,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/machinedeployments/{machinedeployment_id} project getMachineDeployment
//
//	Gets a machine deployment that is assigned to the given cluster.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: NodeDeployment
//	  401: empty
//	  403: empty
func (r Routing) getMachineDeployment() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(machine.GetMachineDeployment(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		machine.DecodeGetMachineDeployment,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/machinedeployments/{machinedeployment_id}/joiningscript project getMachineDeploymentJoinScript
//
//	Gets a machine deployment joining script for the edge provider.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: JoiningScript
//	  401: empty
//	  403: empty
func (r Routing) getMachineDeploymentJoinScript() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(machine.GetMachineDeploymentJoiningScript(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		machine.DecodeGetMachineDeployment,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/machinedeployments/{machinedeployment_id}/nodes project listMachineDeploymentNodes
//
//	Lists nodes that belong to the given machine deployment.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []Node
//	  401: empty
//	  403: empty
func (r Routing) listMachineDeploymentNodes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(machine.ListMachineDeploymentNodes(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		machine.DecodeListMachineDeploymentNodes,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/nodes project listNodesForCluster
//
//	This endpoint is used for kubeadm cluster.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []Node
//	  401: empty
//	  403: empty
func (r Routing) listNodesForCluster() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(machine.ListNodesForCluster(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		machine.DecodeListNodesForCluster,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/machinedeployments/{machinedeployment_id}/nodes/metrics metric listMachineDeploymentMetrics
//
//	Lists metrics that belong to the given machine deployment.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []NodeMetric
//	  401: empty
//	  403: empty
func (r Routing) listMachineDeploymentMetrics() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(machine.ListMachineDeploymentMetrics(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		machine.DecodeListMachineDeploymentMetrics,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PATCH /api/v2/projects/{project_id}/clusters/{cluster_id}/machinedeployments/{machinedeployment_id} project patchMachineDeployment
//
//	    Patches a machine deployment that is assigned to the given cluster. Please note that at the moment only
//		   node deployment's spec can be updated by a patch, no other fields can be changed using this endpoint.
//
//	    Consumes:
//	    - application/json
//
//	    Produces:
//	    - application/json
//
//	    Responses:
//	      default: errorResponse
//	      200: NodeDeployment
//	      401: empty
//	      403: empty
func (r Routing) patchMachineDeployment() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(machine.PatchMachineDeployment(r.sshKeyProvider, r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter, r.settingsProvider)),
		machine.DecodePatchMachineDeployment,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/clusters/{cluster_id}/machinedeployments/{machinedeployment_id} project restartMachineDeployment
//
//	Schedules rolling restart of a machine deployment that is assigned to the given cluster.
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: NodeDeployment
//	  401: empty
//	  403: empty
func (r Routing) restartMachineDeployment() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(machine.RestartMachineDeployment(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		machine.DecodeGetMachineDeployment,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/machinedeployments/{machinedeployment_id}/nodes/events project listMachineDeploymentNodesEvents
//
//	Lists machine deployment events. If query parameter `type` is set to `warning` then only warning events are retrieved.
//	If the value is 'normal' then normal events are returned. If the query parameter is missing method returns all events.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []Event
//	  401: empty
//	  403: empty
func (r Routing) listMachineDeploymentNodesEvents() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(machine.ListMachineDeploymentNodesEvents(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		machine.DecodeListNodeDeploymentNodesEvents,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/projects/{project_id}/clusters/{cluster_id}/machinedeployments/{machinedeployment_id} project deleteMachineDeployment
//
//	Deletes the given machine deployment that belongs to the cluster.
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: empty
//	   401: empty
//	   403: empty
func (r Routing) deleteMachineDeployment() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(machine.DeleteMachineDeployment(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		machine.DecodeDeleteMachineDeployment,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/clusterroles project listClusterRoleV2
//
//	Lists all ClusterRoles
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []ClusterRole
//	  401: empty
//	  403: empty
func (r Routing) listClusterRole() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.ListClusterRoleEndpoint(r.userInfoGetter)),
		cluster.DecodeListClusterRoleReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/clusterrolenames project listClusterRoleNamesV2
//
//	Lists all ClusterRoles
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []ClusterRoleName
//	  401: empty
//	  403: empty
func (r Routing) listClusterRoleNames() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.ListClusterRoleNamesEndpoint(r.userInfoGetter)),
		cluster.DecodeListClusterRoleReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/roles project listRoleV2
//
//	Lists all Roles
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []Role
//	  401: empty
//	  403: empty
func (r Routing) listRole() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.ListRoleEndpoint(r.userInfoGetter)),
		cluster.DecodeListClusterRoleReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/rolenames project listRoleNamesV2
//
//	Lists all Role names with namespaces
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []RoleName
//	  401: empty
//	  403: empty
func (r Routing) listRoleNames() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.ListRoleNamesEndpoint(r.userInfoGetter)),
		cluster.DecodeListClusterRoleReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/clusters/{cluster_id}/roles/{namespace}/{role_id}/bindings project bindUserToRoleV2
//
//	Binds user to the role
//
//	 Consumes:
//	 - application/json
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: RoleBinding
//	   401: empty
//	   403: empty
func (r Routing) bindUserToRole() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.BindUserToRoleEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter, r.seedsGetter, r.features, r.oidcIssuerVerifier)),
		cluster.DecodeRoleUserReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/clusters/{cluster_id}/clusterroles/{role_id}/clusterbindings project bindUserToClusterRoleV2
//
//	Binds user to cluster role
//
//	 Consumes:
//	 - application/json
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: ClusterRoleBinding
//	   401: empty
//	   403: empty
func (r Routing) bindUserToClusterRole() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.BindUserToClusterRoleEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter, r.seedsGetter, r.features, r.oidcIssuerVerifier)),
		cluster.DecodeClusterRoleUserReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/projects/{project_id}/clusters/{cluster_id}/roles/{namespace}/{role_id}/bindings project unbindUserFromRoleBindingV2
//
//	Unbinds user from the role binding
//
//	 Consumes:
//	 - application/json
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: RoleBinding
//	   401: empty
//	   403: empty
func (r Routing) unbindUserFromRoleBinding() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.UnbindUserFromRoleBindingEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter, r.seedsGetter, r.features, r.oidcIssuerVerifier)),
		cluster.DecodeRoleUserReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/projects/{project_id}/clusters/{cluster_id}/clusterroles/{role_id}/clusterbindings project unbindUserFromClusterRoleBindingV2
//
//	Unbinds user from cluster role binding
//
//	 Consumes:
//	 - application/json
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: ClusterRoleBinding
//	   401: empty
//	   403: empty
func (r Routing) unbindUserFromClusterRoleBinding() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.UnbindUserFromClusterRoleBindingEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter, r.seedsGetter, r.features, r.oidcIssuerVerifier)),
		cluster.DecodeClusterRoleUserReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/clusterbindings project listClusterRoleBindingV2
//
//	List cluster role binding
//
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: []ClusterRoleBinding
//	   401: empty
//	   403: empty
func (r Routing) listClusterRoleBinding() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.ListClusterRoleBindingEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		cluster.DecodeListBindingReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/bindings project listRoleBindingV2
//
//	List role binding
//
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: []RoleBinding
//	   401: empty
//	   403: empty
func (r Routing) listRoleBinding() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.ListRoleBindingEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		cluster.DecodeListBindingReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/installableaddons addon listInstallableAddonsV2
//
//	Lists names of addons that can be installed inside the user cluster
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AccessibleAddons
//	  401: empty
//	  403: empty
func (r Routing) listInstallableAddons() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.Addons(r.clusterProviderGetter, r.addonProviderGetter, r.seedsGetter),
			middleware.PrivilegedAddons(r.clusterProviderGetter, r.addonProviderGetter, r.seedsGetter),
		)(addon.ListInstallableAddonEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter, r.kubermaticConfigGetter)),
		addon.DecodeListAddons,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/clusters/{cluster_id}/addons addon createAddonV2
//
//	Creates an addon that will belong to the given cluster
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  201: Addon
//	  401: empty
//	  403: empty
func (r Routing) createAddon() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.Addons(r.clusterProviderGetter, r.addonProviderGetter, r.seedsGetter),
			middleware.PrivilegedAddons(r.clusterProviderGetter, r.addonProviderGetter, r.seedsGetter),
		)(addon.CreateAddonEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		addon.DecodeCreateAddon,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/addons addon listAddonsV2
//
//	Lists addons that belong to the given cluster
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []Addon
//	  401: empty
//	  403: empty
func (r Routing) listAddons() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.Addons(r.clusterProviderGetter, r.addonProviderGetter, r.seedsGetter),
			middleware.PrivilegedAddons(r.clusterProviderGetter, r.addonProviderGetter, r.seedsGetter),
		)(addon.ListAddonEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		addon.DecodeListAddons,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/addons/{addon_id} addon getAddonV2
//
//	Gets an addon that is assigned to the given cluster.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: Addon
//	  401: empty
//	  403: empty
func (r Routing) getAddon() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.Addons(r.clusterProviderGetter, r.addonProviderGetter, r.seedsGetter),
			middleware.PrivilegedAddons(r.clusterProviderGetter, r.addonProviderGetter, r.seedsGetter),
		)(addon.GetAddonEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		addon.DecodeGetAddon,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PATCH /api/v2/projects/{project_id}/clusters/{cluster_id}/addons/{addon_id} addon patchAddonV2
//
//	Patches an addon that is assigned to the given cluster.
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: Addon
//	  401: empty
//	  403: empty
func (r Routing) patchAddon() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.Addons(r.clusterProviderGetter, r.addonProviderGetter, r.seedsGetter),
			middleware.PrivilegedAddons(r.clusterProviderGetter, r.addonProviderGetter, r.seedsGetter),
		)(addon.PatchAddonEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		addon.DecodePatchAddon,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/projects/{project_id}/clusters/{cluster_id}/addons/{addon_id} addon deleteAddonV2
//
//	Deletes the given addon that belongs to the cluster.
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: empty
//	   401: empty
//	   403: empty
func (r Routing) deleteAddon() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.Addons(r.clusterProviderGetter, r.addonProviderGetter, r.seedsGetter),
			middleware.PrivilegedAddons(r.clusterProviderGetter, r.addonProviderGetter, r.seedsGetter),
		)(addon.DeleteAddonEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		addon.DecodeGetAddon,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/aws/sizes aws listAWSSizesNoCredentialsV2
//
// Lists available AWS sizes
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AWSSizeList
func (r Routing) listAWSSizesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.AWSSizeNoCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.settingsProvider, r.userInfoGetter)),
		provider.DecodeAWSSizeNoCredentialsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/aws/subnets aws listAWSSubnetsNoCredentialsV2
//
// Lists available AWS subnets
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AWSSubnetList
func (r Routing) listAWSSubnetsNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.AWSSubnetNoCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter)),
		cluster.DecodeGetClusterReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/gcp/sizes gcp listGCPSizesNoCredentialsV2
//
// Lists machine sizes from GCP
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GCPMachineSizeList
func (r Routing) listGCPSizesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.GCPSizeWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter, r.settingsProvider)),
		provider.DecodeGCPTypesNoCredentialReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/gcp/disktypes gcp listGCPDiskTypesNoCredentialsV2
//
// Lists disk types from GCP
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GCPDiskTypeList
func (r Routing) listGCPDiskTypesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.GCPDiskTypesWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		provider.DecodeGCPTypesNoCredentialReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/gcp/zones gcp listGCPZonesNoCredentialsV2
//
// Lists available GCP zones
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GCPZoneList
func (r Routing) listGCPZonesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.GCPZoneWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter)),
		cluster.DecodeGetClusterReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/gcp/networks gcp listGCPNetworksNoCredentialsV2
//
// Lists available GCP networks
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GCPNetworkList
func (r Routing) listGCPNetworksNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.GCPNetworkWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		cluster.DecodeGetClusterReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/gcp/subnetworks gcp listGCPSubnetworksNoCredentialsV2
//
// Lists available GCP subnetworks
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GCPSubnetworkList
func (r Routing) listGCPSubnetworksNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.GCPSubnetworkWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter)),
		provider.DecodeGCPSubnetworksNoCredentialReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PUT /api/v2/projects/{project_id}/clusters/{cluster_id}/token project revokeClusterAdminTokenV2
//
//	Revokes the current admin token
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  401: empty
//	  403: empty
func (r Routing) revokeClusterAdminToken() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.RevokeAdminTokenEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		cluster.DecodeAdminTokenReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PUT /api/v2/projects/{project_id}/clusters/{cluster_id}/viewertoken project revokeClusterViewerTokenV2
//
//	Revokes the current viewer token
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  401: empty
//	  403: empty
func (r Routing) revokeClusterViewerToken() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.RevokeViewerTokenEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		cluster.DecodeAdminTokenReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/hetzner/sizes hetzner listHetznerSizesNoCredentialsV2
//
// Lists sizes from hetzner
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: HetznerSizeList
func (r Routing) listHetznerSizesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.HetznerSizeWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter, r.settingsProvider)),
		cluster.DecodeGetClusterReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/digitalocean/sizes digitalocean listDigitaloceanSizesNoCredentialsV2
//
// Lists sizes from digitalocean
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: DigitaloceanSizeList
func (r Routing) listDigitaloceanSizesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.DigitaloceanSizeWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter, r.settingsProvider)),
		cluster.DecodeGetClusterReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/openstack/sizes openstack listOpenstackSizesNoCredentialsV2
//
// Lists sizes from openstack
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []OpenstackSize
func (r Routing) listOpenstackSizesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.OpenstackSizeWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider,
			r.seedsGetter, r.userInfoGetter, r.settingsProvider, r.caBundle)),
		provider.DecodeOpenstackNoCredentialsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/openstack/tenants openstack listOpenstackTenantsNoCredentialsV2
//
// Lists tenants from openstack
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []OpenstackTenant
func (r Routing) listOpenstackTenantsNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.OpenstackTenantWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter,
			r.userInfoGetter, r.caBundle)),
		provider.DecodeOpenstackNoCredentialsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/openstack/networks openstack listOpenstackNetworksNoCredentialsV2
//
// Lists networks from openstack
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []OpenstackNetwork
func (r Routing) listOpenstackNetworksNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.OpenstackNetworkWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter,
			r.userInfoGetter, r.caBundle)),
		provider.DecodeOpenstackNoCredentialsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/openstack/securitygroups openstack listOpenstackSecurityGroupsNoCredentialsV2
//
// Lists security groups from openstack
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []OpenstackSecurityGroup
func (r Routing) listOpenstackSecurityGroupsNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.OpenstackSecurityGroupWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider,
			r.seedsGetter, r.userInfoGetter, r.caBundle)),
		provider.DecodeOpenstackNoCredentialsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/openstack/servergroups openstack listOpenstackServerGroupsNoCredentials
//
// Lists server groups from openstack
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []OpenstackServerGroup
func (r Routing) listOpenstackServerGroupsNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.OpenstackServerGroupWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider,
			r.seedsGetter, r.userInfoGetter, r.caBundle)),
		provider.DecodeOpenstackNoCredentialsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/openstack/servergroups openstack listOpenstackServerGroups
//
// Lists server groups from openstack
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []OpenstackServerGroup
func (r Routing) listOpenstackServerGroups() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.OpenstackServerGroupEndpoint(r.seedsGetter, r.presetProvider, r.userInfoGetter, r.caBundle, false)),
		provider.DecodeOpenstackReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/openstack/subnets openstack listOpenstackSubnetsNoCredentialsV2
//
// Lists subnets from openstack
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []OpenstackSubnet
func (r Routing) listOpenstackSubnetsNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.OpenstackSubnetsWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter,
			r.userInfoGetter, r.caBundle)),
		provider.DecodeOpenstackSubnetNoCredentialsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/openstack/availabilityzones openstack listOpenstackAvailabilityZonesNoCredentialsV2
//
// Lists availability zones from openstack
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []OpenstackAvailabilityZone
func (r Routing) listOpenstackAvailabilityZonesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.OpenstackAvailabilityZoneWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter,
			r.userInfoGetter, r.caBundle)),
		provider.DecodeOpenstackNoCredentialsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/openstack/images openstack listOpenstackImagesNoCredentials
//
// Lists images from openstack
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []OpenstackImage
func (r Routing) listOpenstackImagesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.OpenstackImagesNoCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter,
			r.userInfoGetter, r.caBundle)),
		provider.DecodeOpenstackNoCredentialsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/openstack/subnetpools openstack listOpenstackSubnetPools
//
// Lists subnet pools from openstack
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []OpenstackSubnetPool
func (r Routing) listOpenstackSubnetPools() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.OpenstackSubnetPoolEndpoint(r.seedsGetter, r.presetProvider, r.userInfoGetter, r.caBundle, false)),
		provider.DecodeOpenstackSubnetPoolReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/azure/sizes azure listAzureSizesNoCredentialsV2
//
// Lists available VM sizes in an Azure region
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AzureSizeList
func (r Routing) listAzureSizesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.AzureSizeWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter, r.settingsProvider)),
		provider.DecodeAzureSizesNoCredentialsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/azure/availabilityzones azure listAzureAvailabilityZonesNoCredentialsV2
//
// Lists available VM availability zones in an Azure region
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AzureAvailabilityZonesList
func (r Routing) listAzureAvailabilityZonesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.AzureAvailabilityZonesWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter)),
		provider.DecodeAzureAvailabilityZonesNoCredentialsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/vsphere/networks vsphere listVSphereNetworksNoCredentialsV2
//
// Lists networks from vsphere datacenter
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []VSphereNetwork
func (r Routing) listVSphereNetworksNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.VsphereNetworksWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter, r.caBundle)),
		provider.DecodeVSphereNoCredentialsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/vsphere/folders vsphere listVSphereFoldersNoCredentialsV2
//
// Lists folders from vsphere datacenter
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []VSphereFolder
func (r Routing) listVSphereFoldersNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.VsphereFoldersWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter, r.caBundle)),
		provider.DecodeVSphereNoCredentialsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/vsphere/vmgroups vsphere listVSphereVMGroupsNoCredentials
//
// Lists VM groups from vsphere datacenter
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []VSphereVMGroup
func (r Routing) listVSphereVMGroupsNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.VsphereVMGroupsWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter, r.caBundle)),
		provider.DecodeVSphereNoCredentialsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/vsphere/tagcategories vsphere listVSphereTagCategoriesNoCredentials
//
// Lists tag categories from vSphere datacenter.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []VSphereTagCategory
func (r Routing) listVSphereTagCategoriesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.VsphereTagCategoriesWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter, r.caBundle)),
		provider.DecodeVSphereNoCredentialsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/vsphere/tagcategories/{tag_category}/tags vsphere listVSphereTagsForTagCategoryNoCredentials
//
// Lists tags for a tag category from vSphere datacenter.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []VSphereTag
func (r Routing) listVSphereTagsForTagCategoryNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.VsphereTagsForTagCategoryWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter, r.caBundle)),
		provider.DecodeVSphereTagsNoCredentialsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/alibaba/instancetypes alibaba listAlibabaInstanceTypesNoCredentialsV2
//
// Lists available Alibaba Instance Types
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AlibabaInstanceTypeList
func (r Routing) listAlibabaInstanceTypesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.AlibabaInstanceTypesWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter, r.settingsProvider)),
		provider.DecodeAlibabaNoCredentialReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/alibaba/zones alibaba listAlibabaZonesNoCredentialsV2
//
// Lists available Alibaba Instance Types
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AlibabaZoneList
func (r Routing) listAlibabaZonesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.AlibabaZonesWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter)),
		provider.DecodeAlibabaNoCredentialReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/alibaba/vswitches alibaba listAlibabaVSwitchesNoCredentialsV2
//
// Lists available Alibaba vSwitches
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AlibabaVSwitchList
func (r Routing) listAlibabaVSwitchesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.AlibabaVswitchesWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter)),
		provider.DecodeAlibabaNoCredentialReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/anexia/vlans anexia listAnexiaVlansNoCredentialsV2
//
// Lists vlans from Anexia
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AnexiaVlanList
func (r Routing) listAnexiaVlansNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.AnexiaVlansWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		provider.DecodeAnexiaNoCredentialReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/anexia/templates anexia listAnexiaTemplatesNoCredentialsV2
//
// Lists templates from Anexia
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AnexiaTemplateList
func (r Routing) listAnexiaTemplatesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.AnexiaTemplatesWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter, r.seedsGetter)),
		provider.DecodeAnexiaNoCredentialReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/anexia/disk-types anexia listAnexiaDiskTypesNoCredentialsV2
//
// Lists disk-types from Anexia
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AnexiaDiskTypeList
func (r Routing) listAnexiaDiskTypesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.AnexiaDiskTypesWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter, r.seedsGetter)),
		provider.DecodeAnexiaNoCredentialReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/kubevirt/instancetypes kubevirt listKubeVirtInstancetypesNoCredentials
//
// Lists available VirtualMachineInstancetype
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: VirtualMachineInstancetypeList
func (r Routing) listKubeVirtInstancetypesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.KubeVirtInstancetypesWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter, r.settingsProvider)),
		provider.DecodeKubeVirtGenericNoCredentialReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/kubevirt/preferences kubevirt listKubeVirtPreferencesNoCredentials
//
// Lists available VirtualMachinePreference
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: VirtualMachinePreferenceList
func (r Routing) listKubeVirtPreferencesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.KubeVirtPreferencesWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter, r.settingsProvider)),
		provider.DecodeKubeVirtGenericNoCredentialReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/kubevirt/storageclasses kubevirt listKubevirtStorageClassesNoCredentials
//
// List Storage Classes
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: StorageClassList
func (r Routing) listKubevirtStorageClassesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.KubeVirtStorageClassesWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter)),
		provider.DecodeKubeVirtGenericNoCredentialReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/kubevirt/vpcs kubevirt listKubeVirtVPCsNoCredentials
//
// List VPCs for a cluster
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: KubeVirtVPCList
func (r Routing) listKubeVirtVPCsNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.KubeVirtVPCsWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter)),
		provider.DecodeKubeVirtGenericNoCredentialReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/kubevirt/subnets kubevirt listKubeVirtSubnetsNoCredentials
//
// List Subnets for a VPC associated with a cluster.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: KubeVirtSubnetList
func (r Routing) listKubeVirtSubnetsNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.KubeVirtSubnetsWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.presetProvider, r.userInfoGetter)),
		provider.DecodeKubeVirtSubnetsNoCredentialReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/nutanix/subnets nutanix listNutanixSubnetsNoCredentials
//
// Lists available Nutanix Subnets
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: NutanixSubnetList
func (r Routing) listNutanixSubnetsNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.NutanixSubnetsWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter)),
		provider.DecodeNutanixNoCredentialReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/nutanix/categories nutanix listNutanixCategoriesNoCredentials
//
// Lists available Nutanix categories
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: NutanixCategoryList
func (r Routing) listNutanixCategoriesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.NutanixCategoriesWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter)),
		provider.DecodeNutanixNoCredentialReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/nutanix/categories/{category}/values nutanix listNutanixCategoryValuesNoCredentials
//
// Lists available Nutanix category values for a specific category
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: NutanixCategoryValueList
func (r Routing) listNutanixCategoryValuesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.NutanixCategoryValuesWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter)),
		provider.DecodeNutanixCategoryValuesNoCredentialReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/vmwareclouddirector/networks vmwareclouddirector listVMwareCloudDirectorNetworksNoCredentials
//
// List VMware Cloud Director OVDC Networks
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: VMwareCloudDirectorNetworkList
func (r Routing) listVMwareCloudDirectorNetworksNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.VMwareCloudDirectorNetworksWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter)),
		provider.DecodeVMwareCloudDirectorNoCredentialsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/vmwareclouddirector/storageprofiles vmwareclouddirector listVMwareCloudDirectorStorageProfilesNoCredentials
//
// List VMware Cloud Director Storage Profiles
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: VMwareCloudDirectorStorageProfileList
func (r Routing) listVMwareCloudDirectorStorageProfilesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.VMwareCloudDirectorStorageProfilesWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter)),
		provider.DecodeVMwareCloudDirectorNoCredentialsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/vmwareclouddirector/catalogs vmwareclouddirector listVMwareCloudDirectorCatalogsNoCredentials
//
// List VMware Cloud Director Catalogs
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: VMwareCloudDirectorCatalogList
func (r Routing) listVMwareCloudDirectorCatalogsNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.VMwareCloudDirectorCatalogsWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter)),
		provider.DecodeVMwareCloudDirectorNoCredentialsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/vmwareclouddirector/computepolicies vmwareclouddirector listVMwareCloudDirectorComputePoliciesNoCredentials
//
// List VMware Cloud Director Compute Policies
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: VMwareCloudDirectorComputePolicyList
func (r Routing) listVMwareCloudDirectorComputePoliciesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.VMwareCloudDirectorComputePoliciesWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter)),
		provider.DecodeVMwareCloudDirectorNoCredentialsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/providers/vmwareclouddirector/templates/{catalog_name} vmwareclouddirector listVMwareCloudDirectorTemplatesNoCredentials
//
// List VMware Cloud Director Templates
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: VMwareCloudDirectorTemplateList
func (r Routing) listVMwareCloudDirectorTemplatesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(provider.VMwareCloudDirectorTemplatesWithClusterCredentialsEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter)),
		provider.DecodeVMwareCloudDirectorTemplateNoCredentialsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/azure/securitygroups azure listAzureSecurityGroups
//
// Lists available VM security groups
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AzureSecurityGroupsList
func (r Routing) listAzureSecurityGroups() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.AzureSecurityGroupsEndpoint(r.presetProvider, r.userInfoGetter, false)),
		provider.DecodeAzureSecurityGroupsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/azure/resourcegroups azure listAzureResourceGroups
//
// Lists available VM resource groups
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AzureResourceGroupsList
func (r Routing) listAzureResourceGroups() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.AzureResourceGroupsEndpoint(r.presetProvider, r.userInfoGetter, false)),
		provider.DecodeAzureResourceGroupsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/azure/routetables azure listAzureRouteTables
//
// Lists available VM route tables
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AzureRouteTablesList
func (r Routing) listAzureRouteTables() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.AzureRouteTablesEndpoint(r.presetProvider, r.userInfoGetter, false)),
		provider.DecodeAzureRouteTablesReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/azure/vnets azure listAzureVnets
//
// Lists available VM virtual networks
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AzureVirtualNetworksList
func (r Routing) listAzureVnets() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.AzureVirtualNetworksEndpoint(r.presetProvider, r.userInfoGetter, false)),
		provider.DecodeAzureVirtualNetworksReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/vsphere/datastores vsphere listVSphereDatastores
//
// Lists datastores from vsphere datacenter
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []VSphereDatastoreList
func (r Routing) listVSphereDatastores() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.VsphereDatastoreEndpoint(r.seedsGetter, r.presetProvider, r.userInfoGetter, r.caBundle, false)),
		provider.DecodeVSphereCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/vsphere/datastoreclusters vsphere listVSphereDatastoreClusters
//
// Lists datastore clusters from vsphere datacenter
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: VSphereDatastoreClusterList
func (r Routing) listVSphereDatastoreClusters() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.VsphereDatastoreClusterEndpoint(r.seedsGetter, r.presetProvider, r.userInfoGetter, r.caBundle, false)),
		provider.DecodeVSphereCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/vsphere/resourcepools vsphere listVSphereResourcePools
//
// Lists resource pools from vsphere datacenter
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: VSphereResourcePoolList
func (r Routing) listVSphereResourcePools() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.VsphereResourcePoolEndpoint(r.seedsGetter, r.presetProvider, r.userInfoGetter, r.caBundle, false)),
		provider.DecodeVSphereCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/vsphere/vmgroups vsphere listVSphereVMGroups
//
// Lists VM Groups from vsphere datacenter
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: VSphereVMGroupList
func (r Routing) listVSphereVMGroups() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.VsphereVMGroupEndpoint(r.seedsGetter, r.presetProvider, r.userInfoGetter, r.caBundle, false)),
		provider.DecodeVSphereCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/azure/subnets azure listAzureSubnets
//
// Lists available VM subnets
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AzureSubnetsList
func (r Routing) listAzureSubnets() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.AzureSubnetsEndpoint(r.presetProvider, r.userInfoGetter, false)),
		provider.DecodeAzureSubnetsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/nutanix/{dc}/clusters nutanix listNutanixClusters
//
// List clusters from Nutanix
//
//	Produces:
//	- application/json
//
//	Responses:
//	default: errorResponse
//	200: NutanixClusterList
func (r Routing) listNutanixClusters() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.NutanixClusterEndpoint(r.presetProvider, r.seedsGetter, r.userInfoGetter, false)),
		provider.DecodeNutanixCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/nutanix/{dc}/projects nutanix listNutanixProjects
//
// List projects from Nutanix
//
//	Produces:
//	- application/json
//
//	Responses:
//	default: errorResponse
//	200: NutanixProjectList
func (r Routing) listNutanixProjects() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.NutanixProjectEndpoint(r.presetProvider, r.seedsGetter, r.userInfoGetter, false)),
		provider.DecodeNutanixCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/nutanix/{dc}/subnets nutanix listNutanixSubnets
//
// List subnets from Nutanix
//
//	Produces:
//	- application/json
//
//	Responses:
//	default: errorResponse
//	200: NutanixSubnetList
func (r Routing) listNutanixSubnets() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.NutanixSubnetEndpoint(r.presetProvider, r.seedsGetter, r.userInfoGetter, false)),
		provider.DecodeNutanixSubnetReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/nutanix/{dc}/categories nutanix listNutanixCategories
//
// List category keys from Nutanix
//
//	Produces:
//	- application/json
//
//	Responses:
//	default: errorResponse
//	200: NutanixCategoryList
func (r Routing) listNutanixCategories() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.NutanixCategoryEndpoint(r.presetProvider, r.seedsGetter, r.userInfoGetter, false)),
		provider.DecodeNutanixCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/nutanix/{dc}/categories/{category}/values nutanix listNutanixCategoryValues
//
// List available category values for a specific category from Nutanix
//
//	Produces:
//	- application/json
//
//	Responses:
//	default: errorResponse
//	200: NutanixCategoryValueList
func (r Routing) listNutanixCategoryValues() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.NutanixCategoryValuesEndpoint(r.presetProvider, r.seedsGetter, r.userInfoGetter, false)),
		provider.DecodeNutanixCategoryValueReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/vmwareclouddirector/{dc}/networks vmwareclouddirector listVMwareCloudDirectorNetworks
//
// List VMware Cloud Director OVDC Networks
//
//	Produces:
//	- application/json
//
//	Responses:
//	default: errorResponse
//	200: VMwareCloudDirectorNetworkList
func (r Routing) listVMwareCloudDirectorNetworks() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.VMwareCloudDirectorNetworksEndpoint(r.presetProvider, r.seedsGetter, r.userInfoGetter, false)),
		provider.DecodeVMwareCloudDirectorCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/vmwareclouddirector/{dc}/storageprofiles vmwareclouddirector listVMwareCloudDirectorStorageProfiles
//
// List VMware Cloud Director Storage Profiles
//
//	Produces:
//	- application/json
//
//	Responses:
//	default: errorResponse
//	200: VMwareCloudDirectorStorageProfileList
func (r Routing) listVMwareCloudDirectorStorageProfiles() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.VMwareCloudDirectorStorageProfilesEndpoint(r.presetProvider, r.seedsGetter, r.userInfoGetter, false)),
		provider.DecodeVMwareCloudDirectorCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/vmwareclouddirector/{dc}/catalogs vmwareclouddirector listVMwareCloudDirectorCatalogs
//
// List VMware Cloud Director Catalogs
//
//	Produces:
//	- application/json
//
//	Responses:
//	default: errorResponse
//	200: VMwareCloudDirectorCatalogList
func (r Routing) listVMwareCloudDirectorCatalogs() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.VMwareCloudDirectorCatalogsEndpoint(r.presetProvider, r.seedsGetter, r.userInfoGetter, false)),
		provider.DecodeVMwareCloudDirectorCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/vmwareclouddirector/{dc}/templates/{catalog_name} vmwareclouddirector listVMwareCloudDirectorTemplates
//
// List VMware Cloud Director Templates
//
//	Produces:
//	- application/json
//
//	Responses:
//	default: errorResponse
//	200: VMwareCloudDirectorTemplateList
func (r Routing) listVMwareCloudDirectorTemplates() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.VMwareCloudDirectorTemplatesEndpoint(r.presetProvider, r.seedsGetter, r.userInfoGetter, false)),
		provider.DecodeVMwareCloudDirectorListTemplatesReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/presets preset listPresets
//
//	Lists presets
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: PresetList
//	  401: empty
//	  403: empty
func (r Routing) listPresets() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(preset.ListPresets(r.presetProvider, r.userInfoGetter)),
		preset.DecodeListPresets,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PUT /api/v2/presets/{preset_name}/status preset updatePresetStatus
//
//	    Updates the status of a preset. It can enable or disable it, so that it won't be listed by the list endpoints.
//
//
//	    Consumes:
//		   - application/json
//
//	    Produces:
//	    - application/json
//
//	    Responses:
//	      default: errorResponse
//	      200: empty
//	      401: empty
//	      403: empty
func (r Routing) updatePresetStatus() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(preset.UpdatePresetStatus(r.presetProvider, r.userInfoGetter)),
		preset.DecodeUpdatePresetStatus,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/presets/{preset_name} preset deletePreset
//
//	    Removes preset.
//
//	    Consumes:
//		   - application/json
//
//	    Produces:
//	    - application/json
//
//	    Responses:
//	      default: errorResponse
//	      200: empty
//	      401: empty
//	      403: empty
//	      404: empty
func (r Routing) deletePreset() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(preset.DeletePreset(r.presetProvider, r.userInfoGetter)),
		preset.DecodeDeletePreset,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/presets/{preset_name}/provider/{provider_name} preset deletePresetProvider
//
//	    Removes selected preset's provider.
//
//	    Consumes:
//		   - application/json
//
//	    Produces:
//	    - application/json
//
//	    Responses:
//	      default: errorResponse
//	      200: empty
//	      401: empty
//	      403: empty
//	      404: empty
func (r Routing) deletePresetProvider() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(preset.DeletePresetProvider(r.presetProvider, r.userInfoGetter)),
		preset.DecodeDeletePresetProvider,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/{provider_name}/presets preset listProviderPresets
//
//	Lists presets for the provider
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: PresetList
//	  401: empty
//	  403: empty
func (r Routing) listProviderPresets() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(preset.ListProviderPresets(r.presetProvider, r.userInfoGetter)),
		preset.DecodeListProviderPresets,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/presets preset listProjectPresets
//
//	Lists presets in a specific project
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: PresetList
//	  401: empty
//	  403: empty
func (r Routing) listProjectPresets() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(preset.ListProjectPresets(r.presetProvider, r.userInfoGetter)),
		preset.DecodeListProjectPresets,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/{provider_name}/presets preset listProjectProviderPresets
//
//	Lists presets for the provider in a specific project
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: PresetList
//	  401: empty
//	  403: empty
func (r Routing) listProjectProviderPresets() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(preset.ListProjectProviderPresets(r.presetProvider, r.userInfoGetter)),
		preset.DecodeListProjectProviderPresets,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/providers/{provider_name}/presets preset createPreset
//
//	    Creates the preset
//
//	    Consumes:
//		   - application/json
//
//	    Produces:
//	    - application/json
//
//	    Responses:
//	      default: errorResponse
//	      200: Preset
//	      401: empty
//	      403: empty
func (r Routing) createPreset() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(preset.CreatePreset(r.presetProvider, r.userInfoGetter)),
		preset.DecodeCreatePreset,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

// swagger:route PUT /api/v2/providers/{provider_name}/presets preset updatePreset
//
//		   Updates provider preset
//
//	    Consumes:
//		   - application/json
//
//	    Produces:
//	    - application/json
//
//	    Responses:
//	      default: errorResponse
//	      200: Preset
//	      401: empty
//	      403: empty
func (r Routing) updatePreset() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(preset.UpdatePreset(r.presetProvider, r.userInfoGetter)),
		preset.DecodeUpdatePreset,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/providers/{provider_name}/presets/{preset_name} preset deleteProviderPreset
//
//		   Deletes provider preset.
//
//	    This endpoint has been deprecated in favour of /presets/{presets_name} and /presets/{preset_name}/providers/{provider_name}.
//
//	    Consumes:
//		   - application/json
//
//	    Produces:
//	    - application/json
//
//	    Deprecated: true
//
//	    Responses:
//	      default: errorResponse
//	      200: empty
//	      401: empty
//	      403: empty
func (r Routing) deleteProviderPreset() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(preset.DeleteProviderPreset(r.presetProvider, r.userInfoGetter)),
		preset.DecodeDeleteProviderPreset,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/presets/{preset_name}/stats preset getPresetStats
//
//	Gets presets stats.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: PresetStats
//	  401: empty
//	  403: empty
//	  404: empty
func (r Routing) getPresetStats() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(preset.GetPresetStats(r.presetProvider, r.userInfoGetter, r.clusterProviderGetter, r.seedsGetter, r.clusterTemplateProvider)),
		preset.DecodeGetPresetStats,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/presets/{preset_name}/linkages preset getPresetLinkages
//
//	Gets preset linkages information for UI display
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: PresetLinkages
//	  401: empty
//	  403: empty
//	  404: empty
func (r Routing) getPresetLinkages() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(preset.GetPresetLinkages(r.presetProvider, r.userInfoGetter, r.clusterProviderGetter, r.seedsGetter, r.clusterTemplateProvider, r.privilegedProjectProvider)),
		preset.DecodeGetPresetLinkages,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/{provider_name}/versions version listVersionsByProvider
//
// Lists all versions which don't result in automatic updates for a given provider
//
//	    Consumes:
//		   - application/json
//
//	    Produces:
//	    - application/json
//
//	    Responses:
//	      default: errorResponse
//	      200: VersionList
//	      401: empty
//	      403: empty
func (r Routing) listVersionsByProvider() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(version.ListVersions(r.kubermaticConfigGetter)),
		version.DecodeListProviderVersions,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/alertmanager/config project getAlertmanager
//
//	Gets the alertmanager configuration for the specified cluster.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: Alertmanager
//	  401: empty
//	  403: empty
func (r Routing) getAlertmanager() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.Alertmanagers(r.clusterProviderGetter, r.alertmanagerProviderGetter, r.seedsGetter),
			middleware.PrivilegedAlertmanagers(r.clusterProviderGetter, r.alertmanagerProviderGetter, r.seedsGetter),
		)(alertmanager.GetEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		alertmanager.DecodeGetAlertmanagerReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PUT /api/v2/projects/{project_id}/clusters/{cluster_id}/alertmanager/config project updateAlertmanager
//
//	Updates an alertmanager configuration for the given cluster
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: Alertmanager
//	  401: empty
//	  403: empty
func (r Routing) updateAlertmanager() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.Alertmanagers(r.clusterProviderGetter, r.alertmanagerProviderGetter, r.seedsGetter),
			middleware.PrivilegedAlertmanagers(r.clusterProviderGetter, r.alertmanagerProviderGetter, r.seedsGetter),
		)(alertmanager.UpdateEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		alertmanager.DecodeUpdateAlertmanagerReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/projects/{project_id}/clusters/{cluster_id}/alertmanager/config project resetAlertmanager
//
//	Resets the alertmanager configuration to default for the specified cluster.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  401: empty
//	  403: empty
func (r Routing) resetAlertmanager() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.Alertmanagers(r.clusterProviderGetter, r.alertmanagerProviderGetter, r.seedsGetter),
			middleware.PrivilegedAlertmanagers(r.clusterProviderGetter, r.alertmanagerProviderGetter, r.seedsGetter),
		)(alertmanager.ResetEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		alertmanager.DecodeResetAlertmanagerReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/gke/images gke listProjectGKEImages
//
// Lists GKE image types.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GKEImageList
func (r Routing) listProjectGKEImages() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.GKEImagesEndpoint(r.presetProvider, r.userInfoGetter, true)),
		externalcluster.DecodeGKEProjectVMReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/gke/zones gke listProjectGKEZones
//
// Lists GKE zones.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GKEZoneList
func (r Routing) listProjectGKEZones() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.GKEZonesEndpoint(r.presetProvider, r.userInfoGetter, true)),
		externalcluster.DecodeGKEProjectCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/gke/vmsizes gke listProjectGKEVMSizes
//
// Lists GKE VM sizes.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GCPMachineSizeList
func (r Routing) listProjectGKEVMSizes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.GKEVMSizesEndpoint(r.presetProvider, r.userInfoGetter, true)),
		externalcluster.DecodeGKEProjectVMReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/gke/disktypes gke listProjectGKEDiskTypes
//
// Lists GKE machine disk types.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GKEDiskTypeList
func (r Routing) listProjectGKEDiskTypes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.GKEDiskTypesEndpoint(r.presetProvider, r.userInfoGetter, true)),
		externalcluster.DecodeGKEProjectVMReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/gke/versions gke listProjectGKEVersions
//
// Lists GKE versions.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []MasterVersion
func (r Routing) listProjectGKEVersions() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.GKEVersionsEndpoint(r.presetProvider, r.userInfoGetter, true)),
		externalcluster.DecodeGKEProjectVersionsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/gke/validatecredentials gke validateProjectGKECredentials
//
// Validates GKE credentials.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
func (r Routing) validateProjectGKECredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.GKEValidateCredentialsEndpoint(r.presetProvider, r.userInfoGetter, true)),
		externalcluster.DecodeGKEProjectCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/baremetal/tinkerbell/dc/{dc}/images tinkerbell listTinkerbellImages
//
// List Tinkerbell images
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: TinkerbellImagesList
func (r Routing) listTinkerbellImages() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.TinkerbellImagesEndpoint(r.userInfoGetter, r.seedsGetter)),
		provider.DecodeTinkerbellListImageReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/eks/validatecredentials eks validateProjectEKSCredentials
//
// Validates EKS credentials.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
func (r Routing) validateProjectEKSCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.EKSValidateCredentialsEndpoint(r.presetProvider, r.userInfoGetter, true)),
		externalcluster.DecodeEKSProjectRegionReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/eks/vpcs eks listProjectEKSVPCs
//
// List EKS VPCs.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: EKSVPCList
func (r Routing) listProjectEKSVPCs() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListEKSVPCEndpoint(r.userInfoGetter, r.presetProvider, true)),
		externalcluster.DecodeEKSProjectRegionReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/eks/subnets eks listProjectEKSSubnets
//
// Lists EKS subnets.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: EKSSubnetList
func (r Routing) listProjectEKSSubnets() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListEKSSubnetsEndpoint(r.userInfoGetter, r.presetProvider, true)),
		externalcluster.DecodeEKSProjectVPCReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/eks/securitygroups eks listProjectEKSSecurityGroups
//
//	Lists EKS security groups.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: EKSSecurityGroupList
//	  401: empty
//	  403: empty
func (r Routing) listProjectEKSSecurityGroups() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListEKSSecurityGroupsEndpoint(r.userInfoGetter, r.presetProvider, true)),
		externalcluster.DecodeEKSProjectVPCReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/eks/regions eks listProjectEKSRegions
//
//	Lists EKS regions.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []EKSRegionList
//	  401: empty
//	  403: empty
func (r Routing) listProjectEKSRegions() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListEKSRegionsEndpoint(r.userInfoGetter, r.presetProvider, true)),
		externalcluster.DecodeEKSProjectCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/eks/clusterroles eks listProjectEKSClusterRoles
//
//	Lists EKS cluster service roles.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: EKSClusterRoleList
//	  401: empty
//	  403: empty
func (r Routing) listProjectEKSClusterRoles() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListEKSClusterRolesEndpoint(r.userInfoGetter, r.presetProvider, true)),
		externalcluster.DecodeEKSProjectCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/eks/versions eks listProjectEKSVersions
//
// Lists EKS versions.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []MasterVersion
func (r Routing) listProjectEKSVersions() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.EKSVersionsEndpoint(r.kubermaticConfigGetter, r.externalClusterProvider)),
		externalcluster.DecodeEKSProjectReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/eks/amitypes eks listProjectEKSAMITypes
//
//	Gets the EKS AMI types for node groups.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: EKSAMITypeList
//	  401: empty
//	  403: empty
func (r Routing) listProjectEKSAMITypes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.EKSAMITypesEndpoint()),
		externalcluster.DecodeEKSProjectReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/eks/capacitytypes eks listProjectEKSCapacityTypes
//
//	Gets the EKS Capacity types for node groups.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: EKSCapacityTypeList
//	  401: empty
//	  403: empty
func (r Routing) listProjectEKSCapacityTypes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.EKSCapacityTypesEndpoint()),
		externalcluster.DecodeEKSProjectReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/kubevirt/instancetypes kubevirt listProjectKubeVirtInstancetypes
//
// Lists available KubeVirt VirtualMachineInstancetype.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: VirtualMachineInstancetypeList
func (r Routing) listProjectKubeVirtInstancetypes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.KubeVirtInstancetypesEndpoint(r.presetProvider, r.userInfoGetter, r.seedsGetter, r.settingsProvider, true)),
		provider.DecodeKubeVirtProjectGenericReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/kubevirt/preferences kubevirt listProjectKubeVirtPreferences
//
// Lists available KubeVirt VirtualMachinePreference.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: VirtualMachinePreferenceList
func (r Routing) listProjectKubeVirtPreferences() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.KubeVirtPreferencesEndpoint(r.presetProvider, r.userInfoGetter, r.settingsProvider, r.seedsGetter, true)),
		provider.DecodeKubeVirtProjectGenericReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/kubevirt/storageclasses kubevirt listProjectKubeVirtStorageClasses
//
// Lists available K8s StorageClasses in the Kubevirt cluster.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: StorageClassList
func (r Routing) listProjectKubevirtStorageClasses() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.KubeVirtStorageClassesEndpoint(r.presetProvider, r.userInfoGetter, r.seedsGetter, true)),
		provider.DecodeKubeVirtProjectGenericReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/kubevirt/vpcs kubevirt listProjectKubevirtVPCs
//
// Lists available VPCs in the Kubevirt cluster.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: KubeVirtVPCList
func (r Routing) listProjectKubevirtVPCs() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.KubeVirtVPCsEndpoint(r.presetProvider, r.userInfoGetter, r.seedsGetter, true)),
		provider.DecodeKubeVirtProjectGenericReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/kubevirt/subnets kubevirt listProjectKubevirtSubnets
//
// Lists available subnets in the KubeVirt cluster.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: KubeVirtSubnetList
func (r Routing) listProjectKubevirtSubnets() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.KubeVirtSubnetsEndpoint(r.presetProvider, r.userInfoGetter, r.seedsGetter, true)),
		provider.DecodeKubeVirtVPCSubnetsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/kubevirt/dc/{dc}/images kubevirt listKubevirtImages
//
// List KubeVirt images
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: KubeVirtImagesList
func (r Routing) listKubevirtImages() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.KubeVirtImagesEndpoint(r.userInfoGetter, r.seedsGetter)),
		provider.DecodeKubeVirtListImageReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/azure/sizes azure listProjectAzureSizes
//
// Lists available VM sizes in an Azure region
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AzureSizeList
func (r Routing) listProjectAzureSizes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.AzureSizesEndpoint(r.presetProvider, r.userInfoGetter, r.seedsGetter, r.settingsProvider)),
		provider.DecodeAzureProjectSizesReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/azure/availabilityzones azure listProjectAzureAvailabilityZones
//
// Lists VM availability zones in an Azure region
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AzureAvailabilityZonesList
func (r Routing) listProjectAzureSKUAvailabilityZones() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.AzureAvailabilityZonesEndpoint(r.presetProvider, r.userInfoGetter)),
		provider.DecodeAzureProjectAvailabilityZonesReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/azure/securitygroups azure listProjectAzureSecurityGroups
//
// Lists available VM security groups
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AzureSecurityGroupsList
func (r Routing) listProjectAzureSecurityGroups() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.AzureSecurityGroupsEndpoint(r.presetProvider, r.userInfoGetter, true)),
		provider.DecodeAzureProjectSecurityGroupsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/azure/resourcegroups azure listProjectAzureResourceGroups
//
// Lists available VM resource groups
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AzureResourceGroupsList
func (r Routing) listProjectAzureResourceGroups() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.AzureResourceGroupsEndpoint(r.presetProvider, r.userInfoGetter, true)),
		provider.DecodeAzureProjectResourceGroupsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/azure/routetables azure listProjectAzureRouteTables
//
// Lists available VM route tables
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AzureRouteTablesList
func (r Routing) listProjectAzureRouteTables() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.AzureRouteTablesEndpoint(r.presetProvider, r.userInfoGetter, true)),
		provider.DecodeAzureProjectRouteTablesReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/azure/vnets azure listProjectAzureVnets
//
// Lists available VM virtual networks
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AzureVirtualNetworksList
func (r Routing) listProjectAzureVnets() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.AzureVirtualNetworksEndpoint(r.presetProvider, r.userInfoGetter, true)),
		provider.DecodeAzureProjectVirtualNetworksReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/azure/subnets azure listProjectAzureSubnets
//
// Lists available VM subnets
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AzureSubnetsList
func (r Routing) listProjectAzureSubnets() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.AzureSubnetsEndpoint(r.presetProvider, r.userInfoGetter, true)),
		provider.DecodeAzureProjectSubnetsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/aks/validatecredentials aks validateProjectAKSCredentials
//
// Validates AKS credentials
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
func (r Routing) validateProjectAKSCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.AKSValidateCredentialsEndpoint(r.presetProvider, r.userInfoGetter, true)),
		externalcluster.DecodeAKSProjectCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/aks/vmsizes aks listProjectAKSVMSizes
//
// List AKS available VM sizes in an Azure region.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AKSVMSizeList
func (r Routing) listProjectAKSVMSizes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListAKSVMSizesEndpoint(r.presetProvider, r.userInfoGetter, true)),
		externalcluster.DecodeAKSProjectVMSizesReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/aks/resourcegroups aks listProjectAKSResourceGroups
//
//	List resource groups in an Azure subscription.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AzureResourceGroupList
func (r Routing) listProjectAKSResourceGroups() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListAKSResourceGroupsEndpoint(r.presetProvider, r.userInfoGetter, true)),
		externalcluster.DecodeAKSProjectCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/aks/locations aks listProjectAKSLocations
//
// List AKS recommended Locations.
//
//	    Produces:
//	    - application/json
//
//	    Responses:
//		 default: errorResponse
//		 200: AKSLocationList
func (r Routing) listProjectAKSLocations() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListAKSLocationsEndpoint(r.presetProvider, r.userInfoGetter, true)),
		externalcluster.DecodeAKSProjectCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/aks/versions aks listProjectAKSVersions
//
// Lists AKS versions.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []MasterVersion
func (r Routing) listProjectAKSVersions() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.AKSVersionsEndpoint(r.kubermaticConfigGetter, r.externalClusterProvider)),
		externalcluster.DecodeAKSProjectReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/vsphere/networks vsphere listProjectVSphereNetworks
//
// Lists networks from vSphere datacenter.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []VSphereNetwork
func (r Routing) listProjectVSphereNetworks() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.VsphereNetworksEndpoint(r.seedsGetter, r.presetProvider, r.userInfoGetter, r.caBundle)),
		provider.DecodeVSphereProjectReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/vsphere/folders vsphere listProjectVSphereFolders
//
// Lists folders from vSphere datacenter.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []VSphereFolder
func (r Routing) listProjectVSphereFolders() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.VsphereFoldersEndpoint(r.seedsGetter, r.presetProvider, r.userInfoGetter, r.caBundle)),
		provider.DecodeVSphereProjectReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/vsphere/datastores vsphere listProjectVSphereDatastores
//
// Lists datastores from vSphere datacenter.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []VSphereDatastoreList
func (r Routing) listProjectVSphereDatastores() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.VsphereDatastoreEndpoint(r.seedsGetter, r.presetProvider, r.userInfoGetter, r.caBundle, true)),
		provider.DecodeVSphereProjectReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/vsphere/datastoreclusters vsphere listProjectVSphereDatastoreClusters
//
// Lists datastore clusters from vSphere datacenter.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: VSphereDatastoreClusterList
func (r Routing) listProjectVSphereDatastoreClusters() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.VsphereDatastoreClusterEndpoint(r.seedsGetter, r.presetProvider, r.userInfoGetter, r.caBundle, true)),
		provider.DecodeVSphereProjectReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/vsphere/resourcepools vsphere listProjectVSphereResourcePools
//
// Lists resource pools from vSphere datacenter.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: VSphereResourcePoolList
func (r Routing) listProjectVSphereResourcePools() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.VsphereResourcePoolEndpoint(r.seedsGetter, r.presetProvider, r.userInfoGetter, r.caBundle, true)),
		provider.DecodeVSphereProjectReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/vsphere/vmgroups vsphere listProjectVSphereVMGroups
//
// Lists VM Groups from vSphere datacenter.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: VSphereVMGroupList
func (r Routing) listProjectVSphereVMGroups() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.VsphereVMGroupEndpoint(r.seedsGetter, r.presetProvider, r.userInfoGetter, r.caBundle, true)),
		provider.DecodeVSphereProjectReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/vsphere/tagcategories vsphere listProjectVSphereTagCategories
//
// Lists tag categories from vSphere datacenter.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []VSphereTagCategory
func (r Routing) listProjectVSphereTagCategories() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.VsphereTagCategoriesEndpoint(r.seedsGetter, r.presetProvider, r.userInfoGetter, r.caBundle)),
		provider.DecodeVSphereProjectReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/vsphere/tagcategories/{tag_category}/tags vsphere listProjectVSphereTagsForTagCategories
//
// Lists tags for a tag category from vSphere datacenter.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []VSphereTag
func (r Routing) listProjectVSphereTagsForTagCategories() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.VsphereTagForTagCategoryEndpoint(r.seedsGetter, r.presetProvider, r.userInfoGetter, r.caBundle)),
		provider.DecodeVSphereTagsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/nutanix/{dc}/clusters nutanix listProjectNutanixClusters
//
// List clusters from Nutanix.
//
//	Produces:
//	- application/json
//
//	Responses:
//	default: errorResponse
//	200: NutanixClusterList
func (r Routing) listProjectNutanixClusters() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.NutanixClusterEndpoint(r.presetProvider, r.seedsGetter, r.userInfoGetter, true)),
		provider.DecodeNutanixProjectClusterReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/nutanix/{dc}/projects nutanix listProjectNutanixProjects
//
// List projects from Nutanix.
//
//	Produces:
//	- application/json
//
//	Responses:
//	default: errorResponse
//	200: NutanixProjectList
func (r Routing) listProjectNutanixProjects() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.NutanixProjectEndpoint(r.presetProvider, r.seedsGetter, r.userInfoGetter, true)),
		provider.DecodeNutanixProjectProjectReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/nutanix/{dc}/subnets nutanix listProjectNutanixSubnets
//
// List subnets from Nutanix.
//
//	Produces:
//	- application/json
//
//	Responses:
//	default: errorResponse
//	200: NutanixSubnetList
func (r Routing) listProjectNutanixSubnets() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.NutanixSubnetEndpoint(r.presetProvider, r.seedsGetter, r.userInfoGetter, true)),
		provider.DecodeNutanixProjectSubnetReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/nutanix/{dc}/categories nutanix listProjectNutanixCategories
//
// List category keys from Nutanix.
//
//	Produces:
//	- application/json
//
//	Responses:
//	default: errorResponse
//	200: NutanixCategoryList
func (r Routing) listProjectNutanixCategories() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.NutanixCategoryEndpoint(r.presetProvider, r.seedsGetter, r.userInfoGetter, true)),
		provider.DecodeNutanixProjectCategoryReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/nutanix/{dc}/categories/{category}/values nutanix listProjectNutanixCategoryValues
//
// List available category values for a specific category from Nutanix.
//
//	Produces:
//	- application/json
//
//	Responses:
//	default: errorResponse
//	200: NutanixCategoryValueList
func (r Routing) listProjectNutanixCategoryValues() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.NutanixCategoryValuesEndpoint(r.presetProvider, r.seedsGetter, r.userInfoGetter, true)),
		provider.DecodeNutanixProjectCategoryValueReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/vmwareclouddirector/{dc}/networks vmwareclouddirector listProjectVMwareCloudDirectorNetworks
//
// List VMware Cloud Director OVDC Networks
//
//	Produces:
//	- application/json
//
//	Responses:
//	default: errorResponse
//	200: VMwareCloudDirectorNetworkList
func (r Routing) listProjectVMwareCloudDirectorNetworks() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.VMwareCloudDirectorNetworksEndpoint(r.presetProvider, r.seedsGetter, r.userInfoGetter, true)),
		provider.DecodeVMwareCloudDirectorProjectCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/vmwareclouddirector/{dc}/storageprofiles vmwareclouddirector listProjectVMwareCloudDirectorStorageProfiles
//
// List VMware Cloud Director Storage Profiles
//
//	Produces:
//	- application/json
//
//	Responses:
//	default: errorResponse
//	200: VMwareCloudDirectorStorageProfileList
func (r Routing) listProjectVMwareCloudDirectorStorageProfiles() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.VMwareCloudDirectorStorageProfilesEndpoint(r.presetProvider, r.seedsGetter, r.userInfoGetter, true)),
		provider.DecodeVMwareCloudDirectorProjectCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/vmwareclouddirector/{dc}/computepolicies vmwareclouddirector listProjectVMwareCloudDirectorComputePolicies
//
// List VMware Cloud Director Compute Policies
//
//	Produces:
//	- application/json
//
//	Responses:
//	default: errorResponse
//	200: VMwareCloudDirectorComputePolicyList
func (r Routing) listProjectVMwareCloudDirectorComputePolicies() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.VMwareCloudDirectorComputePoliciesEndpoint(r.presetProvider, r.seedsGetter, r.userInfoGetter, true)),
		provider.DecodeVMwareCloudDirectorProjectCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/vmwareclouddirector/{dc}/catalogs vmwareclouddirector listProjectVMwareCloudDirectorCatalogs
//
// List VMware Cloud Director Catalogs
//
//	Produces:
//	- application/json
//
//	Responses:
//	default: errorResponse
//	200: VMwareCloudDirectorCatalogList
func (r Routing) listProjectVMwareCloudDirectorCatalogs() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.VMwareCloudDirectorCatalogsEndpoint(r.presetProvider, r.seedsGetter, r.userInfoGetter, true)),
		provider.DecodeVMwareCloudDirectorProjectCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/vmwareclouddirector/{dc}/templates/{catalog_name} vmwareclouddirector listProjectVMwareCloudDirectorTemplates
//
// List VMware Cloud Director Templates
//
//	Produces:
//	- application/json
//
//	Responses:
//	default: errorResponse
//	200: VMwareCloudDirectorTemplateList
func (r Routing) listProjectVMwareCloudDirectorTemplates() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.VMwareCloudDirectorTemplatesEndpoint(r.presetProvider, r.seedsGetter, r.userInfoGetter, true)),
		provider.DecodeVMwareCloudDirectorProjectListTemplatesReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/hetzner/sizes hetzner listProjectHetznerSizes
//
// Lists sizes from Hetzner.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: HetznerSizeList
func (r Routing) listProjectHetznerSizes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.HetznerProjectSizeEndpoint(r.presetProvider, r.userInfoGetter, r.seedsGetter, r.settingsProvider)),
		provider.DecodeHetznerProjectSizesReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/alibaba/instancetypes alibaba listProjectAlibabaInstanceTypes
//
// Lists available Alibaba instance types.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AlibabaInstanceTypeList
func (r Routing) listProjectAlibabaInstanceTypes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.AlibabaInstanceTypesEndpoint(r.presetProvider, r.userInfoGetter, r.seedsGetter, r.settingsProvider)),
		provider.DecodeAlibabaProjectInstanceTypesReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/alibaba/zones alibaba listProjectAlibabaZones
//
// Lists available Alibaba zones.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AlibabaZoneList
func (r Routing) listProjectAlibabaZones() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.AlibabaZonesEndpoint(r.presetProvider, r.userInfoGetter)),
		provider.DecodeAlibabaProjectReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/alibaba/vswitches alibaba listProjectAlibabaVSwitches
//
// Lists available Alibaba vSwitches.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AlibabaVSwitchList
func (r Routing) listProjectAlibabaVSwitches() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.AlibabaVSwitchesEndpoint(r.presetProvider, r.userInfoGetter)),
		provider.DecodeAlibabaProjectReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/anexia/vlans anexia listProjectAnexiaVlans
//
// Lists VLANs from Anexia.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AnexiaVlanList
func (r Routing) listProjectAnexiaVlans() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.AnexiaProjectVlansEndpoint(r.presetProvider, r.userInfoGetter)),
		provider.DecodeAnexiaProjectReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/anexia/templates anexia listProjectAnexiaTemplates
//
// Lists templates from Anexia.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AnexiaTemplateList
func (r Routing) listProjectAnexiaTemplates() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.AnexiaProjectTemplatesEndpoint(r.presetProvider, r.userInfoGetter)),
		provider.DecodeAnexiaProjectTemplateReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/anexia/disk-types anexia listProjectAnexiaDiskTypes
//
// Lists disk-types from Anexia.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AnexiaDiskTypeList
func (r Routing) listProjectAnexiaDiskTypes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.AnexiaProjectDiskTypesEndpoint(r.presetProvider, r.userInfoGetter)),
		provider.DecodeAnexiaProjectDiskTypeReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/digitalocean/sizes digitalocean listProjectDigitaloceanSizes
//
// Lists sizes from digitalocean.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: DigitaloceanSizeList
func (r Routing) listProjectDigitaloceanSizes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.DigitaloceanSizeEndpoint(r.presetProvider, r.userInfoGetter, r.seedsGetter, r.settingsProvider)),
		provider.DecodeDoProjectSizesReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/openstack/sizes openstack listProjectOpenstackSizes
//
// Lists sizes from openstack
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []OpenstackSize
func (r Routing) listProjectOpenstackSizes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.OpenstackSizeEndpoint(r.seedsGetter, r.presetProvider, r.userInfoGetter, r.settingsProvider, r.caBundle)),
		provider.DecodeOpenstackProjectReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/openstack/availabilityzones openstack listProjectOpenstackAvailabilityZones
//
// Lists availability zones from openstack
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []OpenstackAvailabilityZone
func (r Routing) listProjectOpenstackAvailabilityZones() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.OpenstackAvailabilityZoneEndpoint(r.seedsGetter, r.presetProvider, r.userInfoGetter, r.caBundle)),
		provider.DecodeOpenstackProjectReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/openstack/networks openstack listProjectOpenstackNetworks
//
// Lists networks from openstack
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []OpenstackNetwork
func (r Routing) listProjectOpenstackNetworks() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.OpenstackNetworkEndpoint(r.seedsGetter, r.presetProvider, r.userInfoGetter, r.caBundle)),
		provider.DecodeOpenstackProjectReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/openstack/subnets openstack listProjectOpenstackSubnets
//
// Lists subnets from openstack
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []OpenstackSubnet
func (r Routing) listProjectOpenstackSubnets() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.OpenstackSubnetsEndpoint(r.seedsGetter, r.presetProvider, r.userInfoGetter, r.caBundle)),
		provider.DecodeOpenstackProjectSubnetReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/openstack/securitygroups openstack listProjectOpenstackSecurityGroups
//
// Lists security groups from openstack
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []OpenstackSecurityGroup
func (r Routing) listProjectOpenstackSecurityGroups() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.OpenstackSecurityGroupEndpoint(r.seedsGetter, r.presetProvider, r.userInfoGetter, r.caBundle)),
		provider.DecodeOpenstackProjectReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/openstack/tenants openstack listProjectOpenstackTenants
//
// Lists tenants from openstack
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []OpenstackTenant
func (r Routing) listProjectOpenstackTenants() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.OpenstackTenantEndpoint(r.seedsGetter, r.presetProvider, r.userInfoGetter, r.caBundle)),
		provider.DecodeOpenstackProjectTenantReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/openstack/subnetpools openstack listProjectOpenstackSubnetPools
//
// Lists subnet pools from openstack
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []OpenstackSubnetPool
func (r Routing) listProjectOpenstackSubnetPools() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.OpenstackSubnetPoolEndpoint(r.seedsGetter, r.presetProvider, r.userInfoGetter, r.caBundle, true)),
		provider.DecodeOpenstackProjectSubnetPoolReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/openstack/servergroups openstack listProjectOpenstackServerGroups
//
// Lists server groups from openstack
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []OpenstackServerGroup
func (r Routing) listProjectOpenstackServerGroups() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.OpenstackServerGroupEndpoint(r.seedsGetter, r.presetProvider, r.userInfoGetter, r.caBundle, true)),
		provider.DecodeOpenstackProjectReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/openstack/images openstack listProjectOpenstackImages
//
// Lists images from openstack
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []OpenstackImage
func (r Routing) listProjectOpenstackImages() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.OpenstackImageEndpoint(r.seedsGetter, r.presetProvider, r.userInfoGetter, r.caBundle)),
		provider.DecodeOpenstackProjectReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/openstack/membersubnets openstack listProjectOpenstackMemberSubnets
//
// Lists load balancer member subnets from openstack
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []OpenStackLoadBalancerPoolMember
func (r Routing) listProjectOpenstackMemberSubnets() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.OpenstackMemberSubnetsEndpoint(r.seedsGetter, r.presetProvider, r.userInfoGetter, r.caBundle)),
		provider.DecodeOpenstackProjectMemberSubnetReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/seeds/{seed_name}/settings seed getSeedSettings
//
//	Gets the seed settings.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: SeedSettings
//	  401: empty
//	  403: empty
func (r Routing) getSeedSettings() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(seedsettings.GetSeedSettingsEndpoint(r.seedsGetter)),
		seedsettings.DecodeGetSeedSettingsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/clustertemplates project createClusterTemplate
//
//	Creates a cluster templates for the given project.
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  201: ClusterTemplate
//	  401: empty
//	  403: empty
func (r Routing) createClusterTemplate() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(clustertemplate.CreateEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter, r.clusterTemplateProvider, r.seedsGetter, r.presetProvider, r.caBundle, r.exposeStrategy, r.sshKeyProvider, r.kubermaticConfigGetter, r.features, r.settingsProvider)),
		clustertemplate.DecodeCreateReq,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/clustertemplates/import project importClusterTemplate
//
//	Import a cluster templates for the given project.
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  201: ClusterTemplate
//	  401: empty
//	  403: empty
func (r Routing) importClusterTemplate() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(clustertemplate.ImportEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter, r.clusterTemplateProvider, r.seedsGetter, r.presetProvider, r.caBundle, r.exposeStrategy, r.sshKeyProvider, r.kubermaticConfigGetter, r.features, r.settingsProvider)),
		clustertemplate.DecodeImportReq,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clustertemplates project listClusterTemplates
//
//	List cluster templates for the given project.
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: ClusterTemplateList
//	  401: empty
//	  403: empty
func (r Routing) listClusterTemplates() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(clustertemplate.ListEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter, r.clusterTemplateProvider)),
		clustertemplate.DecodeListReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clustertemplates/{template_id} project getClusterTemplate
//
//	Get cluster template.
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: ClusterTemplate
//	  401: empty
//	  403: empty
func (r Routing) getClusterTemplate() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(clustertemplate.GetEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter, r.clusterTemplateProvider)),
		clustertemplate.DecodeGetReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clustertemplates/{template_id}/export project exportClusterTemplate
//
//	Export cluster template to file.
//
//
//	Produces:
//	- application/octet-stream
//
//	Responses:
//	  default: errorResponse
//	  200: ClusterTemplate
//	  401: empty
//	  403: empty
func (r Routing) exportClusterTemplate() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(clustertemplate.ExportEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter, r.clusterTemplateProvider)),
		clustertemplate.DecodeExportReq,
		clustertemplate.EncodeClusterTemplate,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/projects/{project_id}/clustertemplates/{template_id} project deleteClusterTemplate
//
//	Delete cluster template.
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  401: empty
//	  403: empty
func (r Routing) deleteClusterTemplate() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(clustertemplate.DeleteEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter, r.clusterTemplateProvider)),
		clustertemplate.DecodeGetReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PUT /api/v2/projects/{project_id}/clustertemplates/{template_id} project updateClusterTemplate
//
//	Update a specified cluster templates for the given project.
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  201: ClusterTemplate
//	  401: empty
//	  403: empty
func (r Routing) updateClusterTemplate() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(clustertemplate.UpdateEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter, r.clusterTemplateProvider, r.seedsGetter, r.presetProvider, r.caBundle, r.exposeStrategy, r.sshKeyProvider, r.kubermaticConfigGetter, r.features, r.settingsProvider)),
		clustertemplate.DecodeUpdateReq,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/clustertemplates/{template_id}/instances project createClusterTemplateInstance
//
//	Create cluster template instance.
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  201: ClusterTemplateInstance
//	  401: empty
//	  403: empty
func (r Routing) createClusterTemplateInstance() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(clustertemplate.CreateInstanceEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter, r.clusterTemplateProvider, r.seedsGetter, r.clusterTemplateInstanceProviderGetter)),
		clustertemplate.DecodeCreateInstanceReq,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/rulegroups/{rulegroup_id} rulegroup getRuleGroup
//
//	Gets a specified rule group for the given cluster.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: RuleGroup
//	  401: empty
//	  403: empty
func (r Routing) getRuleGroup() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.RuleGroups(r.clusterProviderGetter, r.ruleGroupProviderGetter, r.seedsGetter),
			middleware.PrivilegedRuleGroups(r.clusterProviderGetter, r.ruleGroupProviderGetter, r.seedsGetter),
		)(rulegroup.GetEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		rulegroup.DecodeGetReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/rulegroups rulegroup listRuleGroups
//
//	Lists rule groups that belong to the given cluster
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []RuleGroup
//	  401: empty
//	  403: empty
func (r Routing) listRuleGroups() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.RuleGroups(r.clusterProviderGetter, r.ruleGroupProviderGetter, r.seedsGetter),
			middleware.PrivilegedRuleGroups(r.clusterProviderGetter, r.ruleGroupProviderGetter, r.seedsGetter),
		)(rulegroup.ListEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		rulegroup.DecodeListReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/clusters/{cluster_id}/rulegroups rulegroup createRuleGroup
//
//	Creates a rule group that will belong to the given cluster
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  201: RuleGroup
//	  401: empty
//	  403: empty
func (r Routing) createRuleGroup() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.RuleGroups(r.clusterProviderGetter, r.ruleGroupProviderGetter, r.seedsGetter),
			middleware.PrivilegedRuleGroups(r.clusterProviderGetter, r.ruleGroupProviderGetter, r.seedsGetter),
		)(rulegroup.CreateEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		rulegroup.DecodeCreateReq,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

// swagger:route PUT /api/v2/projects/{project_id}/clusters/{cluster_id}/rulegroups/{rulegroup_id} rulegroup updateRuleGroup
//
//	Updates the specified rule group for the given cluster.
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: RuleGroup
//	  401: empty
//	  403: empty
func (r Routing) updateRuleGroup() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.RuleGroups(r.clusterProviderGetter, r.ruleGroupProviderGetter, r.seedsGetter),
			middleware.PrivilegedRuleGroups(r.clusterProviderGetter, r.ruleGroupProviderGetter, r.seedsGetter),
		)(rulegroup.UpdateEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		rulegroup.DecodeUpdateReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/projects/{project_id}/clusters/{cluster_id}/rulegroups/{rulegroup_id} rulegroup deleteRuleGroup
//
//	Deletes the given rule group that belongs to the cluster.
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: empty
//	   401: empty
//	   403: empty
func (r Routing) deleteRuleGroup() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.RuleGroups(r.clusterProviderGetter, r.ruleGroupProviderGetter, r.seedsGetter),
			middleware.PrivilegedRuleGroups(r.clusterProviderGetter, r.ruleGroupProviderGetter, r.seedsGetter),
		)(rulegroup.DeleteEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		rulegroup.DecodeDeleteReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/clusters/{cluster_id}/externalccmmigration migrateClusterToExternalCCM
//
//	   Enable the migration to the external CCM for the given cluster
//
//		   Produces:
//	    - application/json
//
//	    Responses:
//	      default: errorResponse
//	      200: empty
//	      401: empty
//	      403: empty
func (r Routing) migrateClusterToExternalCCM() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.MigrateEndpointToExternalCCM(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter, r.kubermaticConfigGetter)),
		cluster.DecodeGetClusterReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/allowedregistries allowedregistry createAllowedRegistry
//
//	Creates a allowed registry
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  201: AllowedRegistry
//	  401: empty
//	  403: empty
func (r Routing) createAllowedRegistry() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(allowedregistry.CreateEndpoint(r.userInfoGetter, r.privilegedAllowedRegistryProvider)),
		allowedregistry.DecodeCreateAllowedRegistryRequest,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/allowedregistries allowedregistry listAllowedRegistries
//
//	List allowed registries.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []AllowedRegistry
//	  401: empty
//	  403: empty
func (r Routing) listAllowedRegistries() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(allowedregistry.ListEndpoint(r.userInfoGetter, r.privilegedAllowedRegistryProvider)),
		common.DecodeEmptyReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/allowedregistries/{allowed_registry} allowedregistries getAllowedRegistry
//
//	Get allowed registries specified by name
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AllowedRegistry
//	  401: empty
//	  403: empty
func (r Routing) getAllowedRegistry() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(allowedregistry.GetEndpoint(r.userInfoGetter, r.privilegedAllowedRegistryProvider)),
		allowedregistry.DecodeGetAllowedRegistryRequest,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/allowedregistries/{allowed_registry} allowedregistries deleteAllowedRegistry
//
//	Deletes the given allowed registry.
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: empty
//	   401: empty
//	   403: empty
func (r Routing) deleteAllowedRegistry() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(allowedregistry.DeleteEndpoint(r.userInfoGetter, r.privilegedAllowedRegistryProvider)),
		allowedregistry.DecodeGetAllowedRegistryRequest,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PATCH /api/v2/allowedregistries/{allowed_registry} allowedregistries patchAllowedRegistry
//
//	Patch a specified allowed registry
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: ConstraintTemplate
//	  401: empty
//	  403: empty
func (r Routing) patchAllowedRegistry() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(allowedregistry.PatchEndpoint(r.userInfoGetter, r.privilegedAllowedRegistryProvider)),
		allowedregistry.DecodePatchAllowedRegistryReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// Cluster Backup.
func (r Routing) createClusterBackup() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(clusterbackup.CreateEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		clusterbackup.DecodeCreateClusterBackupReq,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

func (r Routing) listClusterBackup() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(clusterbackup.ListEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		clusterbackup.DecodeListClusterBackupReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

func (r Routing) getClusterBackup() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(clusterbackup.GetEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		clusterbackup.DecodeGetClusterBackupReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

func (r Routing) deleteClusterBackup() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(clusterbackup.DeleteEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		clusterbackup.DecodeDeleteClusterBackupReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/clusters/{cluster_id}/clusterbackup/{cluster_backup}/downloadurl project postBackupDownloadUrl
//
//	Creates and get download url for a backup that belong to the given cluster
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  201: BackupDownloadUrl
//	  401: empty
//	  403: empty
func (r Routing) clusterBackupDownloadURL() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(clusterbackup.DownloadURLEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		clusterbackup.DecodeDownloadURLReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/clusters/{cluster_id}/backupstoragelocation backupstoragelocation createBackupStorageLocation
//
//	Creates a backup storage location which would be used for restoring backup of different clusters. Only available in Kubermatic Enterprise Edition
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: BackupStorageLocation
//	  401: empty
//	  403: empty
func (r Routing) createBackupStorageLocation() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter))(backupstoragelocation.CreateEndpoint(r.userInfoGetter, r.backupStorageProvider, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		backupstoragelocation.DecodeCreateBSLReq,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/backupstoragelocation  backupstoragelocation listBackupStorageLocation
//
//	List all the backup storage location objects present in the cluster. Only available in Kubermatic Enterprise Edition
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: BackupStorageLocationList
//	  401: empty
//	  403: empty
func (r Routing) listBackupStorageLocation() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter))(backupstoragelocation.ListEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		backupstoragelocation.DecodeListBSLReq,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/backupstoragelocation/{bsl_name} backupstoragelocation getBackupStorageLocation
//
//	Get a backup storage location object present in the cluster specified by bsl_name. Only available in Kubermatic Enterprise Edition
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: BackupStorageLocation
//	  401: empty
//	  403: empty
func (r Routing) getBackupStorageLocation() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter))(backupstoragelocation.GetEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		backupstoragelocation.DecodeGetBSLReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/projects/{project_id}/clusters/{cluster_id}/backupstoragelocation/{bsl_name} backupstoragelocation deleteBackupStorageLocation
//
//	Delete a backup storage location object present in the cluster specified by bsl_name. Only available in Kubermatic Enterprise Edition
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  401: empty
//	  403: empty
func (r Routing) deleteBackupStorageLocation() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter))(backupstoragelocation.DeleteEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		backupstoragelocation.DecodeDeleteBSLReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// Cluster Restore.
func (r Routing) createClusterRestore() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter))(clusterrestore.CreateEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		clusterrestore.DecodeCreateClusterRestoreReq,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

func (r Routing) listClusterRestore() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter))(clusterrestore.ListEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		clusterrestore.DecodeListClusterRestoreReq,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

func (r Routing) getClusterRestore() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter))(clusterrestore.GetEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		clusterrestore.DecodeGetRestoreBackupReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

func (r Routing) deleteClusterRestore() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter))(clusterrestore.DeleteEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		clusterrestore.DecodeDeleteClusterRestoreReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// Cluster backup schedule.
func (r Routing) createClusterBackupSchedule() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter))(clusterbackupschedule.CreateEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		clusterbackupschedule.DecodeCreateClusterBackupScheduleReq,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

func (r Routing) listClusterBackupSchedule() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter))(clusterbackupschedule.ListEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		clusterbackupschedule.DecodeListClusterBackupScheduleReq,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

func (r Routing) getClusterBackupSchedule() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter))(clusterbackupschedule.GetEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		clusterbackupschedule.DecodeGetRestoreBackupConfigReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

func (r Routing) deleteClusterBackupSchedule() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter))(clusterbackupschedule.DeleteEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		clusterbackupschedule.DecodeDeleteClusterBackupScheduleReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusterbackupstoragelocation project listClusterBackupStorageLocation
//
//	List cluster backup storage location for a given project
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []ClusterBackupStorageLocation
//	  401: empty
//	  403: empty
func (r Routing) listProjectCBSL() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(storagelocation.ListCBSLEndpoint(r.userInfoGetter, r.backupStorageProvider, r.projectProvider)), storagelocation.DecodeListProjectCBSLReq, handler.EncodeJSON, r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusterbackupstoragelocation/{cbsl_name} project getClusterBackupStorageLocation
//
//	Gets a cluster backup storage location for a given project based on its name
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: ClusterBackupStorageLocation
//	  401: empty
//	  403: empty
func (r Routing) getCBSL() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(storagelocation.GetCBSLEndpoint(r.userInfoGetter, r.backupStorageProvider, r.projectProvider)), storagelocation.DecodeGetCBSLReq, handler.EncodeJSON, r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusterbackupstoragelocation/{cbsl_name}/bucketobjects project listClusterBackupStorageLocationBucketObjects
//
//	List objects from bucket of a cluster backup storage location for a given project based on its name
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: BackupStorageLocationBucketObjectList
//	  401: empty
//	  403: empty
func (r Routing) listCBSLBucketObjects() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(storagelocation.ListCBSLBucketObjectsEndpoint(r.userInfoGetter, r.backupStorageProvider, r.projectProvider)), storagelocation.DecodeListCBSLBucketObjectsReq, handler.EncodeJSON, r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusterbackupstoragelocation/{cbsl_name}/credentials project getClusterBackupStorageLocationCredentials
//
//	Get credentials of a cluster backup storage location for a given project based on its name
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: S3BackupCredentials
//	  401: empty
//	  403: empty
func (r Routing) getCBSLCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(storagelocation.GetCBSLCredentialsEndpoint(r.userInfoGetter, r.backupStorageProvider, r.projectProvider)), storagelocation.DecodeGetCBSLCredentialsReq, handler.EncodeJSON, r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/clusterbackupstoragelocation project createClusterBackupStorageLocation
//
//	Creates a cluster backup storage location that will belong to the given project
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  201: ClusterBackupStorageLocation
//	  401: empty
//	  403: empty
func (r Routing) createCBSL() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(storagelocation.CreateCBSLEndpoint(r.userInfoGetter, r.backupStorageProvider, r.projectProvider, r.settingsProvider)), storagelocation.DecodeCreateCBSLReq, handler.EncodeJSON, r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/projects/{project_id}/clusterbackupstoragelocation/{cbsl_name} project deleteClusterBackupStorageLocation
//
//	Deletes a cluster backup storage location for a given project based on its name
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  401: empty
//	  403: empty
func (r Routing) deleteCBSL() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(storagelocation.DeleteCBSLEndpoint(r.userInfoGetter, r.backupStorageProvider, r.projectProvider)), storagelocation.DecodeDeleteCBSLReq, handler.EncodeJSON, r.defaultServerOptions()...,
	)
}

// swagger:route PATCH /api/v2/projects/{project_id}/clusterbackupstoragelocation/{cbsl_name} project patchClusterBackupStorageLocation
//
//	Patches a cluster backup storage location for a given project based on its name
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: ClusterBackupStorageLocation
//	  401: empty
//	  403: empty
func (r Routing) patchCBSL() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(storagelocation.PatchCBSLEndpoint(r.userInfoGetter, r.backupStorageProvider, r.projectProvider)), storagelocation.DecodePatchCBSLReq, handler.EncodeJSON, r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/clusters/{cluster_id}/etcdbackupconfigs etcdbackupconfig createEtcdBackupConfig
//
//	Creates a etcd backup config that will belong to the given cluster
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  201: EtcdBackupConfig
//	  401: empty
//	  403: empty
func (r Routing) createEtcdBackupConfig() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.EtcdBackupConfig(r.clusterProviderGetter, r.etcdBackupConfigProviderGetter, r.seedsGetter),
			middleware.PrivilegedEtcdBackupConfig(r.clusterProviderGetter, r.etcdBackupConfigProviderGetter, r.seedsGetter),
		)(etcdbackupconfig.CreateEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		etcdbackupconfig.DecodeCreateEtcdBackupConfigReq,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/etcdbackupconfigs/{ebc_id} etcdbackupconfig getEtcdBackupConfig
//
//	Gets a etcd backup config for a given cluster based on its id
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: EtcdBackupConfig
//	  401: empty
//	  403: empty
func (r Routing) getEtcdBackupConfig() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.EtcdBackupConfig(r.clusterProviderGetter, r.etcdBackupConfigProviderGetter, r.seedsGetter),
			middleware.PrivilegedEtcdBackupConfig(r.clusterProviderGetter, r.etcdBackupConfigProviderGetter, r.seedsGetter),
		)(etcdbackupconfig.GetEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		etcdbackupconfig.DecodeGetEtcdBackupConfigReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/etcdbackupconfigs etcdbackupconfig listEtcdBackupConfig
//
//	List etcd backup configs for a given cluster
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []EtcdBackupConfig
//	  401: empty
//	  403: empty
func (r Routing) listEtcdBackupConfig() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.EtcdBackupConfig(r.clusterProviderGetter, r.etcdBackupConfigProviderGetter, r.seedsGetter),
			middleware.PrivilegedEtcdBackupConfig(r.clusterProviderGetter, r.etcdBackupConfigProviderGetter, r.seedsGetter),
		)(etcdbackupconfig.ListEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		etcdbackupconfig.DecodeListEtcdBackupConfigReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/projects/{project_id}/clusters/{cluster_id}/etcdbackupconfigs/{ebc_id} etcdbackupconfig deleteEtcdBackupConfig
//
//	Deletes a etcd backup config for a given cluster based on its id
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  401: empty
//	  403: empty
func (r Routing) deleteEtcdBackupConfig() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.EtcdBackupConfig(r.clusterProviderGetter, r.etcdBackupConfigProviderGetter, r.seedsGetter),
			middleware.PrivilegedEtcdBackupConfig(r.clusterProviderGetter, r.etcdBackupConfigProviderGetter, r.seedsGetter),
		)(etcdbackupconfig.DeleteEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		etcdbackupconfig.DecodeGetEtcdBackupConfigReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PATCH /api/v2/projects/{project_id}/clusters/{cluster_id}/etcdbackupconfigs/{ebc_id} etcdbackupconfig patchEtcdBackupConfig
//
//	Patches a etcd backup config for a given cluster based on its id
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: EtcdBackupConfig
//	  401: empty
//	  403: empty
func (r Routing) patchEtcdBackupConfig() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.EtcdBackupConfig(r.clusterProviderGetter, r.etcdBackupConfigProviderGetter, r.seedsGetter),
			middleware.PrivilegedEtcdBackupConfig(r.clusterProviderGetter, r.etcdBackupConfigProviderGetter, r.seedsGetter),
		)(etcdbackupconfig.PatchEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		etcdbackupconfig.DecodePatchEtcdBackupConfigReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/etcdbackupconfigs etcdbackupconfig listProjectEtcdBackupConfig
//
//	List etcd backup configs for a given project
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []EtcdBackupConfig
//	  401: empty
//	  403: empty
func (r Routing) listProjectEtcdBackupConfig() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.EtcdBackupConfigProject(r.etcdBackupConfigProjectProviderGetter, r.seedsGetter),
			middleware.PrivilegedEtcdBackupConfigProject(r.etcdBackupConfigProjectProviderGetter, r.seedsGetter),
		)(etcdbackupconfig.ProjectListEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		etcdbackupconfig.DecodeListProjectEtcdBackupConfigReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/clusters/{cluster_id}/etcdrestores etcdrestore createEtcdRestore
//
//	Creates a etcd backup restore for a given cluster
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  201: EtcdBackupConfig
//	  401: empty
//	  403: empty
func (r Routing) createEtcdRestore() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.EtcdRestore(r.clusterProviderGetter, r.etcdRestoreProviderGetter, r.seedsGetter),
			middleware.PrivilegedEtcdRestore(r.clusterProviderGetter, r.etcdRestoreProviderGetter, r.seedsGetter),
		)(etcdrestore.CreateEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		etcdrestore.DecodeCreateEtcdRestoreReq,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/etcdrestores/{er_name} etcdrestore getEtcdRestore
//
//	Gets a etcd backup restore for a given cluster based on its name
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: EtcdRestore
//	  401: empty
//	  403: empty
func (r Routing) getEtcdRestore() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.EtcdRestore(r.clusterProviderGetter, r.etcdRestoreProviderGetter, r.seedsGetter),
			middleware.PrivilegedEtcdRestore(r.clusterProviderGetter, r.etcdRestoreProviderGetter, r.seedsGetter),
		)(etcdrestore.GetEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		etcdrestore.DecodeGetEtcdRestoreReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/etcdrestores etcdrestore listEtcdRestore
//
//	List etcd backup restores for a given cluster
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []EtcdRestore
//	  401: empty
//	  403: empty
func (r Routing) listEtcdRestore() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.EtcdRestore(r.clusterProviderGetter, r.etcdRestoreProviderGetter, r.seedsGetter),
			middleware.PrivilegedEtcdRestore(r.clusterProviderGetter, r.etcdRestoreProviderGetter, r.seedsGetter),
		)(etcdrestore.ListEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		etcdrestore.DecodeListEtcdRestoreReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/projects/{project_id}/clusters/{cluster_id}/etcdrestores/{er_name} etcdrestore deleteEtcdRestore
//
//	Deletes a etcd restore config for a given cluster based on its name
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  401: empty
//	  403: empty
//	  409: errorResponse
func (r Routing) deleteEtcdRestore() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.EtcdRestore(r.clusterProviderGetter, r.etcdRestoreProviderGetter, r.seedsGetter),
			middleware.PrivilegedEtcdRestore(r.clusterProviderGetter, r.etcdRestoreProviderGetter, r.seedsGetter),
		)(etcdrestore.DeleteEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		etcdrestore.DecodeGetEtcdRestoreReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/etcdrestores etcdrestore listProjectEtcdRestore
//
//	List etcd backup restores for a given project
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []EtcdRestore
//	  401: empty
//	  403: empty
func (r Routing) listProjectEtcdRestore() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.EtcdRestoreProject(r.etcdRestoreProjectProviderGetter, r.seedsGetter),
			middleware.PrivilegedEtcdRestoreProject(r.etcdRestoreProjectProviderGetter, r.seedsGetter),
		)(etcdrestore.ProjectListEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		etcdrestore.DecodeListProjectEtcdRestoreReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PUT /api/v2/seeds/{seed_name}/backupcredentials backupcredentials createOrUpdateBackupCredentials
//
//	Creates or updates backup credentials for a given seed
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  401: empty
//	  403: empty
func (r Routing) createOrUpdateBackupCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.BackupCredentials(r.backupCredentialsProviderGetter, r.seedsGetter),
		)(backupcredentials.CreateOrUpdateEndpoint(r.userInfoGetter, r.seedsGetter, r.seedProvider)),
		backupcredentials.DecodeBackupCredentialsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/mlaadminsetting mlaadminsetting getMLAAdminSetting
//
//	Gets MLA Admin settings for the given cluster.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: MLAAdminSetting
//	  401: empty
//	  403: empty
func (r Routing) getMLAAdminSetting() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.PrivilegedMLAAdminSetting(r.clusterProviderGetter, r.privilegedMLAAdminSettingProviderGetter, r.seedsGetter),
		)(mlaadminsetting.GetEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		mlaadminsetting.DecodeGetReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/clusters/{cluster_id}/mlaadminsetting mlaadminsetting createMLAAdminSetting
//
//	Creates MLA admin setting that will belong to the given cluster
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  201: MLAAdminSetting
//	  401: empty
//	  403: empty
func (r Routing) createMLAAdminSetting() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.PrivilegedMLAAdminSetting(r.clusterProviderGetter, r.privilegedMLAAdminSettingProviderGetter, r.seedsGetter),
		)(mlaadminsetting.CreateEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		mlaadminsetting.DecodeCreateReq,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

// swagger:route PUT /api/v2/projects/{project_id}/clusters/{cluster_id}/mlaadminsetting mlaadminsetting updateMLAAdminSetting
//
//	Updates the MLA admin setting for the given cluster.
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: MLAAdminSetting
//	  401: empty
//	  403: empty
func (r Routing) updateMLAAdminSetting() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.PrivilegedMLAAdminSetting(r.clusterProviderGetter, r.privilegedMLAAdminSettingProviderGetter, r.seedsGetter),
		)(mlaadminsetting.UpdateEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		mlaadminsetting.DecodeUpdateReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/projects/{project_id}/clusters/{cluster_id}/mlaadminsetting mlaadminsetting deleteMLAAdminSetting
//
//	Deletes the MLA admin setting that belongs to the cluster.
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: empty
//	   401: empty
//	   403: empty
func (r Routing) deleteMLAAdminSetting() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.PrivilegedMLAAdminSetting(r.clusterProviderGetter, r.privilegedMLAAdminSettingProviderGetter, r.seedsGetter),
		)(mlaadminsetting.DeleteEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		mlaadminsetting.DecodeDeleteReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/users user listUser
//
//	List users
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []User
//	  401: empty
//	  403: empty
func (r Routing) listUser() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(user.ListEndpoint(r.userInfoGetter, r.userProvider)),
		common.DecodeEmptyReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/featuregates get status of feature gates
//
//	Status of feature gates
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: FeatureGates
//	  401: errorResponse
//	  403: errorResponse
func (r Routing) getFeatureGates() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(featuregates.GetEndpoint(r.featureGatesProvider)),
		common.DecodeEmptyReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/userclusterconfig/admissionplugins userClusterConfig getAdmissionPluginsConfiguration
//
//	Get admission plugins configuration
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: UserClusterAdmissionPluginsConfiguration
//	  401: errorResponse
//	  403: errorResponse
func (r Routing) getAdmissionPluginsConfiguration() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(userclusterconfig.GetAdmissionPluginsConfiguration(r.userClusterConfigProvider)),
		common.DecodeEmptyReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PATCH /api/v2/userclusterconfig/admissionplugins userClusterConfig updateAdmissionPluginsConfiguration
//
//	Update admission plugins configuration
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: UserClusterAdmissionPluginsConfiguration
//	  401: errorResponse
//	  403: errorResponse
func (r Routing) updateAdmissionPluginsConfiguration() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(userclusterconfig.UpdateAdmissionPluginsConfiguration(r.userInfoGetter, r.userClusterConfigProvider)),
		userclusterconfig.DecodeUpdateAdmissionPlugins,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/gke/clusters project listGKEClusters
//
// Lists GKE clusters.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GKEClusterList
func (r Routing) listGKEClusters() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.GKEClustersEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.presetProvider, false)),
		externalcluster.DecodeGKEProjectCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/gke/images gke listGKEImages
//
// Lists GKE image types
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GKEImageList
func (r Routing) listGKEImages() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.GKEImagesEndpoint(r.presetProvider, r.userInfoGetter, false)),
		externalcluster.DecodeGKEVMReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/gke/zones gke listGKEZones
//
// Lists GKE zones
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GKEZoneList
func (r Routing) listGKEZones() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.GKEZonesEndpoint(r.presetProvider, r.userInfoGetter, false)),
		externalcluster.DecodeGKECommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/gke/vmsizes gke listGKEVMSizes
//
// Lists GKE vmsizes
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GCPMachineSizeList
func (r Routing) listGKEVMSizes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.GKEVMSizesEndpoint(r.presetProvider, r.userInfoGetter, false)),
		externalcluster.DecodeGKEVMReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/gke/disktypes gke listGKEDiskTypes
//
// Gets GKE machine disk types.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GKEDiskTypeList
func (r Routing) listGKEDiskTypes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.GKEDiskTypesEndpoint(r.presetProvider, r.userInfoGetter, false)),
		externalcluster.DecodeGKEVMReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/gke/versions gke listGKEVersions
//
// Lists GKE versions
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []MasterVersion
func (r Routing) listGKEVersions() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.GKEVersionsEndpoint(r.presetProvider, r.userInfoGetter, false)),
		externalcluster.DecodeGKEVersionsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/gke/validatecredentials gke validateGKECredentials
//
// Validates GKE credentials
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
func (r Routing) validateGKECredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.GKEValidateCredentialsEndpoint(r.presetProvider, r.userInfoGetter, false)),
		externalcluster.DecodeGKECommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/eks/validatecredentials eks validateEKSCredentials
//
// Validates EKS credentials
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
func (r Routing) validateEKSCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.EKSValidateCredentialsEndpoint(r.presetProvider, r.userInfoGetter, false)),
		externalcluster.DecodeEKSRegionReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/providers/eks/instancetypes eks listEKSInstanceTypesNoCredentials
//
//	Gets the EKS Instance types for node group based on architecture.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: EKSInstanceTypeList
//	  401: empty
//	  403: empty
func (r Routing) listEKSInstanceTypesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.EKSInstanceTypesWithClusterCredentialsEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider, r.settingsProvider)),
		externalcluster.DecodeEKSNoCredentialSizeReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/providers/eks/subnets eks listEKSSubnetsNoCredentials
//
//	Gets the EKS Subnets for node group.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: EKSSubnetList
//	  401: empty
//	  403: empty
func (r Routing) listEKSSubnetsNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.EKSSubnetsWithClusterCredentialsEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider, r.settingsProvider)),
		externalcluster.DecodeEKSSubnetsNoCredentialReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/providers/eks/vpcs eks listEKSVPCsNoCredentials
//
//	Gets the EKS vpc's for node group.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: EKSVPCList
//	  401: empty
//	  403: empty
func (r Routing) listEKSVPCsNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.EKSVPCsWithClusterCredentialsEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider, r.settingsProvider)),
		externalcluster.DecodeEKSNoCredentialReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/providers/eks/noderoles eks listEKSNodeRolesNoCredentials
//
//		List EKS Node IAM Roles.
//
//	    Produces:
//	    - application/json
//
//	    Responses:
//	      default: errorResponse
//	      200: EKSNodeRoleList
//	      401: empty
//	      403: empty
func (r Routing) listEKSNodeRolesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.EKSNodeRolesWithClusterCredentialsEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider, r.settingsProvider)),
		externalcluster.DecodeEKSNoCredentialReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/aks/validatecredentials aks validateAKSCredentials
//
// Validates AKS credentials
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
func (r Routing) validateAKSCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.AKSValidateCredentialsEndpoint(r.presetProvider, r.userInfoGetter, false)),
		externalcluster.DecodeAKSCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/aks/vmsizes aks listAKSVMSizes
//
// List AKS available VM sizes in an Azure region.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AKSVMSizeList
func (r Routing) listAKSVMSizes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListAKSVMSizesEndpoint(r.presetProvider, r.userInfoGetter, false)),
		externalcluster.DecodeAKSVMSizesReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/aks/resourcegroups aks listAKSResourceGroups
//
//	List resource groups in an Azure subscription.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AzureResourceGroupList
func (r Routing) listAKSResourceGroups() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListAKSResourceGroupsEndpoint(r.presetProvider, r.userInfoGetter, false)),
		externalcluster.DecodeAKSCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/aks/locations aks listAKSLocations
//
// List AKS recommended Locations.
//
//	    Produces:
//	    - application/json
//
//	    Responses:
//		 default: errorResponse
//		 200: AKSLocationList
func (r Routing) listAKSLocations() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListAKSLocationsEndpoint(r.presetProvider, r.userInfoGetter, false)),
		externalcluster.DecodeAKSCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/aks/modes aks listAKSNodePoolModes
//
//	Gets the AKS node pool modes.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AKSNodePoolModes
//	  401: empty
//	  403: empty
func (r Routing) listAKSNodePoolModes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.AKSNodePoolModesEndpoint()),
		common.DecodeEmptyReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/aks/versions aks listAKSVersions
//
// Lists AKS versions
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []MasterVersion
func (r Routing) listAKSVersions() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.AKSVersionsEndpoint(r.kubermaticConfigGetter, r.externalClusterProvider)),
		common.DecodeEmptyReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/eks/clusters project listEKSClusters
//
// Lists EKS clusters
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: EKSClusterList
func (r Routing) listEKSClusters() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListEKSClustersEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.presetProvider)),
		externalcluster.DecodeEKSProjectRegionReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/eks/vpcs eks listEKSVPCS
//
// Lists EKS vpc's
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: EKSVPCList
func (r Routing) listEKSVPCS() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListEKSVPCEndpoint(r.userInfoGetter, r.presetProvider, false)),
		externalcluster.DecodeEKSRegionReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/eks/subnets eks listEKSSubnets
//
// Lists EKS subnet list.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: EKSSubnetList
func (r Routing) listEKSSubnets() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListEKSSubnetsEndpoint(r.userInfoGetter, r.presetProvider, false)),
		externalcluster.DecodeEKSVPCReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/eks/securitygroups eks listEKSSecurityGroups
//
//	List EKS securitygroup list.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: EKSSecurityGroupList
//	  401: empty
//	  403: empty
func (r Routing) listEKSSecurityGroups() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListEKSSecurityGroupsEndpoint(r.userInfoGetter, r.presetProvider, false)),
		externalcluster.DecodeEKSVPCReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/eks/regions eks listEKSRegions
//
//	List EKS regions.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []EKSRegionList
//	  401: empty
//	  403: empty
func (r Routing) listEKSRegions() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListEKSRegionsEndpoint(r.userInfoGetter, r.presetProvider, false)),
		externalcluster.DecodeEKSCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/eks/clusterroles eks listEKSClusterRoles
//
//	List EKS Cluster Service Roles.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: EKSClusterRoleList
//	  401: empty
//	  403: empty
func (r Routing) listEKSClusterRoles() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListEKSClusterRolesEndpoint(r.userInfoGetter, r.presetProvider, false)),
		externalcluster.DecodeEKSCommonReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/eks/versions eks listEKSVersions
//
// Lists EKS versions
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []MasterVersion
func (r Routing) listEKSVersions() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.EKSVersionsEndpoint(r.kubermaticConfigGetter, r.externalClusterProvider)),
		common.DecodeEmptyReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/eks/amitypes eks listEKSAMITypes
//
//	Gets the EKS AMI types for node group.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: EKSAMITypeList
//	  401: empty
//	  403: empty
func (r Routing) listEKSAMITypes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.EKSAMITypesEndpoint()),
		common.DecodeEmptyReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/eks/capacitytypes eks listEKSCapacityTypes
//
//	Gets the EKS Capacity types for node group.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: EKSCapacityTypeList
//	  401: empty
//	  403: empty
func (r Routing) listEKSCapacityTypes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.EKSCapacityTypesEndpoint()),
		common.DecodeEmptyReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/providers/aks/clusters project listAKSClusters
//
// Lists AKS clusters
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AKSClusterList
func (r Routing) listAKSClusters() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListAKSClustersEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.presetProvider)),
		externalcluster.DecodeAKSClusterListReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/kubevirt/instancetypes kubevirt listKubeVirtInstancetypes
//
// Lists available KubeVirt VirtualMachineInstancetype.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: VirtualMachineInstancetypeList
func (r Routing) listKubeVirtInstancetypes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.KubeVirtInstancetypesEndpoint(r.presetProvider, r.userInfoGetter, r.seedsGetter, r.settingsProvider, false)),
		provider.DecodeKubeVirtGenericReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/kubevirt/preferences kubevirt listKubeVirtPreferences
//
// Lists available KubeVirt VirtualMachinePreference.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: VirtualMachinePreferenceList
func (r Routing) listKubeVirtPreferences() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.KubeVirtPreferencesEndpoint(r.presetProvider, r.userInfoGetter, r.settingsProvider, r.seedsGetter, false)),
		provider.DecodeKubeVirtGenericReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/kubevirt/storageclasses kubevirt listKubeVirtStorageClasses
//
// Lists available K8s StorageClasses in the Kubevirt cluster.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: StorageClassList
func (r Routing) listKubevirtStorageClasses() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(provider.KubeVirtStorageClassesEndpoint(r.presetProvider, r.userInfoGetter, r.seedsGetter, false)),
		provider.DecodeKubeVirtGenericReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// getExternalClusterKubeconfig returns the kubeconfig for the external cluster.
// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/kubeconfig project getExternalClusterKubeconfig
//
//	Gets the kubeconfig for the specified external cluster.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: Kubeconfig
//	  401: empty
//	  403: empty
func (r Routing) getExternalClusterKubeconfig() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.GetKubeconfigEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider, r.settingsProvider)),
		externalcluster.DecodeGetReq,
		cluster.EncodeKubeconfig,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/seeds/{seed_name}/rulegroups/{rulegroup_id} rulegroup getAdminRuleGroup
//
//	Gets a specified rule group for a given Seed.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: RuleGroup
//	  401: empty
//	  403: empty
func (r Routing) getAdminRuleGroup() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.PrivilegedRuleGroups(r.clusterProviderGetter, r.ruleGroupProviderGetter, r.seedsGetter),
		)(rulegroupadmin.GetEndpoint(r.userInfoGetter)),
		rulegroupadmin.DecodeGetReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/seeds/{seed_name}/rulegroups rulegroup listAdminRuleGroups
//
//	Lists rule groups that belong to a given Seed.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []RuleGroup
//	  401: empty
//	  403: empty
func (r Routing) listAdminRuleGroups() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.PrivilegedRuleGroups(r.clusterProviderGetter, r.ruleGroupProviderGetter, r.seedsGetter),
		)(rulegroupadmin.ListEndpoint(r.userInfoGetter)),
		rulegroupadmin.DecodeListReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/seeds/{seed_name}/rulegroups rulegroup createAdminRuleGroup
//
//	Creates a rule group that will belong to the given Seed
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  201: RuleGroup
//	  401: empty
//	  403: empty
func (r Routing) createAdminRuleGroup() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.PrivilegedRuleGroups(r.clusterProviderGetter, r.ruleGroupProviderGetter, r.seedsGetter),
		)(rulegroupadmin.CreateEndpoint(r.userInfoGetter)),
		rulegroupadmin.DecodeCreateReq,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

// swagger:route PUT /api/v2/seeds/{seed_name}/rulegroups/{rulegroup_id} rulegroup updateAdminRuleGroup
//
//	Updates the specified rule group for the given Seed.
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: RuleGroup
//	  401: empty
//	  403: empty
func (r Routing) updateAdminRuleGroup() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.PrivilegedRuleGroups(r.clusterProviderGetter, r.ruleGroupProviderGetter, r.seedsGetter),
		)(rulegroupadmin.UpdateEndpoint(r.userInfoGetter)),
		rulegroupadmin.DecodeUpdateReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/seeds/{seed_name}/rulegroups/{rulegroup_id} rulegroup deleteAdminRuleGroup
//
//	Deletes the given rule group that belongs to the Seed.
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: empty
//	   401: empty
//	   403: empty
func (r Routing) deleteAdminRuleGroup() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.PrivilegedRuleGroups(r.clusterProviderGetter, r.ruleGroupProviderGetter, r.seedsGetter),
		)(rulegroupadmin.DeleteEndpoint(r.userInfoGetter)),
		rulegroupadmin.DecodeDeleteReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PATCH /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/machinedeployments/{machinedeployment_id} project patchExternalClusterMachineDeployments
//
//	Patches the given cluster using JSON Merge Patch method
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: ExternalClusterMachineDeployment
//	  401: empty
//	  403: empty
func (r Routing) patchExternalClusterMachineDeployments() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.PatchMachineDeploymentEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider, r.settingsProvider)),
		externalcluster.DecodePatchMachineDeploymentReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/machinedeployments/{machinedeployment_id} project getExternalClusterMachineDeployment
//
//	Gets an external cluster machine deployments.
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: ExternalClusterMachineDeployment
//	   401: empty
//	   403: empty
func (r Routing) getExternalClusterMachineDeployment() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.GetMachineDeploymentEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider)),
		externalcluster.DecodeGetMachineDeploymentReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/machinedeployments/{machinedeployment_id}/upgrades project getExternalClusterMachineDeploymentUpgrades
//
//	Gets an external cluster machine deployments upgrade versions.
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: []MasterVersion
//	   401: empty
//	   403: empty
func (r Routing) getExternalClusterMachineDeploymentUpgrades() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.GetMachineDeploymentUpgradesEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider)),
		externalcluster.DecodeGetMachineDeploymentReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/machinedeployments/{machinedeployment_id}/nodes project listExternalClusterMachineDeploymentNodes
//
//	Gets an external cluster machine deployment nodes.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []ExternalClusterNode
//	  401: empty
//	  403: empty
func (r Routing) listExternalClusterMachineDeploymentNodes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListMachineDeploymentNodesEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider)),
		externalcluster.DecodeListMachineDeploymentNodesReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/machinedeployments/{machinedeployment_id}/nodes/metrics project listExternalClusterMachineDeploymentMetrics
//
//	List an external cluster machine deployment metrics.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []NodeMetric
//	  401: empty
//	  403: empty
func (r Routing) listExternalClusterMachineDeploymentMetrics() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListMachineDeploymentMetricsEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider)),
		externalcluster.DecodeGetMachineDeploymentReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/machinedeployments/{machinedeployment_id}/nodes/events project listExternalClusterMachineDeploymentEvents
//
//	List an external cluster machine deployment events.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []Event
//	  401: empty
//	  403: empty
func (r Routing) listExternalClusterMachineDeploymentEvents() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.ListMachineDeploymentEventsEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider)),
		externalcluster.DecodeListMachineDeploymentNodesEvents,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/providers/aks/versions aks listAKSNodeVersionsNoCredentials
//
//	Gets AKS nodepool available versions.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []MasterVersion
//	  401: empty
//	  403: empty
func (r Routing) listAKSNodeVersionsNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.AKSNodeVersionsWithClusterCredentialsEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider, r.settingsProvider)),
		externalcluster.DecodeGetReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/providers/aks/vmsizes aks listAKSVMSizesNoCredentials
//
//	Gets AKS available VM sizes in an Azure region.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: AKSVMSizeList
//	  401: empty
//	  403: empty
func (r Routing) listAKSVMSizesNoCredentials() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.AKSSizesWithClusterCredentialsEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider, r.settingsProvider)),
		externalcluster.DecodeAKSNoCredentialReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/providers/gke/images gke listGKEClusterImages
//
//	Gets GKE cluster images.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GKEImageList
//	  401: empty
//	  403: empty
func (r Routing) listGKEClusterImages() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.GKEImagesWithClusterCredentialsEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider, r.settingsProvider)),
		externalcluster.DecodeGetReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/providers/gke/zones gke listGKEClusterZones
//
//	Gets GKE cluster zones.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GKEZoneList
//	  401: empty
//	  403: empty
func (r Routing) listGKEClusterZones() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.GKEZonesWithClusterCredentialsEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider, r.settingsProvider)),
		externalcluster.DecodeGetReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/providers/gke/sizes gke listGKEClusterSizes
//
//	Gets GKE cluster machine sizes.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GCPMachineSizeList
//	  401: empty
//	  403: empty
func (r Routing) listGKEClusterSizes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.GKESizesWithClusterCredentialsEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider, r.settingsProvider)),
		externalcluster.DecodeGetReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/kubernetes/clusters/{cluster_id}/providers/gke/disktypes gke listGKEClusterDiskTypes
//
//	Gets GKE cluster machine disk types.
//
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GCPDiskTypeList
//	  401: empty
//	  403: empty
func (r Routing) listGKEClusterDiskTypes() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(externalcluster.GKEDiskTypesWithClusterCredentialsEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider, r.externalClusterProvider, r.privilegedExternalClusterProvider, r.settingsProvider)),
		externalcluster.DecodeGetReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/backupdestinations project getBackupDestinationNames
//
//	Gets possible backup destination names for a cluster
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: BackupDestinationNames
//	   401: empty
//	   403: empty
func (r Routing) getBackupDestinationNames() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(backupdestinations.GetEndpoint(r.projectProvider, r.privilegedProjectProvider, r.seedsGetter, r.userInfoGetter)),
		backupdestinations.DecodeGetBackupDestinationNamesReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/cni/{cni_plugin_type}/versions cniversion listVersionsByCNIPlugin
//
// Lists all CNI Plugin versions that are supported for a given CNI plugin type
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: CNIVersions
//	  401: empty
//	  403: empty
func (r Routing) listVersionsByCNIPlugin() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(cniversion.ListVersions()),
		cniversion.DecodeListCNIPluginVersions,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/cniversions project listCNIPluginVersionsForCluster
//
// Lists CNI plugin versions for a given cluster.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: CNIVersions
//	  401: empty
//	  403: empty
func (r Routing) listCNIPluginVersionsForCluster() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cniversion.ListVersionsForCluster(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		cniversion.DecodeListCNIPluginVersionsForClusterReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/{provider_name}/dc/{dc}/networkdefaults networkdefaults getNetworkDefaults
//
//	Retrieves the cluster networking defaults for the given provider and datacenter.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: NetworkDefaults
//	  401: empty
//	  403: empty
func (r Routing) getNetworkDefaults() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(networkdefaults.GetNetworkDefaultsEndpoint(r.seedsGetter, r.userInfoGetter, r.kubermaticConfigGetter)),
		networkdefaults.DecodeGetNetworkDefaultsReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/providers/{provider_name}/dc/{dc}/defaultcluster defaultCluster getDefaultCluster
//
//	Retrieves the default cluster spec for the given provider and datacenter.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: Cluster
//	  401: empty
//	  403: empty
func (r Routing) getDefaultCluster() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(clusterdefault.GetDefaultClusterEndpoint(r.seedsGetter, r.userInfoGetter, r.kubermaticConfigGetter)),
		clusterdefault.DecodeGetDefaultClusterReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/kubeconfig/secret createOIDCKubeconfigSecret
//
//	Starts OIDC flow and generates kubeconfig, the generated config
//	contains OIDC provider authentication info. The kubeconfig is stored in the secret.
//
//	Produces:
//	- application/json
//	- text/html
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  201: empty
//	  401: empty
//	  403: empty
func (r Routing) createOIDCKubeconfigSecret() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.UserInfoUnauthorized(r.userProjectMapper, r.userProvider),
			middleware.OIDCProviders(r.clusterProviderGetter, r.oidcIssuerVerifierProviderGetter, r.seedsGetter),
		)(webterminal.CreateOIDCKubeconfigSecretEndpoint(r.projectProvider, r.privilegedProjectProvider, r.settingsProvider)),
		webterminal.DecodeCreateOIDCKubeconfig,
		webterminal.EncodeOIDCKubeconfig,
		append(r.defaultServerOptions(), httptransport.ServerErrorEncoder(handlerauth.OIDCCallbackErrorEncoder))...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/quota project getProjectQuota
//
//	Returns Resource Quota for a given project.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: ResourceQuota
//	  401: empty
//	  403: empty
func (r Routing) getProjectQuota() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(resourcequota.GetForProjectEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter, r.resourceQuotaProvider)),
		common.DecodeGetProject,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/quotacalculation project calculateProjectResourceQuotaUpdate
//
//	Calculates the projects resource quota updated by the given resources.
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: ResourceQuotaUpdateCalculation
//	  401: empty
//	  403: empty
func (r Routing) calculateProjectResourceQuotaUpdate() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(resourcequota.CalculateProjectQuotaUpdateEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter, r.resourceQuotaProvider)),
		resourcequota.DecodeCalculateProjectResourceQuotaUpdateReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/quotas/{quota_name} resourceQuota admin getResourceQuota
//
//	Gets a specific Resource Quota.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: ResourceQuota
//	  401: empty
//	  403: empty
func (r Routing) getResourceQuota() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(resourcequota.GetResourceQuotaEndpoint(r.userInfoGetter, r.resourceQuotaProvider, r.privilegedProjectProvider)),
		resourcequota.DecodeResourceQuotasReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/quotas resourceQuota admin listResourceQuotas
//
//	 Gets a Resource Quota list. If `accumulate` is set to `true` then all the quota's quotas and global usage are accumulated and a `totalquota` is returned.
//
//			Produces:
//			- application/json
//
//			Responses:
//			  default: errorResponse
//			  200: []ResourceQuota
//			  401: empty
//			  403: empty
func (r Routing) listResourceQuotas() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(resourcequota.ListResourceQuotasEndpoint(r.userInfoGetter, r.resourceQuotaProvider, r.projectProvider)),
		resourcequota.DecodeListResourceQuotasReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/quotas resourceQuota admin createResourceQuota
//
//	Creates a new Resource Quota.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  201: empty
//	  401: empty
//	  403: empty
func (r Routing) createResourceQuota() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(resourcequota.CreateResourceQuotaEndpoint(r.userInfoGetter, r.resourceQuotaProvider)),
		resourcequota.DecodeCreateResourceQuotasReq,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

// swagger:route PUT /api/v2/quotas/{quota_name} resourceQuota admin putResourceQuota
//
//	Updates an existing Resource Quota.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  401: empty
//	  403: empty
func (r Routing) putResourceQuota() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(resourcequota.PutResourceQuotaEndpoint(r.userInfoGetter, r.resourceQuotaProvider)),
		resourcequota.DecodePutResourceQuotasReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/quotas/{quota_name} resourceQuota admin deleteResourceQuota
//
//	Removes an existing Resource Quota.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  401: empty
//	  403: empty
func (r Routing) deleteResourceQuota() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(resourcequota.DeleteResourceQuotaEndpoint(r.userInfoGetter, r.resourceQuotaProvider)),
		resourcequota.DecodeResourceQuotasReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route get /api/v2/projects/{project_id}/groupbindings project listGroupProjectBinding
//
//	Lists project's group bindings.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []GroupProjectBinding
//	  401: empty
//	  403: empty
func (r Routing) listGroupProjectBindings() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(groupprojectbinding.ListGroupProjectBindingsEndpoint(
			r.userInfoGetter,
			r.projectProvider,
			r.privilegedProjectProvider,
			r.groupProjectBindingProvider,
		)),
		common.DecodeGetProject,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route get /api/v2/projects/{project_id}/groupbindings/{binding_name} project getGroupProjectBinding
//
//	Get project group binding.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GroupProjectBinding
//	  401: empty
//	  403: empty
func (r Routing) getGroupProjectBinding() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(groupprojectbinding.GetGroupProjectBindingEndpoint(
			r.userInfoGetter,
			r.projectProvider,
			r.privilegedProjectProvider,
			r.groupProjectBindingProvider,
		)),
		groupprojectbinding.DecodeGetGroupProjectBindingReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route post /api/v2/projects/{project_id}/groupbindings project createGroupProjectBinding
//
//	Create project group binding.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  201: GroupProjectBinding
//	  401: empty
//	  403: empty
func (r Routing) createGroupProjectBinding() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(groupprojectbinding.CreateGroupProjectBindingEndpoint(
			r.userInfoGetter,
			r.projectProvider,
			r.privilegedProjectProvider,
			r.groupProjectBindingProvider,
		)),
		groupprojectbinding.DecodeCreateGroupProjectBindingReq,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

// swagger:route delete /api/v2/projects/{project_id}/groupbindings/{binding_name} project deleteGroupProjectBinding
//
//	Delete project group binding.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  401: empty
//	  403: empty
func (r Routing) deleteGroupProjectBinding() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(groupprojectbinding.DeleteGroupProjectBindingEndpoint(
			r.userInfoGetter,
			r.projectProvider,
			r.privilegedProjectProvider,
			r.groupProjectBindingProvider,
		)),
		groupprojectbinding.DecodeDeleteGroupProjectBindingReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route patch /api/v2/projects/{project_id}/groupbindings/{binding_name} project patchGroupProjectBinding
//
//	Patch project group binding.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: GroupProjectBinding
//	  401: empty
//	  403: empty
func (r Routing) patchGroupProjectBinding() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(groupprojectbinding.PatchGroupProjectBindingEndpoint(
			r.userInfoGetter,
			r.projectProvider,
			r.privilegedProjectProvider,
			r.groupProjectBindingProvider,
		)),
		groupprojectbinding.DecodePatchGroupProjectBindingReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/applicationinstallations applications listApplicationInstallations
//
//	List ApplicationInstallations which belong to the given cluster
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []ApplicationInstallationListItem
//	  401: empty
//	  403: empty
func (r Routing) listApplicationInstallations() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(applicationinstallation.ListApplicationInstallations(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		applicationinstallation.DecodeListApplicationInstallations,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/clusters/{cluster_id}/applicationinstallations applications createApplicationInstallation
//
//	Creates ApplicationInstallation into the given cluster
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  201: ApplicationInstallation
//	  401: empty
//	  403: empty
func (r Routing) createApplicationInstallation() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(applicationinstallation.CreateApplicationInstallation(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		applicationinstallation.DecodeCreateApplicationInstallation,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/projects/{project_id}/clusters/{cluster_id}/applicationinstallations/{namespace}/{appinstall_name} applications deleteApplicationInstallation
//
//	Deletes the given ApplicationInstallation
//
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: empty
//	   401: empty
//	   403: empty
func (r Routing) deleteApplicationInstallation() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(applicationinstallation.DeleteApplicationInstallation(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		applicationinstallation.DecodeDeleteApplicationInstallation,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/applicationinstallations/{namespace}/{appinstall_name} applications getApplicationInstallation
//
//	Gets the given ApplicationInstallation
//
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: ApplicationInstallation
//	   401: empty
//	   403: empty
func (r Routing) getApplicationInstallation() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(applicationinstallation.GetApplicationInstallation(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		applicationinstallation.DecodeGetApplicationInstallation,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PUT /api/v2/projects/{project_id}/clusters/{cluster_id}/applicationinstallations/{namespace}/{appinstall_name} applications updateApplicationInstallation
//
//	Updates the given ApplicationInstallation
//
//
//	 Consumes:
//	 - application/json
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: ApplicationInstallation
//	   401: empty
//	   403: empty
func (r Routing) updateApplicationInstallation() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(applicationinstallation.UpdateApplicationInstallation(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		applicationinstallation.DecodeUpdateApplicationInstallation,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/applicationdefinitions applications listApplicationDefinitions
//
//	List ApplicationDefinitions which are available in the KKP installation
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []ApplicationDefinitionListItem
//	  401: empty
//	  403: empty
func (r Routing) listApplicationDefinitions() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(applicationdefinition.ListApplicationDefinitions(r.applicationDefinitionProvider)),
		common.DecodeEmptyReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/applicationdefinitions/{appdef_name} applications getApplicationDefinition
//
//	Gets the given ApplicationDefinition
//
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: ApplicationDefinition
//	   401: empty
//	   403: empty
func (r Routing) getApplicationDefinition() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(applicationdefinition.GetApplicationDefinition(r.applicationDefinitionProvider)),
		applicationdefinition.DecodeGetApplicationDefinition,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/applicationdefinitions applications createApplicationDefinition
//
//	Creates ApplicationDefinition into the given cluster
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  201: ApplicationDefinition
//	  401: empty
//	  403: empty
func (r Routing) createApplicationDefinition() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(applicationdefinition.CreateApplicationDefinition(r.userInfoGetter, r.applicationDefinitionProvider)),
		applicationdefinition.DecodeCreateApplicationDefinition,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

// swagger:route PUT /api/v2/applicationdefinitions/{appdef_name} applications updateApplicationDefinition
//
//	Updates the given ApplicationDefinition
//
//	 Consumes:
//	 - application/json
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: ApplicationDefinition
//	   401: empty
//	   403: empty
func (r Routing) updateApplicationDefinition() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(applicationdefinition.UpdateApplicationDefinition(r.userInfoGetter, r.applicationDefinitionProvider)),
		applicationdefinition.DecodeUpdateApplicationDefinition,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PATCH /api/v2/applicationdefinitions/{appdef_name} applications patchApplicationDefinition
//
//	Patch the given ApplicationDefinition
//
//	 Consumes:
//	 - application/json
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: ApplicationDefinition
//	   401: empty
//	   403: empty
func (r Routing) patchApplicationDefinition() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(applicationdefinition.PatchApplicationDefinition(r.userInfoGetter, r.applicationDefinitionProvider)),
		applicationdefinition.DecodePatchApplicationDefinitionReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/applicationdefinitions/{appdef_name} applications deleteApplicationDefinition
//
//	Deletes the given ApplicationDefinition
//
//
//	 Produces:
//	 - application/json
//
//	 Responses:
//	   default: errorResponse
//	   200: empty
//	   401: empty
//	   403: empty
func (r Routing) deleteApplicationDefinition() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(applicationdefinition.DeleteApplicationDefinition(r.userInfoGetter, r.applicationDefinitionProvider)),
		applicationdefinition.DecodeDeleteApplicationDefinition,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/applicationsettings applications getApplicationSettings
//
//	Get application settings
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: ApplicationSettings
//	  401: empty
//	  403: empty
func (r Routing) getApplicationSettings() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(applicationsettings.GetApplicationSettingsEndpoint(r.kubermaticConfigGetter)),
		common.DecodeEmptyReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/seeds/{seed_name}/ipampools ipampool listIPAMPools
//
//	Lists IPAM pools.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []IPAMPool
//	  401: empty
//	  403: empty
func (r Routing) listIPAMPools() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.PrivilegedIPAMPool(r.privilegedIPAMPoolProviderGetter, r.seedsGetter),
		)(ipampool.ListIPAMPoolsEndpoint(r.userInfoGetter)),
		ipampool.DecodeSeedReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/seeds/{seed_name}/ipampools/{ipampool_name} ipampool getIPAMPool
//
//	Gets a specific IPAM pool.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: IPAMPool
//	  401: empty
//	  403: empty
func (r Routing) getIPAMPool() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.PrivilegedIPAMPool(r.privilegedIPAMPoolProviderGetter, r.seedsGetter),
		)(ipampool.GetIPAMPoolEndpoint(r.userInfoGetter)),
		ipampool.DecodeIPAMPoolReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/seeds/{seed_name}/ipampools ipampool createIPAMPool
//
//	Creates a IPAM pool.
//
//	Consumes:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  201: empty
//	  401: empty
//	  403: empty
func (r Routing) createIPAMPool() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.PrivilegedIPAMPool(r.privilegedIPAMPoolProviderGetter, r.seedsGetter),
		)(ipampool.CreateIPAMPoolEndpoint(r.userInfoGetter)),
		ipampool.DecodeCreateIPAMPoolReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PATCH /api/v2/seeds/{seed_name}/ipampools/{ipampool_name} ipampool patchIPAMPool
//
//	Patches a IPAM pool.
//
//	Consumes:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  401: empty
//	  403: empty
func (r Routing) patchIPAMPool() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.PrivilegedIPAMPool(r.privilegedIPAMPoolProviderGetter, r.seedsGetter),
		)(ipampool.PatchIPAMPoolEndpoint(r.userInfoGetter)),
		ipampool.DecodePatchIPAMPoolReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/seeds/{seed_name}/ipampools/{ipampool_name} ipampool deleteIPAMPool
//
//	Removes an existing IPAM pool.
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  401: empty
//	  403: empty
func (r Routing) deleteIPAMPool() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.PrivilegedIPAMPool(r.privilegedIPAMPoolProviderGetter, r.seedsGetter),
		)(ipampool.DeleteIPAMPoolEndpoint(r.userInfoGetter)),
		ipampool.DecodeIPAMPoolReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/seeds/{seed_name}/operatingsystemprofiles operatingsystemprofile listOperatingSystemProfiles
//
//	Lists Operating System Profiles.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []OperatingSystemProfile
//	  401: empty
//	  403: empty
func (r Routing) listOperatingSystemProfiles() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.PrivilegedOperatingSystemProfile(r.clusterProviderGetter, r.privilegedOperatingSystemProfileProviderGetter, r.seedsGetter),
		)(operatingsystemprofile.ListOperatingSystemProfilesEndpoint(r.userInfoGetter)),
		operatingsystemprofile.DecodeSeedReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/operatingsystemprofiles operatingsystemprofile listOperatingSystemProfilesForCluster
//
//	Lists all available Operating System Profiles for a cluster
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []OperatingSystemProfile
//	  401: empty
//	  403: empty
func (r Routing) listOperatingSystemProfilesForCluster() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.PrivilegedOperatingSystemProfile(r.clusterProviderGetter, r.privilegedOperatingSystemProfileProviderGetter, r.seedsGetter),
		)(operatingsystemprofile.ListOperatingSystemProfilesEndpointForCluster(r.userInfoGetter)),
		operatingsystemprofile.DecodeListOperatingSystemProfiles,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/serviceaccount project listClusterServiceAccount
//
//	List service accounts in cluster.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []ClusterServiceAccount
//	  401: empty
//	  403: empty
func (r Routing) listClusterServiceAccount() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.ListClusterSAEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		cluster.DecodeListClusterServiceAccount,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/clusters/{cluster_id}/serviceaccount project createClusterServiceAccount
//
//	Creates a service account in cluster.
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  201: ClusterServiceAccount
//	  401: empty
//	  403: empty
func (r Routing) createClusterServiceAccount() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.CreateClusterSAEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		cluster.DecodeCreateClusterServiceAccount,
		handler.SetStatusCreatedHeader(handler.EncodeJSON),
		r.defaultServerOptions()...,
	)
}

// getClusterServiceAccountKubeconfig returns the kubeconfig for the service account.
// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/serviceaccount/{namespace}/{service_account_id}/kubeconfig project getClusterServiceAccountKubeconfig
//
//	Gets the kubeconfig for the specified service account in cluster.
//
//	Produces:
//	- application/octet-stream
//
//	Responses:
//	  default: errorResponse
//	  200: Kubeconfig
//	  401: empty
//	  403: empty
func (r Routing) getClusterServiceAccountKubeconfig() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.GetClusterSAKubeconfigEndpoint(r.projectProvider, r.privilegedProjectProvider, r.userInfoGetter)),
		cluster.DecodeClusterSAReq,
		cluster.EncodeKubeconfig,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/serviceaccount/{namespace}/{service_account_id}/permissions project getClusterServiceAccountPermissions
//
//	get Service Account permissions
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []Permission
//	  401: empty
//	  403: empty
func (r Routing) getClusterServiceAccountPermissions() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.GetClusterSAPermissionsEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		cluster.DecodeClusterSAReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// DeleteClusterServiceAccount delete the service account.
// swagger:route DELETE /api/v2/projects/{project_id}/clusters/{cluster_id}/serviceaccount/{namespace}/{service_account_id} project deleteClusterServiceAccount
//
//	Deletes service account in cluster.
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  401: empty
//	  403: empty
func (r Routing) deleteClusterServiceAccount() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(cluster.DeleteClusterSAKubeconigEndpoint(r.userInfoGetter, r.projectProvider, r.privilegedProjectProvider)),
		cluster.DecodeClusterSAReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/seeds/{seed_name}/overview seed admin getSeedOverview
//
//	Returns seed's overview.
//
//	Responses:
//	  default: errorResponse
//	  200: SeedOverview
//	  401: empty
//	  403: empty
func (r Routing) getSeedOverview() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetClusterProvider(r.clusterProviderGetter, r.seedsGetter),
		)(seedoverview.GetSeedOverview(r.userInfoGetter, r.seedsGetter)),
		seedoverview.DecodeGetSeedOverviewReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/seeds/status seed listSeedStatus
//
//	Lists Seeds and their status.
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []SeedStatus
//	  401: empty
//	  403: empty
func (r Routing) listSeedStatus() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(seedoverview.ListSeedStatus(r.seedsGetter)),
		common.DecodeEmptyReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// Define endpoints to manage kyverno policies
//
// swagger:route GET /api/v2/policytemplates admin listPolicyTemplate
//
//	List all policy templates, If query parameter `project_id` is set then the endpoint will return only the policy templates that are associated with the project. Only available in Kubermatic Enterprise Edition
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []PolicyTemplate
//	  401: empty
//	  403: empty
func (r Routing) listKyvernoPolicyTemplates() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(policytemplate.ListEndpoint(r.userInfoGetter, r.privilegedProjectProvider, r.policyTemplateProvider)),
		policytemplate.DecodeListPolicyTemplateReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/policytemplates/{template_name} admin getPolicyTemplate
//
//	Get policy template, If the query parameter project_id is set, the endpoint will return the policy template if it is associated with the specified project_id. Only available in Kubermatic Enterprise Edition
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: PolicyTemplate
//	  401: empty
//	  403: empty

func (r Routing) getKyvernoPolicyTemplate() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(policytemplate.GetEndpoint(r.userInfoGetter, r.privilegedProjectProvider, r.policyTemplateProvider)),
		policytemplate.DecodeGetPolicyTemplateReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/policytemplates admin createPolicyTemplate
//
//	Create policy template. Only available in Kubermatic Enterprise Edition
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: PolicyTemplate
//	  401: empty
//	  403: empty
func (r Routing) createKyvernoPolicyTemplate() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(policytemplate.CreateEndpoint(r.userInfoGetter, r.policyTemplateProvider)),
		policytemplate.DecodeCreatePolicyTemplateReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PATCH /api/v2/policytemplates/{template_name} admin patchpolicyTemplate
//
//	Patch policy template. Only available in Kubermatic Enterprise Edition
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: PolicyTemplate
//	  401: empty
//	  403: empty

func (r Routing) patchKyvernoPolicyTemplate() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(policytemplate.PatchEndpoint(r.userInfoGetter, r.policyTemplateProvider)),
		policytemplate.DecodePatchPolicyTemplateReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/policytemplates/{template_name} admin deletePolicyTemplate
//
//	Delete policy template, If the query parameter project_id is set, the endpoint will delete the policy template if it is associated with the specified project_id. Only available in Kubermatic Enterprise Edition
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: empty
//	  401: empty
//	  403: empty

func (r Routing) deleteKyvernoPolicyTemplate() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
		)(policytemplate.DeleteEndpoint(r.userInfoGetter, r.policyTemplateProvider)),
		policytemplate.DecodeDeletePolicyTemplateReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/policybindings project listPolicyBinding
//
//	List all policy bindings, Only available in Kubermatic Enterprise Edition
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: []PolicyBinding
//	  401: empty
//	  403: empty

func (r Routing) listKyvernoPolicyBindings() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.PolicyBindings(r.clusterProviderGetter, r.policyBindingProviderGetter, r.seedsGetter),
		)(policybinding.ListEndpoint(r.userInfoGetter)),
		policybinding.DecodeListPolicyBindingReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route GET /api/v2/projects/{project_id}/clusters/{cluster_id}/policybindings/{binding_name} project getPolicyBinding
//
//	Get policy binding, Only available in Kubermatic Enterprise Edition
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: PolicyBinding
//	  401: empty
//	  403: empty

func (r Routing) getKyvernoPolicyBinding() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.PolicyBindings(r.clusterProviderGetter, r.policyBindingProviderGetter, r.seedsGetter),
		)(policybinding.GetEndpoint(r.userInfoGetter)),
		policybinding.DecodeGetPolicyBindingReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route POST /api/v2/projects/{project_id}/clusters/{cluster_id}/policybindings project createPolicyBinding
//
//	Create policy binding, Only available in Kubermatic Enterprise Edition
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: PolicyBinding
//	  401: empty
//	  403: empty
func (r Routing) createKyvernoPolicyBinding() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.PolicyBindings(r.clusterProviderGetter, r.policyBindingProviderGetter, r.seedsGetter),
		)(policybinding.CreateEndpoint(r.userInfoGetter)),
		policybinding.DecodeCreatePolicyBindingReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route PATCH /api/v2/projects/{project_id}/clusters/{cluster_id}/policybindings/{binding_name} project patchPolicyBinding
//
//	Patch policy binding. Only available in Kubermatic Enterprise Edition
//
//	Consumes:
//	- application/json
//
//	Produces:
//	- application/json
//
//	Responses:
//	  default: errorResponse
//	  200: PolicyBinding
//	  401: empty
//	  403: empty
func (r Routing) patchKyvernoPolicyBinding() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.PolicyBindings(r.clusterProviderGetter, r.policyBindingProviderGetter, r.seedsGetter),
		)(policybinding.PatchEndpoint(r.userInfoGetter)),
		policybinding.DecodePatchPolicyBindingReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}

// swagger:route DELETE /api/v2/projects/{project_id}/clusters/{cluster_id}/policybindings/{binding_name} project deletePolicyBinding
//
//	Delete policy binding, Only available in Kubermatic Enterprise Edition
//
// Responses:
//
//	default: errorResponse
//	200: empty
//	401: empty
//	403: empty
func (r Routing) deleteKyvernoPolicyBinding() http.Handler {
	return httptransport.NewServer(
		endpoint.Chain(
			middleware.TokenVerifier(r.tokenVerifiers, r.userProvider),
			middleware.UserSaver(r.userProvider),
			middleware.SetPrivilegedClusterProvider(r.clusterProviderGetter, r.seedsGetter),
			middleware.PolicyBindings(r.clusterProviderGetter, r.policyBindingProviderGetter, r.seedsGetter),
		)(policybinding.DeleteEndpoint(r.userInfoGetter)),
		policybinding.DecodeDeletePolicyBindingReq,
		handler.EncodeJSON,
		r.defaultServerOptions()...,
	)
}
