import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { normalizeBarcode } from '../core/barcode';
import { Icon } from './icon';

type Detect = (video: HTMLVideoElement) => Promise<string | null>;

const NATIVE_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code'];

/**
 * Full-screen camera barcode scanner.
 * Uses the browser's built-in BarcodeDetector when it exists (Android Chrome, macOS),
 * otherwise ZXing (iOS Safari, Windows, Firefox), loaded on demand.
 */
@Component({
  selector: 'app-barcode-scanner',
  imports: [FormsModule, Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="scanner" role="dialog" aria-modal="true" [attr.aria-label]="title()">
      <header class="scanner-bar">
        <span class="scanner-title">{{ title() }}</span>
        <button type="button" class="icon-btn on-dark" (click)="closed.emit()" aria-label="Close scanner">
          <app-icon name="close" />
        </button>
      </header>
      <div class="scanner-view">
        <video #video playsinline muted autoplay></video>
        <div class="reticle" [class.hit]="hit()"></div>
        <p class="scanner-status">{{ status() }}</p>
      </div>
      <div class="scanner-bottom">
        <form class="row" (ngSubmit)="submitManual()">
          <input class="input" name="manual" [(ngModel)]="manual" inputmode="numeric"
            autocomplete="off" placeholder="…or type the barcode number" />
          <button class="btn" type="submit" [disabled]="!manual.trim()">Use</button>
        </form>
        @if (allowSkip()) {
          <button type="button" class="btn ghost on-dark" (click)="skipped.emit()">
            No barcode? Add the product by name
          </button>
        }
      </div>
    </div>
  `,
})
export class BarcodeScanner implements AfterViewInit, OnDestroy {
  title = input('Scan a barcode');
  allowSkip = input(false);
  scanned = output<string>();
  closed = output<void>();
  skipped = output<void>();

  protected status = signal('Starting camera…');
  protected hit = signal(false);
  protected manual = '';

  private video = viewChild.required<ElementRef<HTMLVideoElement>>('video');
  private stream: MediaStream | null = null;
  private stopped = false;

  async ngAfterViewInit(): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.status.set('This browser can’t use the camera here (it needs HTTPS). Type the barcode below.');
      return;
    }
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
    } catch (e) {
      this.status.set(cameraError(e));
      return;
    }
    if (this.stopped) return this.stopStream();

    const video = this.video().nativeElement;
    video.srcObject = this.stream;
    await video.play().catch(() => undefined);
    this.status.set('Point the camera at the barcode');

    const detect = (await nativeDetector()) ?? (await zxingDetector());
    this.loop(video, detect);
  }

  ngOnDestroy(): void {
    this.stopped = true;
    this.stopStream();
  }

  protected submitManual(): void {
    const code = normalizeBarcode(this.manual);
    if (code) this.finish(code);
  }

  private async loop(video: HTMLVideoElement, detect: Detect): Promise<void> {
    while (!this.stopped) {
      if (video.readyState >= 2 && video.videoWidth > 0) {
        try {
          const code = await detect(video);
          if (code && !this.stopped) {
            this.hit.set(true);
            navigator.vibrate?.(60);
            await new Promise((r) => setTimeout(r, 250));
            this.finish(normalizeBarcode(code));
            return;
          }
        } catch {
          // No barcode in this frame.
        }
      }
      await new Promise((r) => setTimeout(r, 120));
    }
  }

  private finish(code: string): void {
    this.stopped = true;
    this.stopStream();
    this.scanned.emit(code);
  }

  private stopStream(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }
}

interface NativeBarcodeDetector {
  detect(source: CanvasImageSource): Promise<{ rawValue: string }[]>;
}

async function nativeDetector(): Promise<Detect | null> {
  const BD = (globalThis as any).BarcodeDetector;
  if (!BD) return null;
  try {
    const supported: string[] = await BD.getSupportedFormats();
    const formats = NATIVE_FORMATS.filter((f) => supported.includes(f));
    if (!formats.length) return null;
    const detector: NativeBarcodeDetector = new BD({ formats });
    return async (video) => (await detector.detect(video))[0]?.rawValue ?? null;
  } catch {
    return null;
  }
}

async function zxingDetector(): Promise<Detect> {
  const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
    import('@zxing/browser'),
    import('@zxing/library'),
  ]);
  const hints = new Map<any, any>([
    [
      DecodeHintType.POSSIBLE_FORMATS,
      [
        BarcodeFormat.EAN_13,
        BarcodeFormat.EAN_8,
        BarcodeFormat.UPC_A,
        BarcodeFormat.UPC_E,
        BarcodeFormat.CODE_128,
        BarcodeFormat.CODE_39,
        BarcodeFormat.ITF,
        BarcodeFormat.QR_CODE,
      ],
    ],
    [DecodeHintType.TRY_HARDER, true],
  ]);
  const reader = new BrowserMultiFormatReader(hints);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  return async (video) => {
    // Decode the central band of the frame, where the on-screen guide is.
    const w = video.videoWidth;
    const h = video.videoHeight;
    const cropW = Math.round(w * 0.9);
    const cropH = Math.round(h * 0.6);
    const scale = Math.min(1, 960 / cropW);
    canvas.width = Math.round(cropW * scale);
    canvas.height = Math.round(cropH * scale);
    ctx.drawImage(video, (w - cropW) / 2, (h - cropH) / 2, cropW, cropH, 0, 0, canvas.width, canvas.height);
    return reader.decodeFromCanvas(canvas).getText();
  };
}

function cameraError(e: unknown): string {
  const name = (e as { name?: string })?.name;
  if (name === 'NotAllowedError') return 'Camera access was blocked. Allow it in your browser settings, or type the barcode below.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera found. Type the barcode below.';
  if (name === 'NotReadableError') return 'The camera is in use by another app. Close it and try again.';
  return 'Couldn’t start the camera. Type the barcode below.';
}
