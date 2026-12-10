/**
 * "Big brain" mode: a tiny Claude proxy that lives inside the Vite dev/preview server.
 * The API key is read here, on the Node side, from .env. It never reaches the browser.
 *
 *   GET  /api/claude/status  -> { configured, model }
 *   POST /api/claude/chat    -> NDJSON stream: {"t":"…"} … then {"done":true,…} or {"error":"…"}
 */
import type { Connect, Plugin } from 'vite'
import type { ServerResponse } from 'node:http'
import Anthropic from '@anthropic-ai/sdk'

export const DEFAULT_CLAUDE_MODEL = 'claude-opus-5-5'
const EFFORTS = new Set(['low', 'medium', 'high'])

type ChatBody = {
  system?: string
  messages: { role: 'user' | 'assistant'; content: string }[]
  maxTokens?: number
  effort?: 'low' | 'medium' | 'high'
}

function json(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(body))
}

async function readJson(req: Connect.IncomingMessage, limit = 200_000): Promise<unknown> {
  let size = 0
  const chunks: Buffer[] = []
  for await (const c of req) {
    size += c.length
    if (size > limit) throw new Error('Request too large')
    chunks.push(c as Buffer)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function validate(b: any): ChatBody | null {
  if (!b || !Array.isArray(b.messages) || b.messages.length === 0 || b.messages.length > 20) return null
  for (const m of b.messages)
    if (!m || (m.role !== 'user' && m.role !== 'assistant') || typeof m.content !== 'string') return null
  if (b.messages[0].role !== 'user') return null
  if (b.system !== undefined && typeof b.system !== 'string') return null
  return b
}

function friendlyError(e: unknown): { status: number; message: string } {
  if (e instanceof Anthropic.AuthenticationError)
    return { status: 401, message: 'Claude rejected the API key. Check ANTHROPIC_API_KEY in .env, then restart the dev server.' }
  if (e instanceof Anthropic.PermissionDeniedError)
    return { status: 403, message: 'This API key cannot use the selected Claude model.' }
  if (e instanceof Anthropic.RateLimitError) return { status: 429, message: 'Claude is rate limiting this key. Try again in a moment.' }
  if (e instanceof Anthropic.BadRequestError) return { status: 400, message: `Claude refused the request: ${e.message}` }
  if (e instanceof Anthropic.APIConnectionError) return { status: 502, message: 'Could not reach the Claude API. Check your connection.' }
  if (e instanceof Anthropic.APIError) return { status: e.status ?? 500, message: `Claude API error: ${e.message}` }
  return { status: 500, message: e instanceof Error ? e.message : String(e) }
}

export function claudeProxy(env: Record<string, string>): Plugin {
  const apiKey = env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY || ''
  const model = env.NEBULA_CLAUDE_MODEL || DEFAULT_CLAUDE_MODEL
  let client: Anthropic | null = null
  const getClient = () => (client ??= new Anthropic({ apiKey }))

  const handler: Connect.NextHandleFunction = async (req, res, next) => {
    const url = req.url?.split('?')[0]
    if (!url?.startsWith('/api/claude/')) return next()

    // Only this app may spend the key: refuse cross-site callers. A cross-origin JSON POST
    // also needs a CORS preflight, which this server never approves.
    const origin = req.headers.origin
    if (origin && new URL(origin).host !== req.headers.host) return json(res, 403, { error: 'Forbidden origin' })

    if (url === '/api/claude/status' && req.method === 'GET') return json(res, 200, { configured: Boolean(apiKey), model })

    if (url !== '/api/claude/chat' || req.method !== 'POST') return json(res, 404, { error: 'Not found' })
    if (!req.headers['content-type']?.includes('application/json')) return json(res, 415, { error: 'Expected JSON' })
    if (!apiKey)
      return json(res, 503, { error: 'No Claude key yet. Add ANTHROPIC_API_KEY=… to .env in the project folder, then restart the dev server.' })

    let body: ChatBody | null
    try {
      body = validate(await readJson(req))
    } catch {
      body = null
    }
    if (!body) return json(res, 400, { error: 'Malformed chat request' })

    const stream = getClient().beta.messages.stream({
      model,
      max_tokens: Math.min(Math.max(body.maxTokens ?? 4000, 256), 8000),
      ...(body.system ? { system: body.system } : {}),
      messages: body.messages,
      output_config: { effort: EFFORTS.has(body.effort ?? '') ? body.effort! : 'medium' },
      // If a safety classifier declines, the API re-runs the request on Anthropic's recommended fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    })
    res.on('close', () => {
      if (!res.writableFinished) stream.abort()
    })

    const write = (o: unknown) => res.write(JSON.stringify(o) + '\n')
    try {
      for await (const ev of stream) {
        if (!res.headersSent) res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-cache' })
        if (ev.type === 'content_block_delta' && ev.delta.type === 'text_delta') write({ t: ev.delta.text })
      }
      const final = await stream.finalMessage()
      if (!res.headersSent) res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-cache' })
      if (final.stop_reason === 'refusal') write({ error: 'Claude declined to answer this one.' })
      write({ done: true, model: final.model, stop: final.stop_reason, usage: { in: final.usage.input_tokens, out: final.usage.output_tokens } })
      res.end()
    } catch (e) {
      if (e instanceof Anthropic.APIUserAbortError || res.destroyed) return
      const { status, message } = friendlyError(e)
      console.error('[nebula claude]', message)
      if (!res.headersSent) return json(res, status, { error: message })
      write({ error: message })
      res.end()
    }
  }

  return {
    name: 'nebula-claude-proxy',
    configureServer: (server) => void server.middlewares.use(handler),
    configurePreviewServer: (server) => void server.middlewares.use(handler),
  }
}
