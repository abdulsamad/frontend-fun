import { onRequest as getFilesData } from './api/getFilesData';
import { onRequest as saveFilesData } from './api/saveFilesData';

interface Env {
  ASSETS: Fetcher;
  PROJECTS: R2Bucket;
}

const routes: Partial<Record<string, PagesFunction<Env>>> = {
  '/api/getFilesData': getFilesData,
  '/api/saveFilesData': saveFilesData,
};

const CLIENT_REQUEST_HEADER = 'X-Frontend-Fun-Request';

const rejectCrossOriginApiRequest = (request: Request) => {
  const requestUrl = new URL(request.url);
  const origin = request.headers.get('Origin');
  const fetchSite = request.headers.get('Sec-Fetch-Site');
  return Boolean(
    (origin && origin !== requestUrl.origin) ||
    (fetchSite && fetchSite !== 'same-origin'),
  );
};

const forbiddenApiResponse = () => new Response(JSON.stringify({ err: 'Cross-origin project API access is not allowed.' }), {
  status: 403,
  headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff',
  },
});

// Other sites may not frame the full app, where a hidden frame could trick a
// visitor into clicking Share, Delete, or Reset (clickjacking). It also cannot
// be scripted from a window that opened it. Embeds (?embed) are made to be
// framed, and they keep no local data and have no destructive actions.
const withPageSecurityHeaders = async (request: Request, response: Promise<Response>) => {
  const page = await response;
  if (!page.headers.get('Content-Type')?.includes('text/html') || new URL(request.url).searchParams.has('embed')) return page;
  const secured = new Response(page.body, page);
  secured.headers.set('Content-Security-Policy', "frame-ancestors 'none'");
  secured.headers.set('X-Frame-Options', 'DENY');
  secured.headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  return secured;
};

export default {
  fetch(request: Request, env: Env, context: ExecutionContext) {
    const handler = routes[new URL(request.url).pathname];
    if (!handler) return withPageSecurityHeaders(request, env.ASSETS.fetch(request));
    if (
      request.headers.get(CLIENT_REQUEST_HEADER) !== '1' ||
      rejectCrossOriginApiRequest(request)
    ) return forbiddenApiResponse();
    return handler({ request, env, waitUntil: context.waitUntil, next: () => env.ASSETS.fetch(request) } as never);
  },
};
