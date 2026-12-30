# KKP Dashboard: new UI

Prototype of a React UI for the Kubermatic Kubernetes Platform, next to the Angular UI in `modules/web`. Whether it is
adopted is not decided, see [the proposal](../../docs/proposals/react-ui-migration.md). `modules/web` is the reference for
behaviour: requests, permissions, validation and texts must match it unless the proposal says otherwise.

Stack: Vite, React, React Router, TanStack Query, React Hook Form with Zod, Tailwind and `@kubermatic/ui-kit`.

## Commands

```bash
npm start                     # Dev server on port 8000. KKP_API sets the API, default http://127.0.0.1:8080
npm test                      # Unit tests
npm run check                 # Formatting, lint, types
npm run generate:api          # API client from modules/api/cmd/kubermatic-api/swagger.json
KUBERMATIC_EDITION=ce npm run build
```

## Directories

- `src/api/`: generated client, session, errors, WebSocket. Never edit `generated/`
- `src/data/`: query hooks that several features share
- `src/features/<name>/`: one directory per page or group of pages, with its dialogs and tests
- `src/components/`: shared parts that are specific to KKP. Generic parts belong into the UI kit
- `src/lib/`: helpers without React state, such as permissions and validation
- `src/shell/`: header, sidebar, footer
- `src/ee/`: enterprise code. Reached only through `@edition`, see `src/lib/edition.ts`. The CE build fails otherwise
- `src/router.tsx` and `src/features/admin/routes.tsx`: pages, loaded on demand

## Rules

- Use kit components and theme tokens (`text-muted-foreground`), no own colours. Icons come from `@kubermatic/ui-kit/icons`.
- Logos of providers, operating systems and network plugins, and flags, come from `src/components/logos.tsx`.
- Lists use `ListPage`, with `pageSize` from `useUserSettings().itemsPerPage`. Details use `Page`, `PageHeader`, `Section`.
- Reads use `useQuery` with `throwOnError: true` and an interval from `POLL`. Hooks shared by features live in `src/data`.
- Writes use `useMutation`: on success `notify.success`, invalidate the affected queries, close the dialog. Errors are
  reported by the query client. Do not catch them again.
- Dialogs are rendered only while open. Forms use `FormDialog`, deletions use `DeleteDialog`.
- The back button of the browser goes one step back. Pages with steps use `useWizardStep`, tabs use `useTab`, dialogs with
  steps use `useDialogBack`. It closes every other dialog without further code.
- `PageAction` and `RowAction` explain why an action is not allowed. Permissions come from `usePermission(projectId)`.
- Validation messages come from a Zod schema. Shared rules are in `src/lib/validation.ts`.
- Do not send fields that the user did not set, when the Angular UI does not send them either.
- Keep the `#km-…` element IDs that the Cypress tests in `modules/web/cypress` use.
- Every input has a label, every icon button has a name. Pages must work at a width of 390 px, in light and dark.
- Tests open the real application with `openPage` and mock requests with msw. An unexpected request fails the test.
  Check the request body of every write.
- New files need a licence header, see `hack/boilerplate`. Files in `src/ee` use the one from `ee`.
