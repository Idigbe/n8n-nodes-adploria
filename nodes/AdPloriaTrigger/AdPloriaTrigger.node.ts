import { createHmac, timingSafeEqual } from 'node:crypto';
import type { IDataObject, IHookFunctions, INodeType, INodeTypeDescription, IWebhookFunctions, IWebhookResponseData } from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';
import { apiRequest } from '../AdPloria/GenericFunctions';

/** Starts a workflow when AdPloria finishes (or fails) a generation. Registers its own signed webhook. */
export class AdPloriaTrigger implements INodeType {
    description: INodeTypeDescription = {
        displayName: 'AdPloria Trigger',
        name: 'adPloriaTrigger',
        icon: { light: 'file:adploria.svg', dark: 'file:adploria.dark.svg' },
        group: ['trigger'],
        version: 1,
        subtitle: '={{$parameter["events"].join(", ")}}',
        description: 'Starts the workflow when an AdPloria image or video finishes or fails',
        defaults: { name: 'AdPloria Trigger' },
        inputs: [],
        outputs: [NodeConnectionTypes.Main],
        credentials: [{ name: 'adPloriaApi', required: true }],
        webhooks: [{ name: 'default', httpMethod: 'POST', responseMode: 'onReceived', path: 'webhook' }],
        properties: [
            {
                displayName: 'Events',
                name: 'events',
                type: 'multiOptions',
                options: [
                    { name: 'Media Completed', value: 'media.completed' },
                    { name: 'Media Failed', value: 'media.failed' },
                ],
                default: ['media.completed'],
                required: true,
            },
        ],
    };

    webhookMethods = {
        default: {
            async checkExists(this: IHookFunctions): Promise<boolean> {
                const data = this.getWorkflowStaticData('node');
                if (!data.webhookId) return false;
                const list = (await apiRequest(this, 'GET', '/api/v1/webhooks')) as { webhooks: { id: string }[] };
                return list.webhooks.some((w) => w.id === data.webhookId);
            },
            async create(this: IHookFunctions): Promise<boolean> {
                const url = this.getNodeWebhookUrl('default') as string;
                const events = this.getNodeParameter('events') as string[];
                const made = (await apiRequest(this, 'POST', '/api/v1/webhooks', { url, events })) as { id: string; secret: string };
                const data = this.getWorkflowStaticData('node');
                data.webhookId = made.id;
                data.secret = made.secret;
                return true;
            },
            async delete(this: IHookFunctions): Promise<boolean> {
                const data = this.getWorkflowStaticData('node');
                if (data.webhookId) {
                    try {
                        await apiRequest(this, 'DELETE', `/api/v1/webhooks/${String(data.webhookId)}`);
                    } catch (error) {
                        this.logger.warn(`AdPloria: could not delete webhook: ${(error as Error).message}`);
                        return false;
                    }
                    delete data.webhookId;
                    delete data.secret;
                }
                return true;
            },
        },
    };

    async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
        const req = this.getRequestObject();
        const secret = String(this.getWorkflowStaticData('node').secret ?? '');
        const raw = (req as unknown as { rawBody?: Buffer }).rawBody ?? Buffer.from(JSON.stringify(req.body));
        const expected = `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`;
        const given = String(req.headers['x-adploria-signature'] ?? '');
        const a = Buffer.from(expected);
        const b = Buffer.from(given);
        if (!secret || a.length !== b.length || !timingSafeEqual(a, b)) {
            return { webhookResponse: 'Invalid signature' , noWebhookResponse: false, workflowData: undefined } as IWebhookResponseData;
        }
        const body = this.getBodyData() as IDataObject;
        return { workflowData: [this.helpers.returnJsonArray(body)] };
    }
}
