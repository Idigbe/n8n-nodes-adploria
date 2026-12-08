import type { IDataObject, IExecuteFunctions, INodeExecutionData, INodeType, INodeTypeDescription, JsonObject } from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import { apiRequest, clean, splitList, waitForMedia } from './GenericFunctions';

const show = (resource: string, operations?: string[]) => ({ resource: [resource], ...(operations ? { operation: operations } : {}) });

export class AdPloria implements INodeType {
    description: INodeTypeDescription = {
        displayName: 'AdPloria',
        name: 'adPloria',
        icon: { light: 'file:adploria.svg', dark: 'file:adploria.dark.svg' },
        group: ['transform'],
        version: 1,
        subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
        description: 'Generate on-brand ad images and videos, build template videos and schedule social posts',
        defaults: { name: 'AdPloria' },
        inputs: [NodeConnectionTypes.Main],
        outputs: [NodeConnectionTypes.Main],
        credentials: [{ name: 'adPloriaApi', required: true }],
        properties: [
            {
                displayName: 'Resource',
                name: 'resource',
                type: 'options',
                noDataExpression: true,
                options: [
                    { name: 'Account', value: 'account' },
                    { name: 'Media', value: 'media' },
                    { name: 'Post', value: 'post' },
                    { name: 'Template Project', value: 'template' },
                ],
                default: 'media',
            },

            // ---- Account
            {
                displayName: 'Operation',
                name: 'operation',
                type: 'options',
                noDataExpression: true,
                displayOptions: { show: show('account') },
                options: [
                    { name: 'Get Credits', value: 'credits', action: 'Get credit balance' },
                    { name: 'List Brands', value: 'brands', action: 'List brands' },
                    { name: 'List Models', value: 'models', action: 'List models and prices' },
                ],
                default: 'credits',
            },

            // ---- Media
            {
                displayName: 'Operation',
                name: 'operation',
                type: 'options',
                noDataExpression: true,
                displayOptions: { show: show('media') },
                options: [
                    { name: 'Generate Image', value: 'generateImage', action: 'Generate an image' },
                    { name: 'Generate Video', value: 'generateVideo', action: 'Generate a video' },
                    { name: 'Get Status', value: 'status', action: 'Get the status of a task' },
                ],
                default: 'generateImage',
            },
            { displayName: 'Prompt', name: 'prompt', type: 'string', typeOptions: { rows: 4 }, default: '', required: true, displayOptions: { show: show('media', ['generateImage', 'generateVideo']) }, description: 'What to create' },
            {
                displayName: 'Reference Image URLs',
                name: 'referenceImages',
                type: 'string',
                default: '',
                displayOptions: { show: show('media', ['generateImage']) },
                description: 'Optional. https links to product or reference images, comma or line separated. Switches to image-to-image',
            },
            {
                displayName: 'First-Frame Image URL',
                name: 'imageUrl',
                type: 'string',
                default: '',
                required: true,
                displayOptions: { show: show('media', ['generateVideo']) },
                description: 'Https link to the image the video starts from',
            },
            { displayName: 'Task ID', name: 'taskId', type: 'string', default: '', required: true, displayOptions: { show: show('media', ['status']) } },
            { displayName: 'Wait for Completion', name: 'wait', type: 'boolean', default: true, displayOptions: { show: show('media', ['generateImage', 'generateVideo']) }, description: 'Whether to wait until the result is ready. Turn off to get the task ID straight away and use the AdPloria Trigger for the result.' },
            { displayName: 'Timeout (Minutes)', name: 'timeout', type: 'number', default: 10, displayOptions: { show: { resource: ['media'], operation: ['generateImage', 'generateVideo'], wait: [true] } } },
            {
                displayName: 'Options',
                name: 'options',
                type: 'collection',
                placeholder: 'Add option',
                default: {},
                displayOptions: { show: show('media', ['generateImage', 'generateVideo']) },
                options: [
                    { displayName: 'Aspect Ratio', name: 'aspectRatio', type: 'string', default: '', placeholder: '9:16' },
                    { displayName: 'Audio', name: 'audio', type: 'boolean', default: true, description: 'Whether to generate audio (video only, where supported)' },
                    { displayName: 'Duration (Seconds)', name: 'duration', type: 'number', default: 8 },
                    { displayName: 'Model ID', name: 'model', type: 'string', default: '', description: 'From List Models. Leave empty for the cheapest model that can run the task.' },
                    { displayName: 'Name', name: 'name', type: 'string', default: '' },
                    { displayName: 'Variations', name: 'count', type: 'number', typeOptions: { minValue: 1, maxValue: 4 }, default: 1, description: 'How many outputs. Each one is charged.' },
                    { displayName: 'Watermark Text', name: 'watermark', type: 'string', default: '', description: 'Images only' },
                ],
            },

            // ---- Post
            {
                displayName: 'Operation',
                name: 'operation',
                type: 'options',
                noDataExpression: true,
                displayOptions: { show: show('post') },
                options: [
                    { name: 'Create', value: 'create', action: 'Publish schedule or draft a post' },
                    { name: 'Delete', value: 'delete', action: 'Cancel or remove a post' },
                    { name: 'List Channels', value: 'channels', action: 'List connected channels' },
                    { name: 'List Posts', value: 'list', action: 'List posts' },
                ],
                default: 'create',
            },
            { displayName: 'When', name: 'type', type: 'options', options: [{ name: 'Publish Now', value: 'now' }, { name: 'Schedule', value: 'schedule' }, { name: 'Save as Draft', value: 'draft' }], default: 'now', displayOptions: { show: show('post', ['create']) } },
            { displayName: 'Date', name: 'date', type: 'dateTime', default: '', required: true, displayOptions: { show: { resource: ['post'], operation: ['create'], type: ['schedule'] } } },
            { displayName: 'Text', name: 'text', type: 'string', typeOptions: { rows: 4 }, default: '', required: true, displayOptions: { show: show('post', ['create']) } },
            { displayName: 'Platform', name: 'platform', type: 'string', default: '', required: true, placeholder: 'x', displayOptions: { show: show('post', ['create']) }, description: 'Channel type, such as x, instagram, facebook, linkedin, bluesky (from List Channels). TikTok is not available yet.' },
            { displayName: 'Channel IDs', name: 'integrationIds', type: 'string', default: '', displayOptions: { show: show('post', ['create']) }, description: 'Optional. Specific connected channel IDs from List Channels, comma-separated. Empty posts to every connected channel of that platform' },
            { displayName: 'Media URLs', name: 'mediaUrls', type: 'string', default: '', displayOptions: { show: show('post', ['create']) }, description: 'Optional. https links to images or videos, comma or line separated (for example from a Generate node).' },
            { displayName: 'Post Group ID', name: 'group', type: 'string', default: '', required: true, displayOptions: { show: show('post', ['delete']) }, description: 'The group value from List Posts' },
            { displayName: 'From', name: 'from', type: 'dateTime', default: '', displayOptions: { show: show('post', ['list']) } },
            { displayName: 'To', name: 'to', type: 'dateTime', default: '', displayOptions: { show: show('post', ['list']) } },

            // ---- Template project
            {
                displayName: 'Operation',
                name: 'operation',
                type: 'options',
                noDataExpression: true,
                displayOptions: { show: show('template') },
                options: [
                    { name: 'Create', value: 'create', action: 'Create a template project' },
                    { name: 'Export', value: 'export', action: 'Render a project' },
                    { name: 'Get', value: 'get', action: 'Get a project' },
                    { name: 'List Templates', value: 'catalogue', action: 'List templates' },
                ],
                default: 'create',
            },
            { displayName: 'Template ID', name: 'templateId', type: 'string', default: '', required: true, displayOptions: { show: show('template', ['create']) }, description: 'From List Templates' },
            { displayName: 'Topic or Prompt', name: 'projectPrompt', type: 'string', typeOptions: { rows: 3 }, default: '', displayOptions: { show: show('template', ['create']) } },
            { displayName: 'Title', name: 'title', type: 'string', default: '', displayOptions: { show: show('template', ['create']) } },
            { displayName: 'Project ID', name: 'projectId', type: 'string', default: '', required: true, displayOptions: { show: show('template', ['export', 'get']) } },
            { displayName: 'Format', name: 'format', type: 'options', options: [{ name: 'Video', value: 'video' }, { name: 'Slides', value: 'slides' }, { name: 'GIF', value: 'gif' }], default: 'video', displayOptions: { show: show('template', ['export']) } },
        ],
		usableAsTool: true,
    };

    async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
        const items = this.getInputData();
        const out: INodeExecutionData[] = [];

        for (let i = 0; i < items.length; i++) {
            try {
                const resource = this.getNodeParameter('resource', i) as string;
                const operation = this.getNodeParameter('operation', i) as string;
                // One key per item and execution, so a retried run cannot charge or post twice.
                const idem = `n8n-${this.getExecutionId?.() ?? 'x'}-${this.getNode().id}-${i}`;
                let result: unknown;

                if (resource === 'account') {
                    const path = { credits: '/api/v1/credits', brands: '/api/v1/brands', models: '/api/v1/models' }[operation];
                    result = await apiRequest(this, 'GET', path as string);
                } else if (resource === 'media') {
                    if (operation === 'status') {
                        result = await apiRequest(this, 'GET', `/api/v1/media/${encodeURIComponent(this.getNodeParameter('taskId', i) as string)}`);
                    } else {
                        const options = this.getNodeParameter('options', i, {}) as IDataObject;
                        const referenceImages = operation === 'generateImage' ? splitList(this.getNodeParameter('referenceImages', i, '')) : [];
                        const body = clean({
                            type: operation === 'generateVideo' ? 'image_to_video' : referenceImages.length ? 'image_to_image' : 'text_to_image',
                            prompt: this.getNodeParameter('prompt', i) as string,
                            imageUrls: operation === 'generateVideo' ? [this.getNodeParameter('imageUrl', i) as string] : referenceImages,
                            ...options,
                        });
                        const started = (await apiRequest(this, 'POST', '/api/v1/media', body, undefined, idem)) as IDataObject;
                        if (!this.getNodeParameter('wait', i, true)) {
                            result = started;
                        } else {
                            const ids = (started.taskIds as string[]) ?? [started.taskId as string];
                            const finished: IDataObject[] = [];
                            for (const id of ids) finished.push(await waitForMedia(this, id, this.getNodeParameter('timeout', i, 10) as number));
                            const failed = finished.find((f) => f.status === 'failed');
                            if (failed) throw new NodeOperationError(this.getNode(), `Generation failed: ${String(failed.error ?? 'unknown error')}. Credits are refunded.`, { itemIndex: i });
                            result = finished.length === 1 ? { ...finished[0], creditsCharged: started.creditsCharged, balance: started.balance } : { tasks: finished, creditsCharged: started.creditsCharged, balance: started.balance };
                        }
                    }
                } else if (resource === 'post') {
                    if (operation === 'channels') {
                        result = await apiRequest(this, 'GET', '/api/v1/social/integrations');
                    } else if (operation === 'list') {
                        result = await apiRequest(this, 'GET', '/api/v1/social/posts', undefined, clean({ from: this.getNodeParameter('from', i, '') as string, to: this.getNodeParameter('to', i, '') as string }));
                    } else if (operation === 'delete') {
                        result = await apiRequest(this, 'DELETE', `/api/v1/social/posts/${encodeURIComponent(this.getNodeParameter('group', i) as string)}`);
                    } else {
                        const type = this.getNodeParameter('type', i) as string;
                        const integrationIds = splitList(this.getNodeParameter('integrationIds', i, ''));
                        const body = clean({
                            type,
                            date: type === 'schedule' ? (this.getNodeParameter('date', i) as string) : undefined,
                            channels: [clean({ platform: this.getNodeParameter('platform', i) as string, text: this.getNodeParameter('text', i) as string, integrationIds })],
                            mediaUrls: splitList(this.getNodeParameter('mediaUrls', i, '')),
                        });
                        result = await apiRequest(this, 'POST', '/api/v1/social/posts', body, undefined, idem);
                    }
                } else if (resource === 'template') {
                    if (operation === 'catalogue') result = await apiRequest(this, 'GET', '/api/v1/templates/catalogue');
                    else if (operation === 'get') result = await apiRequest(this, 'GET', `/api/v1/templates/projects/${encodeURIComponent(this.getNodeParameter('projectId', i) as string)}`);
                    else if (operation === 'export') {
                        result = await apiRequest(this, 'POST', `/api/v1/templates/projects/${encodeURIComponent(this.getNodeParameter('projectId', i) as string)}/export`, { format: this.getNodeParameter('format', i) as string }, undefined, idem);
                    } else {
                        result = await apiRequest(this, 'POST', '/api/v1/templates/projects', clean({ templateId: this.getNodeParameter('templateId', i) as string, prompt: this.getNodeParameter('projectPrompt', i, '') as string, title: this.getNodeParameter('title', i, '') as string }), undefined, idem);
                    }
                }

                const list = Array.isArray(result) ? result : [result];
                for (const entry of list) out.push({ json: entry as IDataObject, pairedItem: { item: i } });
            } catch (error) {
                if (this.continueOnFail()) {
                    out.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
                    continue;
                }
                throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
            }
        }
        return [out];
    }
}
