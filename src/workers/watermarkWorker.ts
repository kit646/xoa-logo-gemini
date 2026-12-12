import { processImageBuffer, type DetectionResult } from '../core/watermark'

export interface WorkerRequest {
  id: string
  width: number
  height: number
  buffer: ArrayBuffer
  manualOverride?: { x: number; y: number; force?: boolean; strength?: number; forceInpaint?: boolean }
}

export interface WorkerResponse {
  id: string
  width: number
  height: number
  detection: DetectionResult
  buffer: ArrayBuffer
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const { id, width, height, buffer, manualOverride } = event.data
  const rgba = new Uint8ClampedArray(buffer)
  const result = processImageBuffer(rgba, width, height, manualOverride)

  const outBuffer = result.cleanedData.buffer as ArrayBuffer
  const response: WorkerResponse = {
    id,
    width: result.width,
    height: result.height,
    detection: result.detection,
    buffer: outBuffer,
  }
  self.postMessage(response, { transfer: [outBuffer] })
}
