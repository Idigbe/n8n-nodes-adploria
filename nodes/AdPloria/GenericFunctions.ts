import type { IDataObject, IExecuteFunctions, IHookFunctions, IHttpRequestMethods, IHttpRequestOptions, ILoadOptionsFunctions, IWebhookFunctions } from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

type Ctx = IExecuteFunctions | IHookFunctions | ILoadOptionsFunctions | IWebhookFunctions;

export async function apiRequest(
    ctx: Ctx,
    method: IHttpRequestMethods,
    path: string,
    body?: IDataObject,
    qs?: IDataObject,
    idempotencyKey?: string
): Promise<any> {
    const creds = await ctx.getCredentials('adPloriaApi');
    const options: IHttpRequestOptions = {
        method,
        url: `${String(creds.baseUrl || 'https://api.adploria.com').replace(/\/$/, '')}${path}`,
        json: true,
        ...(body && Object.keys(body).length ? { body } : {}),
        ...(qs && Object.keys(qs).length ? { qs } : {}),
        ...(idempotencyKey ? { headers: { 'Idempotency-Key': idempotencyKey } } : {}),
    };
    try {
        return await ctx.helpers.httpRequestWithAuthentication.call(ctx, 'adPloriaApi', options);
    } catch (error) {
        throw new NodeApiError(ctx.getNode(), error as never);
    }
}

/** Removes empty values so optional fields are not sent. */
export function clean<T extends IDataObject>(input: T): IDataObject {
    const out: IDataObject = {};
    for (const [k, v] of Object.entries(input)) {
        if (v === '' || v === undefined || v === null) continue;
        if (Array.isArray(v) && !v.length) continue;
        out[k] = v;
    }
    return out;
}

export const splitList = (value: unknown): string[] =>
    String(value ?? '')
        .split(/[\n,]/)
        .map((s) => s.trim())
        .filter(Boolean);

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Polls a media task until it is done or failed. Throws on timeout. */
export async function waitForMedia(ctx: IExecuteFunctions, taskId: string, timeoutMinutes: number, pollMs = 5000): Promise<IDataObject> {
    const deadline = Date.now() + timeoutMinutes * 60_000;
    for (;;) {
        const status = (await apiRequest(ctx, 'GET', `/api/v1/media/${encodeURIComponent(taskId)}`)) as IDataObject;
        if (status.status === 'done' || status.status === 'failed') return status;
        if (Date.now() > deadline) throw new Error(`Timed out waiting for task ${taskId} (still ${String(status.status)}). Use Get Status to check it later.`);
        await sleep(pollMs);
    }
}
