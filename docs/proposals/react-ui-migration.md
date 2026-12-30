# Prototype: Dashboard UI on React and the Kubermatic UI Kit

**Status**: Prototype, for discussion. Nothing is decided: not whether the dashboard moves to React, nor how or when.
This document describes how it could work, and what the prototype covers.

**Baseline**: `main` at `fe967de74`, `@kubermatic/ui-kit` 0.7.0 (both checked 2026-12-30)

## Summary

The prototype is a React UI on [`@kubermatic/ui-kit`](https://github.com/kubermatic/ui-kit) next to the Angular UI. It shows what such a UI could look like, and how much work a move would be.
If the project went ahead, both UIs could ship for one release, and each installation could choose whether its users can test the new one. Angular could be removed after that.
The Go API does not change.

Assumptions of the prototype, all open for discussion:

- **All at once.** The new UI would be released when it covers every page, not route by route.
- **Side by side for one release.** Both UIs would be in the same image and use the same URLs and session.
- **Compiled custom themes may break.** They would need a documented replacement.
- **One pull request** for the dashboard. Changes to the UI kit are proposed in that repository separately.

Main risk: cluster creation has no end-to-end test in CI today. Record what Angular sends before building the new wizard.

## What we have today

About 141,000 lines in `modules/web/src/app`: 87k TypeScript (without specs), 40k HTML, 14k SCSS.

| Area | Lines | Notes |
|---|---:|---|
| Shared components, entities, validators | 27,500 | 78 components; largely replaced by the kit |
| Clusters (list and details) | 20,200 | KKP, external and KubeOne clusters |
| Admin settings | 15,600 | 54 components |
| Core services, shell, interceptors | 15,000 | Rewritten once, in the foundation phase |
| Enterprise modules | 13,600 | Backups, quotas, metering, Kyverno, groups, registries, theming |
| Node data (machine deployment forms) | 13,000 | 14 providers; used by clusters **and** wizards |
| Cluster wizard | 12,900 | 13 providers |
| External and KubeOne wizards | 6,500 | |
| Everything else | about 17,000 | Projects, overview, backups, members, service accounts, templates, SSH keys, pages |

### What helps

- **The API is fully described.** `swagger.json` has 511 operations, all with unique IDs, and every GET has a typed response. A client can be generated.
- **Sessions carry over.** Login uses an HttpOnly cookie on the same origin, so both apps share it without extra work.
- **No translations** to migrate.
- **Few heavy libraries**: Monaco, xterm, Swagger UI and one pie chart. All but the chart library are framework-independent.
- **Moderate change rate**: 95 commits touched `modules/web/src` in the last 12 months, excluding dependency bumps.

### What makes it hard

1. **Forms.** 121 files implement Angular's form-control interface and 100 extend `BaseFormValidator`. Validation, nesting and async state all depend on Angular forms. This is a redesign, not a translation.
2. **Wizard state.** Steps write into shared mutable services (`ClusterSpecService`, `NodeDataService`) and react to each other through RxJS streams. The order of events affects the resulting cluster spec.
3. **Test coverage.** `cypress.config.ts` runs only 6 of 30 spec files: 63 of 500 test cases. The provider, template and external-cluster specs are all ignored. The wizards and node data have 3 unit spec files between them.
4. **Weak generated types.** Only 12 of 545 API models mark any field as required, so nearly every generated field will be optional.
5. **Customer themes.** Customers can mount compiled CSS themes that target Angular Material class names.

## Approach

### How customers choose

`new_ui` in `config.json` sets what an installation offers:

| Value | Who gets the new UI |
|---|---|
| `off` | Nobody |
| `optional`, or not set | Users who pick "Try the new UI" in the user menu |
| `default` | Everybody, except users who switch back to the classic UI |

- The user's choice is stored in the `kkp-ui` cookie. The Go server reads the setting and the cookie, and answers with the matching entry page.
- React is built into `dist/ui/` and its files are served from `/ui/`. Page URLs are the same in both UIs, so bookmarks keep working.
- An image without the new UI always serves the classic one.
- Every entry page is sent with `no-store`. Before, deep links could be cached, and a browser could have kept the wrong UI.

What this costs: nothing reaches users until all pages are done, and changes to Angular in the meantime must be repeated in React. The long tail of the work is the wizards.

### Technology

| Concern | Choice | Why |
|---|---|---|
| Build and test | Vite, Vitest, Testing Library | Matches the kit's own toolchain; the Go server only needs static files |
| Language | TypeScript, strict | |
| Components, icons, tables | `@kubermatic/ui-kit`, Tailwind CSS 4 | The kit already includes icons and TanStack Table; do not install them separately |
| Routing | React Router | Lazy routes and loaders cover the current guards |
| Server data | TanStack Query | Polling, caching and deduplication replace the `timer` + `shareReplay` services |
| API client | `@hey-api/openapi-ts`, generated from `swagger.json` | Reads Swagger 2.0; can generate TanStack Query hooks |
| Forms | React Hook Form and Zod | The kit's `Field` is designed for this pairing |
| Client state | React context; add Zustand only if needed | |
| Editor, terminal, charts | Monaco, xterm, Recharts | Lazy-loaded; first two are already in use |
| End-to-end tests | Keep Cypress | The same specs should run against both UIs. Page objects that use Angular Material selectors need a second version |

All libraries named here use licences on the current allow-list (MIT or Apache-2.0).

### Rules for new code

- **Same functions, new look.** Use the kit's design and page templates, but do not redesign workflows during the port. Log ideas for later.
- **No local copies of generic components.** If the kit lacks something reusable, add it to the kit.
- **Editions stay separate.** Enterprise code lives in `modules/ui/src/ee` under its existing licence, selected by a build alias. CI builds both editions and fails if the CE bundle contains EE code.
- **Permissions stay data-driven.** Keep reading `userGroupConfig.json`, through a single `usePermission` hook.

## UI kit readiness

The kit covers most needs: app shell, sidebar, data table, dialogs, forms, tabs, toasts, and list and detail templates.

### Changes to the kit

All are open as pull requests:

| Change | Use in the dashboard | Pull request |
|---|---|---|
| Number input that ignores scrolling ([#7642](https://github.com/kubermatic/dashboard/issues/7642)) | 77 number steppers | [ui-kit#152](https://github.com/kubermatic/ui-kit/pull/152) |
| Meter and progress bar | 12 usage bars, 8 progress bars | [ui-kit#153](https://github.com/kubermatic/ui-kit/pull/153) |
| Stepper | 9 wizards and dialogs | [ui-kit#154](https://github.com/kubermatic/ui-kit/pull/154) |
| Free-text autocomplete | 17 fields | [ui-kit#155](https://github.com/kubermatic/ui-kit/pull/155) |
| Groups, loading state and late options in `Combobox` | 28 grouped pickers, most provider fields | [ui-kit#156](https://github.com/kubermatic/ui-kit/pull/156) |
| Row errors in `KeyValueEditor`, and a fix for losing focus while typing | Labels, annotations, taints | [ui-kit#157](https://github.com/kubermatic/ui-kit/pull/157) |
| Installation guide names the wrong registry | | [ui-kit#158](https://github.com/kubermatic/ui-kit/pull/158) |
| Radio buttons in a `Field` were all announced with the field's label | Role selection | [ui-kit#159](https://github.com/kubermatic/ui-kit/pull/159) |
| `DataTable` cells lost focus and clicks whenever data refreshed | Every table with buttons | [ui-kit#160](https://github.com/kubermatic/ui-kit/pull/160) |
| `PageHeader` buttons ran off the edge of a phone | Pages with several buttons | [ui-kit#161](https://github.com/kubermatic/ui-kit/pull/161) |
| Fields with an error were not marked as invalid | Every form | [ui-kit#162](https://github.com/kubermatic/ui-kit/pull/162) |
| Sidebar groups fold with the whole row, and open as a menu when the sidebar is collapsed | Project and admin menu | [ui-kit#163](https://github.com/kubermatic/ui-kit/pull/163) |

Header colours need no change in the kit: its tokens can be redefined for the header element.

### Version

- **If this is merged**: first replace the packed kit in `modules/ui/vendor` with a released version that contains these changes.
- That release also contains the fix for `DataTable` jumping to page 1 whenever its data refreshes ([ui-kit#147](https://github.com/kubermatic/ui-kit/pull/147)).
- **Pin exact versions.** The kit is pre-1.0.

## Customer-facing compatibility

| Today | In the React app |
|---|---|
| `branding` in `config.json` (logo, names, favicon, font, background) | Supported unchanged |
| `branding.colors.primary` and `secondary` | Mapped to the kit tokens `primary` and `accent`. Text colours on them are derived to stay readable |
| `custom_css_url` that sets `--km-*` variables | Supported for primary, secondary, background, text, dividers, status colours, header and font. Component-specific variables are ignored |
| `custom_css_url` or themes with Angular Material selectors | **Breaks.** Needs a migration guide |
| Named themes in `themes`, mounted as compiled CSS | **Breaks.** Add `colors` to the theme in `config.json`, see below |
| `google_analytics_code` | **Dropped.** The classic UI uses Universal Analytics, which Google has shut down |
| `enforced_theme`, and theme stored in user settings | Supported. User settings stay the source of truth, not the kit's local storage |
| `#km-…` element IDs | Keep those used by Cypress; make no promise for the others |

A named theme starts from the light or dark theme and changes tokens of the UI kit. Both UIs can read the same entry:

```json
{
  "themes": [
    {
      "name": "acme",
      "displayName": "ACME",
      "isDark": true,
      "colors": {"primary": "#5b21b6", "primary-foreground": "#ffffff", "background": "#0b0b12"}
    }
  ]
}
```

The theme change would have to be announced together with the release that contains both UIs.

## Progress

Line counts are those of the Angular code and show relative size, not effort.

### Foundation

- [x] `modules/ui`: build, strict types, lint, tests, CE and EE builds. A CE build contains no EE code
- [x] Old/new switch in the Go server, with tests
- [x] Menu items to switch in both UIs
- [x] API client generated from `swagger.json`
- [x] Session: status, scheduled refresh, one shared refresh on 401, logout
- [x] Error messages and silenced errors from `error-notifications.ts`
- [x] Live updates of the user and the global settings; polling at today's intervals
- [x] Permissions from `userGroupConfig.json`
- [x] Branding: names, logos, favicon, fonts, colours, background, enforced theme
- [x] Navigation, project selector, user menu, footer, login page, 404
- [x] Help menu, announcements, notification history, custom links, page titles
- [x] Mapping of `--km-*` variables to kit tokens, and named themes as token sets
- [x] Makefile targets, Prow jobs, licence checks. Not run in CI yet
- [ ] Image build checked end to end, with both UIs in one image
- [x] CI check that the generated client matches `swagger.json`
- [x] Load pages on demand

### Pages

- [x] SSH keys, members, service accounts and tokens, groups (EE)
- [x] Projects: list, creating, editing and deleting, "Show All Projects"
- [ ] Projects: quotas (EE), card view, "Get Started" page, search by cluster name
- [x] Project overview, with the project quota (EE)
- [x] "Create Resource" menu in the project overview
- [x] User account, terms of service, API docs
- [x] Cluster templates, backups, snapshots, restores (all project-level pages: 14,500 lines)
- [x] Cluster backups (EE), Kyverno policies (EE)
- [x] Quota estimate for machines (EE)
- [x] Admin settings, including presets, quotas, metering and allowed registries (22,000 lines)
- [x] Node data for all providers, cluster lists and details, dialogs, web terminal (33,200 lines)
- [x] Cluster wizard for all 15 providers, external-cluster and KubeOne wizards (19,700 lines)

### Safety net for node data and wizards

- [x] Record the API requests Angular sends: new clusters for every provider, editing clusters, machine deployments, external and KubeOne clusters. Not recorded: vSphere with all fields, bare metal with a preset, templates
- [x] Turn form values into API requests with pure functions, and test them against these recordings
- [x] Click through the wizard in a browser for every provider, against a mock API

### Before it could be merged

Only if the project decides to go ahead:

- [ ] An issue with this proposal, confirmed by a maintainer, as `CONTRIBUTING.md` requires
- [x] No page left that is "not available yet"
- [x] The Cypress specs that run in CI pass against both UIs: `npm run e2e:mock:new-ui` in `modules/web`. The Prow job for the new UI is optional and does not block a merge
- [x] React sends the same cluster creation request as Angular for every recording
- [ ] The differences below are reviewed
- [ ] Tested against a real KKP installation, CE and EE
- [ ] Customization manual and `AGENTS.md` updated, migration guide for themes written

### Differences from the classic UI

The prototype behaves differently here. Whether that is wanted is open:

- Changing RBAC, OPA, monitoring, machine networks, the CNI version and the CCM migration needs the matching permission. Angular offers these actions to everyone.
- Editing machines sends only what changed. Angular can select another machine size, which replaces the machines.
- Editing the provider settings of AWS clusters includes the AssumeRole values. Angular leaves them out.
- Adding a machine network keeps the existing ones. Angular replaces them.
- Editing a cluster switches OPA on only when administrators enforce it, not when it is the default for new clusters.
- KubeOne on Google Cloud sends the service account base64 encoded, as the API requires.
- Edge clusters with Canal get a Canal version. Angular sends the one of Cilium.
- Machine sizes are searchable lists instead of tables. Applications are a table instead of cards.

### One release later

Only if the new UI is adopted:

- [ ] Remove Angular, the `new_ui` setting, the cookie and the menu items, and serve React from the root

Release branches that still contain Angular would need security updates until their support ends.

## Risks

| Risk | Mitigation |
|---|---|
| Wizard creates a subtly different cluster | Recorded requests from Angular; the classic UI stays available |
| The pull request is too large to review | Agree on this in the issue. Keep commits per area, so that reviewers can go through them one by one |
| Angular changes while React is being built | Track changes to `modules/web/src` since the baseline above and port them before the pull request |
| One release is too short to find problems | Agree on the criteria for removing Angular before the release |
| Customer themes break unexpectedly | Early announcement, variable mapping, migration guide |
| Enterprise code leaks into CE | Separate directory, build alias, lint rule, CI check on the bundle |

## Open questions

1. **Should the dashboard move to React and the UI kit at all?**
2. **If so, all at once as in this prototype, or step by step?**
3. **Who maintains the kit changes above, and when are they released?**
4. **Could Angular feature work stop until the release?** Otherwise every change is built twice.
5. **Which installation would test the new UI first?**
