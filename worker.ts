import { onRequest, type Env as ApiEnv } from './functions/api/[[path]].ts';

interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

interface WorkerEnv extends ApiEnv {
  ASSETS: AssetsBinding;
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      const subPath = url.pathname.slice('/api/'.length);
      const pathSegments = subPath ? subPath.split('/').filter(Boolean) : [];
      return onRequest({ request, env, params: { path: pathSegments } });
    }
    return env.ASSETS.fetch(request);
  },
};
