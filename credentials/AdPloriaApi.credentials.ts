import type { IAuthenticateGeneric, ICredentialTestRequest, ICredentialType, Icon, INodeProperties } from 'n8n-workflow';

export class AdPloriaApi implements ICredentialType {
    name = 'adPloriaApi';
    displayName = 'AdPloria API';
    icon: Icon = { light: 'file:adploria.svg', dark: 'file:adploria.dark.svg' };
    documentationUrl = 'https://adploria.com/docs/api';
    properties: INodeProperties[] = [
        {
            displayName: 'API Key',
            name: 'apiKey',
            type: 'string',
            typeOptions: { password: true },
            default: '',
            required: true,
            description: 'Create one in AdPloria under Settings → API keys. It starts with adp_live_',
        },
        {
            displayName: 'API URL',
            name: 'baseUrl',
            type: 'string',
            default: 'https://api.adploria.com',
            description: 'Only change this for a self-hosted or test environment',
        },
    ];

    authenticate: IAuthenticateGeneric = {
        type: 'generic',
        properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}' } },
    };

    test: ICredentialTestRequest = {
        request: { baseURL: '={{$credentials.baseUrl}}', url: '/api/v1/models', method: 'GET' },
    };
}
