import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Button, Modal } from './ui'

interface CameraCaptureModalProps {
  open: boolean
  title?: string
  maxDim?: number
  quality?: number
  onClose: () => void
  onCapture: (dataUrl: string) => void
}

function drawCompressed(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  maxDim: number,
  quality: number,
): string {
  const scale = Math.min(1, maxDim / Math.max(srcW || 1, srcH || 1))
  const w = Math.max(1, Math.round((srcW || 1) * scale))
  const h = Math.max(1, Math.round((srcH || 1) * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  ctx.drawImage(source, 0, 0, w, h)
  return canvas.toDataURL('image/jpeg', quality)
}

function compressFile(file: File, maxDim: number, quality: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read image file'))
    reader.onload = () => {
      const raw = reader.result
      if (typeof raw !== 'string') {
        reject(new Error('Invalid image data'))
        return
      }
      const img = new Image()
      img.onload = () => resolve(drawCompressed(img, img.naturalWidth, img.naturalHeight, maxDim, quality) || raw)
      img.onerror = () => resolve(raw)
      img.src = raw
    }
    reader.readAsDataURL(file)
  })
}

export function CameraIcon({ className = 'size-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3Z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  )
}

export function CameraCaptureModal({
  open,
  title = 'Capture Live Photo',
  maxDim = 900,
  quality = 0.82,
  onClose,
  onCapture,
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const fallbackInputRef = useRef<HTMLInputElement | null>(null)

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment')
  const [captured, setCaptured] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [retryKey, setRetryKey] = useState(0)

  const stopStream = useCallback(() => {
    const stream = streamRef.current
    if (stream) {
      stream.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    setReady(false)
  }, [])

  useEffect(() => {
    if (!open || captured) {
      stopStream()
      return
    }

    let cancelled = false
    const startCamera = async () => {
      setError(null)
      setReady(false)
      setStarting(true)

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setStarting(false)
        setError('Live camera is not available in this browser or connection. Use the device camera or choose a file below.')
        return
      }

      try {
        let stream: MediaStream
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 960 } },
            audio: false,
          })
        } catch {
          // Fallback to any available video device when facingMode constraint fails (common on desktops)
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false })
        }

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }

        streamRef.current = stream
        const video = videoRef.current
        if (video) {
          video.srcObject = stream
          await video.play().catch(() => undefined)
        }
        setReady(true)
      } catch (err) {
        if (cancelled) return
        const name = err instanceof DOMException ? err.name : ''
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setError('Camera permission was denied. Allow camera access in your browser settings, or pick a photo below.')
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setError('No camera was detected on this device. Connect a webcam or upload a photo below.')
        } else if (name === 'NotReadableError' || name === 'TrackStartError') {
          setError('Your camera is currently being used by another app. Close it and try again, or upload a photo below.')
        } else {
          setError('Could not start the live camera. Try again or use the fallback option below.')
        }
      } finally {
        if (!cancelled) setStarting(false)
      }
    }

    void startCamera()
    return () => {
      cancelled = true
      stopStream()
    }
  }, [open, captured, facingMode, retryKey, stopStream])

  useEffect(() => {
    if (!open) {
      setCaptured(null)
      setError(null)
      setStarting(false)
      stopStream()
    }
  }, [open, stopStream])

  const handleClose = () => {
    stopStream()
    setCaptured(null)
    setError(null)
    onClose()
  }

  const takePhoto = () => {
    const video = videoRef.current
    if (!video || !video.videoWidth || !video.videoHeight) return
    const url = drawCompressed(video, video.videoWidth, video.videoHeight, maxDim, quality)
    if (url) {
      stopStream()
      setCaptured(url)
    }
  }

  const usePhoto = () => {
    if (!captured) return
    const finalUrl = captured
    setCaptured(null)
    setError(null)
    onCapture(finalUrl)
    onClose()
  }

  const handleFallbackPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const dataUrl = await compressFile(file, maxDim, quality)
      stopStream()
      setCaptured(dataUrl)
      setError(null)
    } catch {
      setError('Could not read the selected image. Please try another file.')
    }
  }

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={
        <span className="inline-flex items-center gap-2">
          <CameraIcon className="size-5 text-indigo-600" />
          {title}
        </span>
      }
      footer={
        captured ? (
          <>
            <Button variant="secondary" onClick={() => setCaptured(null)}>
              Retake
            </Button>
            <Button onClick={usePhoto}>Use Photo</Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={handleClose}>
              Cancel
            </Button>
            {ready && (
              <Button variant="secondary" onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}>
                Flip Camera
              </Button>
            )}
            <Button onClick={takePhoto} disabled={!ready}>
              Capture
            </Button>
          </>
        )
      }
    >
      <input
        ref={fallbackInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={handleFallbackPick}
      />

      <div className="mx-auto flex w-full max-w-2xl flex-col items-center gap-3">
        <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
          {captured ? (
            <img src={captured} alt="Captured preview" className="size-full object-contain" />
          ) : error ? (
            <div className="flex max-w-md flex-col items-center gap-3 px-6 py-8 text-center">
              <div className="grid size-12 place-items-center rounded-full bg-slate-800 text-slate-300">
                <CameraIcon className="size-6" />
              </div>
              <p className="text-sm font-medium text-slate-100">{error}</p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <Button variant="secondary" onClick={() => setRetryKey((k) => k + 1)}>
                  Try Again
                </Button>
                <Button onClick={() => fallbackInputRef.current?.click()}>
                  Open Camera / Pick File
                </Button>
              </div>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`size-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''}`}
              />
              {starting && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/75 text-sm font-medium text-white">
                  <span className="size-6 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                  Starting camera…
                </div>
              )}
            </>
          )}
        </div>

        <p className="text-center text-xs text-slate-500">
          {captured
            ? 'Check the photo clarity. Click "Use Photo" to attach it or "Retake" to shoot again.'
            : error
              ? 'You can also close this window and click Upload to pick an existing image.'
              : 'Position the cloth clearly inside the frame and click Capture.'}
        </p>
      </div>
    </Modal>
  )
}
