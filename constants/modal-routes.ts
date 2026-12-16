export const MODAL_ROUTES = [
  '(modals)/add-local-model',
  '(modals)/add-remote-model',
  '(modals)/add-hosted-model',
  '(modals)/edit-local-model/[modelId]',
  '(modals)/edit-remote-model/[modelId]',
  '(modals)/model-hub',
  '(modals)/settings',
] as const;

export const isModalRoute = (name: string) =>
  (MODAL_ROUTES as readonly string[]).includes(name);
