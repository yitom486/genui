import type { GenUiActionHandler } from './actions.js'

interface Cached {
  handler: GenUiActionHandler
  expires: number
  json: string
}
interface Pending {
  handler: GenUiActionHandler
  controller: AbortController
  readers: number
  promise: Promise<string>
}

/** One host-owned instance per user/session. Only validated JSON crosses reader boundaries. */
export class GenUiQueryCache {
  private readonly values = new Map<string, Cached>()
  private readonly pending = new Map<string, Pending>()

  constructor(private readonly ttlMs: number, private readonly maxEntries = 32) {
    if (!Number.isSafeInteger(ttlMs) || ttlMs <= 0 || !Number.isSafeInteger(maxEntries) || maxEntries <= 0) {
      throw new RangeError('查询缓存有效期和容量必须为正整数')
    }
  }

  clear() {
    this.values.clear()
    const active = [...this.pending.values()]
    this.pending.clear()
    for (const item of active) item.controller.abort()
  }

  /** @internal */
  async read(key: string, handler: GenUiActionHandler, signal: AbortSignal, fresh: boolean,
    load: (signal: AbortSignal) => Promise<string>): Promise<unknown> {
    signal.throwIfAborted()
    const hit = this.values.get(key)
    if (hit) {
      this.values.delete(key)
      if (!fresh && hit.handler === handler && hit.expires > Date.now()) {
        this.values.set(key, hit)
        return JSON.parse(hit.json)
      }
    }
    let task = this.pending.get(key)
    if (!task || task.handler !== handler) {
      task?.controller.abort()
      const controller = new AbortController()
      const promise = load(controller.signal).then(json => {
        controller.signal.throwIfAborted()
        if (this.values.size >= this.maxEntries) this.values.delete(this.values.keys().next().value!)
        this.values.set(key, { handler, json, expires: Date.now() + this.ttlMs })
        return json
      }).finally(() => {
        if (this.pending.get(key)?.controller === controller) this.pending.delete(key)
      })
      task = { handler, promise, controller, readers: 0 }
      this.pending.set(key, task)
    }
    return this.subscribe(key, task, signal)
  }

  private subscribe(key: string, task: Pending, signal: AbortSignal) {
    task.readers++
    const shared = task.controller.signal
    return new Promise<unknown>((resolve, reject) => {
      let done = false
      function cancel() {
        finish()
        reject(new Error('查询已取消'))
      }
      const finish = () => {
        if (done) return
        done = true
        signal.removeEventListener('abort', cancel)
        shared.removeEventListener('abort', cancel)
        if (--task.readers === 0 && this.pending.get(key) === task) {
          this.pending.delete(key)
          task.controller.abort()
        }
      }
      signal.addEventListener('abort', cancel, { once: true })
      shared.addEventListener('abort', cancel, { once: true })
      if (signal.aborted || shared.aborted) cancel()
      task.promise.then(json => {
        finish()
        resolve(JSON.parse(json))
      }, error => {
        finish()
        reject(error)
      })
    })
  }
}
