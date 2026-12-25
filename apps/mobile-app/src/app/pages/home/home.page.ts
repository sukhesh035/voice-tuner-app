import { Component, ChangeDetectionStrategy, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular/standalone';
import { AnalyticsService } from '../../core/services/analytics.service';
import {
  VOICE_OPTIONS,
  VoiceAnswer,
  readAnswer,
  saveAnswer,
  suggestionFor,
} from './checkin';

@Component({
  selector: 'app-home',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, IonContent],
  templateUrl: './home.page.html',
  styleUrls: ['./home.page.scss'],
})
export class HomePage {
  private readonly router = inject(Router);
  private readonly analytics = inject(AnalyticsService);

  readonly options = VOICE_OPTIONS;
  readonly answer = signal<VoiceAnswer | null>(readAnswer(localStorage));
  readonly suggestion = computed(() => {
    const answer = this.answer();
    return answer ? suggestionFor(answer) : null;
  });

  readonly when = this.whenLabel();

  constructor() {
    void this.analytics.logEvent('home_viewed');
  }

  choose(answer: VoiceAnswer): void {
    this.answer.set(answer);
    saveAnswer(localStorage, answer);
    void this.analytics.logEvent('checkin_answered', { answer });
  }

  onKeydown(event: KeyboardEvent, index: number): void {
    const step =
      event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1
      : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1
      : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = (index + step + VOICE_OPTIONS.length) % VOICE_OPTIONS.length;
    this.choose(VOICE_OPTIONS[next].id);
  }

  start(): void {
    const suggestion = this.suggestion();
    if (!suggestion) return;

    void this.analytics.logEvent('suggestion_started', {
      answer: this.answer() ?? '',
      session: suggestion.name,
    });

    const queryParams =
      suggestion.route === '/metronome' ? { tab: 'tanpura' }
      : suggestion.raga ? { raga: suggestion.raga }
      : {};

    void this.router.navigate([suggestion.route], { queryParams });
  }

  private whenLabel(): string {
    const now = new Date();
    const day = now.toLocaleDateString(undefined, { weekday: 'long' });
    const time = now
      .toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
      .toLowerCase();
    return `${day} · ${time}`;
  }
}
