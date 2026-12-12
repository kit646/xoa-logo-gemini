import type { DetectionResult } from './watermark'
import type { WorkerRequest, WorkerResponse } from '../workers/watermarkWorker'

let workerInstance: Worker | null = null
const pending = new Map<
  string,
  { resolve: (res: WorkerResponse) => void; reject: (err: Error) => void }
>()

function getWorker(): Worker {
  if (!workerInstance) {
    workerInstance = new Worker(new URL('../workers/watermarkWorker.ts', import.meta.url), {
      type: 'module',
    })
    workerInstance.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const entry = pending.get(event.data.id)
      if (entry) {
        pending.delete(event.data.id)
        entry.resolve(event.data)
      }
    }
    workerInstance.onerror = (err) => {
      for (const entry of pending.values()) {
        entry.reject(new Error(err.message || 'Web Worker error'))
      }
      pending.clear()
    }
  }
  return workerInstance
}

export async function processImageInWorker(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  manualOverride?: { x: number; y: number; force?: boolean; strength?: number; forceInpaint?: boolean },
): Promise<{ detection: DetectionResult; cleanedData: Uint8ClampedArray }> {
  const id = crypto.randomUUID()
  const copy = new Uint8ClampedArray(rgba)
  const buffer = copy.buffer as ArrayBuffer

  const worker = getWorker()
  const response = await new Promise<WorkerResponse>((resolve, reject) => {
    pending.set(id, { resolve, reject })
    const req: WorkerRequest = { id, width, height, buffer, manualOverride }
    worker.postMessage(req, [buffer])
  })

  return {
    detection: response.detection,
    cleanedData: new Uint8ClampedArray(response.buffer),
  }
}
