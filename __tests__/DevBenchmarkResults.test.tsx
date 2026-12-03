import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ReverbResults } from '../components/devBenchmark/ReverbResults';
import { TurnDetailModal } from '../components/devBenchmark/TurnDetailModal';
import { failedTurns } from '../utils/devBenchmark/report';
import type { BenchmarkRun } from '../utils/devBenchmark/types';

const run: BenchmarkRun = {
  startedAt: '2026-10-02T10:00:00.000Z',
  appVersion: '1.3.1',
  build: '42',
  mode: 'full',
  device: {
    id: 'device-a',
    name: 'Pixel 9',
    platform: 'android',
    osVersion: '16',
    ramGB: 12,
  },
  models: [
    {
      modelId: 1,
      modelName: 'Qwen 3 0.6B',
      modelSizeGB: 0.6,
      verdict: 'fail',
      loadMs: 2100,
      speed: { tokPerS: 31.4, ttftMs: 200, peakMemoryBytes: 1 },
      scenarios: [
        {
          scenarioId: 'base-chat',
          title: 'Base chat',
          verdict: 'fail',
          turns: [
            {
              index: 0,
              prompt: 'cześć',
              verdict: 'fail',
              attempts: [
                {
                  raw: 'Hello there and',
                  tidied: 'Hello there and',
                  final: 'Hello there and',
                  retries: [],
                  generationError: null,
                  timings: { ttftMs: 300, tokPerS: 20, turnMs: 4000 },
                  systemChars: 900,
                  promptMessages: 2,
                  findings: [
                    {
                      check: 'cut-off',
                      severity: 'fail',
                      expected: 'a finished answer',
                      actual: 'ends mid-sentence',
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    {
      modelId: 2,
      modelName: 'Big model',
      modelSizeGB: 8,
      verdict: 'warn',
      skippedReason: 'needs 9.8 GB free, 2.0 GB left',
      scenarios: [],
    },
  ],
};

jest.mock('react-native-device-info', () => ({
  __esModule: true,
  default: { isEmulatorSync: () => true },
}));

describe('dev benchmark results', () => {
  it('shows the whole turn with its answer and findings', () => {
    const onClose = jest.fn();
    render(
      <TurnDetailModal failedTurn={failedTurns(run)[0]!} onClose={onClose} />
    );

    expect(screen.getByText('Qwen 3 0.6B · Base chat turn 1')).toBeTruthy();
    expect(screen.getByText('cześć')).toBeTruthy();
    expect(screen.getByText('Hello there and')).toBeTruthy();
    expect(
      screen.getByText(
        'cut-off: expected a finished answer, got ends mid-sentence'
      )
    ).toBeTruthy();
    fireEvent.press(screen.getByText('Close'));

    expect(onClose).toHaveBeenCalled();
  });

  it('shows the Reverb numbers and the failure of a text', () => {
    render(
      <ReverbResults
        reverb={{
          status: 'error',
          error: 'en-long: timed out',
          chatModel: 'Qwen 3 4B',
          quality: 'balanced',
          speed: 1,
          memoryMetric: 'phys_footprint',
          modelLoadMs: 2500,
          peakMemoryBytes: 2 * 1024 ** 3,
          texts: [
            {
              id: 'en-short',
              language: 'en',
              voice: 'en_female_narrator',
              characters: 60,
              chunks: 1,
              timeToFirstAudioMs: 900,
              synthesisMs: 3000,
              audioSeconds: 4,
              realTimeFactor: 0.75,
            },
            {
              id: 'en-long',
              language: 'en',
              voice: 'en_female_narrator',
              characters: 600,
              chunks: 0,
              timeToFirstAudioMs: null,
              synthesisMs: null,
              audioSeconds: null,
              realTimeFactor: null,
              error: 'timed out',
            },
          ],
        }}
      />
    );

    expect(screen.getByText('Read aloud (Reverb)')).toBeTruthy();
    expect(screen.getByText('With Qwen 3 4B loaded')).toBeTruthy();
    expect(screen.getByText('en-short: RTF 0.75')).toBeTruthy();
    expect(screen.getByText('en-long: timed out')).toBeTruthy();
  });
});
