# n8n-nodes-adploria

n8n nodes for [AdPloria](https://adploria.com): generate on-brand ad images and videos, build template videos, and schedule social posts from your workflows.

Full API reference: https://adploria.com/docs

## Install

**Self-hosted n8n:** Settings → Community nodes → Install → enter `n8n-nodes-adploria`.

**n8n Cloud:** the same screen, once community nodes are enabled for your instance.

## Get an API key

API access is included on every paid AdPloria plan (Sprout, Bloom and Agency). It is not available during the free trial.

1. In AdPloria open **Developers** and choose **Create key**.
2. Tick only the permissions your workflow needs (see below). The key is shown once.
3. In n8n create an **AdPloria API** credential and paste the key. Leave the API URL as `https://api.adploria.com`.

| Plan | Keys | Webhooks | Requests per minute per key |
| --- | --- | --- | --- |
| Sprout | 3 | 3 | 60 |
| Bloom | 10 | 10 | 120 |
| Agency | 20 | 10 | 300 |

| Permission | Needed for |
| --- | --- |
| `media:write` / `media:read` | Generate image or video / read status and models |
| `posts:write` / `posts:read` | Create and delete posts / list posts and channels |
| `templates:write` / `templates:read` | Create and export template projects / list templates |
| `account:read` | Credits and brands |
| `webhooks:write` | The AdPloria Trigger node |

## Nodes

**AdPloria**

| Resource | Operations |
| --- | --- |
| Media | Generate Image, Generate Video (optionally waits for the result), Get Status |
| Post | Create (now, scheduled or draft), List, Delete, List Channels |
| Template Project | List Templates, Create, Export, Get |
| Account | Get Credits, List Brands, List Models |

**AdPloria Trigger** starts a workflow when a generation finishes or fails. It registers its own signed webhook and checks the signature on every delivery, so you do not need to poll.

## Example: generate, then post

1. **AdPloria** → Media → Generate Image, with a prompt and *Wait for Completion* on.
2. **AdPloria** → Post → Create, with *When* set to Schedule, your text, a platform such as `x`, and the image URL from step 1 as the media URL.

For long videos switch *Wait for Completion* off and start the next part of the workflow from the **AdPloria Trigger** instead.

## Good to know

- Generation costs credits, charged when a task starts and refunded if it fails. If you leave the model empty the cheapest model that can run the task is used. List Models shows every model and its price.
- Create and Generate operations send an idempotency key, so a retried execution cannot charge or post twice.
- TikTok is not available through the API yet.

## Development

```bash
npm install --ignore-scripts
npm test
```

## Licence

MIT
