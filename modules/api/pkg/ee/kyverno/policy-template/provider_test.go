//go:build ee

/*
                  Kubermatic Enterprise Read-Only License
                         Version 1.0 ("KERO-1.0”)
                     Copyright © 2026 Kubermatic GmbH

   1.	You may only view, read and display for studying purposes the source
      code of the software licensed under this license, and, to the extent
      explicitly provided under this license, the binary code.
   2.	Any use of the software which exceeds the foregoing right, including,
      without limitation, its execution, compilation, copying, modification
      and distribution, is expressly prohibited.
   3.	THE SOFTWARE IS PROVIDED “AS IS”, WITHOUT WARRANTY OF ANY KIND,
      EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
      MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT.
      IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY
      CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT,
      TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
      SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

   END OF TERMS AND CONDITIONS
*/

package policytemplate

import (
	"slices"
	"testing"

	"k8c.io/dashboard/v2/pkg/provider"

	restclient "k8s.io/client-go/rest"
	ctrlruntimeclient "sigs.k8s.io/controller-runtime/pkg/client"
	fakectrlruntimeclient "sigs.k8s.io/controller-runtime/pkg/client/fake"
)

func TestGetClient(t *testing.T) {
	t.Parallel()

	testcases := []struct {
		name             string
		userInfo         *provider.UserInfo
		wantErr          bool
		wantImpersonated bool
	}{
		{
			name:     "admin uses the privileged client",
			userInfo: &provider.UserInfo{Email: "admin@acme.com", IsAdmin: true, Groups: []string{"owners-foo"}},
		},
		{
			name:             "non-admin is impersonated with its email and project groups",
			userInfo:         &provider.UserInfo{Email: "bob@acme.com", Groups: []string{"editors-foo"}},
			wantImpersonated: true,
		},
		{
			name:    "a missing user is an error",
			wantErr: true,
		},
	}

	for _, tc := range testcases {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			privilegedClient := fakectrlruntimeclient.NewClientBuilder().Build()
			impersonatedClient := fakectrlruntimeclient.NewClientBuilder().Build()

			var gotConfig *restclient.ImpersonationConfig
			createImpersonatedClient := func(cfg restclient.ImpersonationConfig) (ctrlruntimeclient.Client, error) {
				gotConfig = &cfg
				return impersonatedClient, nil
			}

			client, err := NewPolicyTemplateProvider(createImpersonatedClient, privilegedClient).getClient(tc.userInfo)
			if tc.wantErr {
				if err == nil {
					t.Fatal("expected an error, got none")
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}

			if !tc.wantImpersonated {
				if client != privilegedClient || gotConfig != nil {
					t.Fatal("expected the privileged client without impersonation")
				}
				return
			}

			if client != impersonatedClient || gotConfig == nil {
				t.Fatal("expected an impersonated client")
			}
			if gotConfig.UserName != tc.userInfo.Email || !slices.Equal(gotConfig.Groups, tc.userInfo.Groups) {
				t.Fatalf("expected impersonation of %q with groups %v, got %q with %v", tc.userInfo.Email, tc.userInfo.Groups, gotConfig.UserName, gotConfig.Groups)
			}
		})
	}
}
