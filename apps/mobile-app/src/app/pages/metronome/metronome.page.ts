import { Component, OnDestroy, OnInit, signal, ChangeDetectionStrategy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import {
  IonContent, IonHeader, IonTitle, IonToolbar,
  IonRange, IonSelect, IonSelectOption,
  IonSegment, IonSegmentButton, IonLabel,
  ViewWillLeave
} from '@ionic/angular/standalone';
import { AnalyticsService } from '../../core/services/analytics.service';
import { ApiService } from '../../core/services/api.service';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '@voice-tuner/auth';
import { TanpuraPlayerService, MusicalKey } from '@voice-tuner/tanpura-player';
import { KeepAwake } from '@capacitor-community/keep-awake';
import { SilentModeNoticeComponent } from '../../shared/components/silent-mode-notice/silent-mode-notice.component';

const BEAT_FLASH_MS = 100;

const BPM_LABELS: Record<string, [number, number]> = {
  'Largo':   [20, 50],
  'Adagio':  [51, 70],
  'Andante': [71, 95],
  'Moderato':[96, 120],
  'Allegro': [121, 160],
  'Vivace':  [161, 200],
  'Presto':  [201, 250],
};

function tempoLabel(bpm: number): string {
  for (const [label, [lo, hi]] of Object.entries(BPM_LABELS)) {
    if (bpm >= lo && bpm <= hi) return label;
  }
  return 'Moderato';
}

const DRONE_KEYS: MusicalKey[] = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];

// String names for the default 'Sa-Pa-Sa' string config (indices 0–2)
const DRONE_STRING_LABELS = ['Sa', 'Pa', 'Sa'];

@Component({
  selector: 'app-metronome',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    IonContent, IonHeader, IonTitle, IonToolbar,
    IonRange, IonSelect, IonSelectOption,
    IonSegment, IonSegmentButton, IonLabel,
    SilentModeNoticeComponent,
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar>
        <ion-title>Tala</ion-title>
      </ion-toolbar>
    </ion-header>

    <ion-content>
      <div class="metronome-page">

        <app-silent-mode-notice />

        <!-- Mode Tabs -->
        <ion-segment
          [value]="activeTab()"
          (ionChange)="setTab($event)"
          class="mode-segment"
        >
          <ion-segment-button value="metronome">
            <ion-label>Metronome</ion-label>
          </ion-segment-button>
          <ion-segment-button value="tanpura">
            <ion-label>Tanpura</ion-label>
          </ion-segment-button>
        </ion-segment>

        @if (activeTab() === 'metronome') {

        <!-- BPM Display Card -->
        <div class="bpm-card">
          <div class="bpm-glow" [class.active]="isPlaying()"></div>
          <input
            class="bpm-input"
            type="number"
            [value]="bpm()"
            (change)="onBpmInput($event)"
            min="20"
            max="250"
          />
          <span class="bpm-label">BPM</span>
          <span class="tempo-label">{{ tempoLabel(bpm()) }}</span>
        </div>

        <!-- Beat Rings -->
        <div class="beat-rings">
          <div class="ring ring-1" [class.active]="isPlaying() && beatActive()"></div>
          <div class="ring ring-2" [class.active]="isPlaying() && beatActive()"></div>
          <div class="ring ring-3" [class.active]="isPlaying() && beatActive()"></div>
          <div class="ring ring-4" [class.active]="isPlaying() && beatActive()"></div>
          <div class="beat-dot" [class.active]="isPlaying() && beatActive()"></div>
        </div>

        <!-- Tempo Slider -->
        <div class="slider-section">
          <ion-range
            [value]="bpm()"
            [min]="20"
            [max]="250"
            [step]="1"
            [pin]="true"
            (ionChange)="onBpmSlider($event)"
          ></ion-range>
          <div class="range-labels">
            <span>Largo</span>
            <span>Presto</span>
          </div>
        </div>

        <!-- Play Button -->
        <button
          class="play-btn"
          [class.is-playing]="isPlaying()"
          (click)="togglePlay()"
        >
          <div class="play-btn__icon">
            @if (isPlaying()) {
            <div class="stop-bars">
              <span></span><span></span>
            </div>
            } @else {
            <svg width="24" height="24" viewBox="0 0 24 24" fill="white">
              <path d="M8 5v14l11-7z"/>
            </svg>
            }
          </div>
          <span class="play-btn__label">{{ isPlaying() ? 'Stop' : 'Start' }}</span>
        </button>

        }

        @if (activeTab() === 'tanpura') {

        <!-- Tanpura Drone -->
        <div class="drone-card">
          <div class="drone-title">Tanpura Drone</div>

          <!-- Play / Stop Button -->
          <button
            class="play-btn drone-play-btn"
            [class.is-playing]="droneOn()"
            (click)="toggleDrone()"
          >
            <div class="play-btn__icon">
              @if (droneOn()) {
              <div class="stop-bars">
                <span></span><span></span>
              </div>
              } @else {
              <svg width="24" height="24" viewBox="0 0 24 24" fill="white">
                <path d="M8 5v14l11-7z"/>
              </svg>
              }
            </div>
            <span class="play-btn__label">{{ droneOn() ? 'Stop' : 'Play' }}</span>
          </button>

          <!-- Active String Indicator -->
          <div class="string-indicators">
            @for (name of stringLabels; track name; let i = $index) {
            <div
              class="string-indicator"
              [class.active]="droneOn() && currentString() === i"
            >
              <span class="string-indicator__name">{{ name }}</span>
            </div>
            }
          </div>

          <div class="drone-controls">
            <div class="drone-control">
              <label class="drone-control__label">Tempo</label>
              <ion-range
                [value]="droneTempo()"
                [min]="0"
                [max]="10"
                [step]="1"
                (ionChange)="onDroneTempo($event)"
                class="drone-range"
              ></ion-range>
            </div>
            <div class="drone-control">
              <label class="drone-control__label">Key</label>
              <ion-select
                [value]="droneKey()"
                (ionChange)="onDroneKey($event)"
                class="drone-select"
              >
                @for (key of droneKeys; track key) {
                <ion-select-option [value]="key">{{ key }}</ion-select-option>
                }
              </ion-select>
            </div>
            <div class="drone-control">
              <label class="drone-control__label">Volume</label>
              <ion-range
                [value]="droneVolume()"
                [min]="0"
                [max]="1"
                [step]="0.01"
                (ionChange)="onDroneVolume($event)"
                class="drone-range"
              ></ion-range>
            </div>
          </div>
        </div>

        }

      </div>
    </ion-content>
  `,
  styleUrls: ['./metronome.page.scss']
})
export class MetronomePage implements OnInit, OnDestroy, ViewWillLeave {
  readonly bpm = signal<number>(120);
  readonly isPlaying = signal<boolean>(false);
  readonly beatActive = signal<boolean>(false);
  readonly activeTab = signal<'metronome' | 'tanpura'>('metronome');

  readonly droneOn = signal<boolean>(false);
  readonly droneKey = signal<MusicalKey>('C');
  readonly droneVolume = signal<number>(0.7);
  readonly droneTempo = signal<number>(5);
  readonly droneKeys = DRONE_KEYS;
  readonly stringLabels = DRONE_STRING_LABELS;
  readonly currentString = signal<number>(0);

  private audioCtx: AudioContext | null = null;
  private timerId: ReturnType<typeof setInterval> | null = null;
  private flashTimeoutId: ReturnType<typeof setTimeout> | null = null;
  private sessionStartAt: number | null = null;
  private droneStartAt: number | null = null;
  private readonly analytics = inject(AnalyticsService);
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly tanpura = inject(TanpuraPlayerService);
  private tanpuraSub: Subscription | null = null;

  tempoLabel = tempoLabel;

  ngOnInit(): void {
    // Home's "rest" suggestion opens the drone directly.
    if (this.route.snapshot.queryParamMap.get('tab') === 'tanpura') {
      this.activeTab.set('tanpura');
    }
    // Track which tanpura string is currently plucking so the UI can highlight it.
    this.tanpuraSub = this.tanpura.state$.subscribe(state => {
      this.currentString.set(state.currentString);
    });
  }

  onBpmSlider(event: Event): void {
    const value = (event as CustomEvent).detail.value;
    this.bpm.set(value);
    this.restartIfPlaying();
  }

  onBpmInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    let value = parseInt(input.value, 10);
    if (isNaN(value)) value = 120;
    value = Math.max(20, Math.min(250, value));
    this.bpm.set(value);
    input.value = String(value);
    this.restartIfPlaying();
  }

  togglePlay(): void {
    if (this.isPlaying()) {
      this.stop();
    } else {
      this.start();
    }
  }

  setTab(event: Event): void {
    this.activeTab.set((event as CustomEvent).detail.value as 'metronome' | 'tanpura');
  }

  toggleDrone(): void {
    const on = !this.droneOn();
    this.droneOn.set(on);
    this.syncKeepAwake();
    this.analytics.logEvent('drone_toggled', { on, source: 'metronome' });
    if (on) {
      this.droneStartAt = Date.now();
      this.tanpura.setKey(this.droneKey());
      this.tanpura.setVolume(this.droneVolume());
      this.tanpura.setTempo(this.droneTempo());
      this.tanpura.play();
    } else {
      this.recordDroneRest();
      this.tanpura.stop();
    }
  }

  /** A listened drone counts as practice once it has run for a minute. */
  private recordDroneRest(): void {
    const startedAt = this.droneStartAt;
    this.droneStartAt = null;
    if (!startedAt) return;

    const minutes = Math.round((Date.now() - startedAt) / 60000);
    if (minutes < 1) return;
    if (!this.auth.currentUser?.emailVerified) return;

    void this.api.checkin(minutes).catch(() => {
      // Offline or signed out mid-session — the next practice will record it.
    });
  }

  onDroneTempo(event: Event): void {
    const tempo = (event as CustomEvent).detail.value as number;
    this.droneTempo.set(tempo);
    this.analytics.logEvent('drone_tempo_changed', { tempo });
    this.tanpura.setTempo(tempo);
  }

  onDroneKey(event: Event): void {
    const key = (event as CustomEvent).detail.value as MusicalKey;
    this.droneKey.set(key);
    this.analytics.logEvent('drone_key_changed', { key, source: 'metronome' });
    if (this.droneOn()) {
      this.tanpura.setKey(key);
    }
  }

  onDroneVolume(event: Event): void {
    const vol = (event as CustomEvent).detail.value as number;
    this.droneVolume.set(vol);
    this.analytics.logEvent('drone_volume_changed', { volume: vol });
    this.tanpura.setVolume(vol);
  }

  private async start(): Promise<void> {
    if (!this.audioCtx) {
      this.audioCtx = new AudioContext();
    }
    if (this.audioCtx.state === 'suspended') {
      try {
        await this.audioCtx.resume();
      } catch {
        this.isPlaying.set(false);
        return;
      }
    }
    this.isPlaying.set(true);
    this.sessionStartAt = Date.now();
    this.analytics.logCtaTap('metronome_start', { bpm: this.bpm() });
    this.scheduleTick();
    this.syncKeepAwake();
  }

  private stop(): void {
    const durationSeconds = this.sessionStartAt ? Math.round((Date.now() - this.sessionStartAt) / 1000) : 0;
    this.sessionStartAt = null;
    this.isPlaying.set(false);
    this.beatActive.set(false);
    this.analytics.logCtaTap('metronome_stop', { bpm: this.bpm(), duration_seconds: durationSeconds });
    this.syncKeepAwake();
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.flashTimeoutId !== null) {
      clearTimeout(this.flashTimeoutId);
      this.flashTimeoutId = null;
    }
  }

  private restartIfPlaying(): void {
    if (this.isPlaying()) {
      this.stop();
      this.start();
    }
  }

  private scheduleTick(): void {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
    }
    const intervalMs = 60000 / this.bpm();
    this.tick();
    this.timerId = setInterval(() => this.tick(), intervalMs);
  }

  private tick(): void {
    this.playClick();
    this.beatActive.set(true);
    this.flashTimeoutId = setTimeout(() => this.beatActive.set(false), BEAT_FLASH_MS);
  }

  private playClick(): void {
    if (!this.audioCtx) return;
    const ctx = this.audioCtx;
    const duration = 0.04; // 40ms click
    const frameCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, frameCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // White noise with a fast exponential decay = a short, loud "tick".
    for (let i = 0; i < frameCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / frameCount, 3);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = 1.0;
    src.connect(gain);
    gain.connect(ctx.destination);
    src.start();
  }

  /** Keep the screen on while the metronome or drone is running; let it sleep otherwise. */
  private syncKeepAwake(): void {
    if (this.isPlaying() || this.droneOn()) {
      void KeepAwake.keepAwake().catch(() => {});
    } else {
      void KeepAwake.allowSleep().catch(() => {});
    }
  }

  ionViewWillLeave(): void {
    this.stop();
    this.tanpura.stop();
    this.droneOn.set(false);
    this.syncKeepAwake();
  }

  ngOnDestroy(): void {
    this.tanpuraSub?.unsubscribe();
    this.tanpuraSub = null;
    this.stop();
    this.tanpura.stop();
    this.droneOn.set(false);
    this.syncKeepAwake();
    this.audioCtx?.close();
    this.audioCtx = null;
  }
}