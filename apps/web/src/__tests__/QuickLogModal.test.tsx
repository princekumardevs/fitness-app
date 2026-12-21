import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { QuickLogModal } from '../components/QuickLogModal.tsx';
import type { ParseLogResponse } from '@fitness-app/shared';

describe('QuickLogModal Component', () => {
  const mockParseResponse: ParseLogResponse = {
    raw: 'incline 15kg 15, 14, 12 RIR 1',
    matchedExercise: {
      slug: 'incline-db-press',
      name: 'Incline DB Press',
    },
    sets: [
      {
        exerciseSlug: 'incline-db-press',
        exerciseName: 'Incline DB Press',
        load: 15,
        loadUnit: 'perHand',
        reps: 15,
        rir: 1,
        isWarmup: false,
      },
      {
        exerciseSlug: 'incline-db-press',
        exerciseName: 'Incline DB Press',
        load: 15,
        loadUnit: 'perHand',
        reps: 14,
        rir: 1,
        isWarmup: false,
      },
      {
        exerciseSlug: 'incline-db-press',
        exerciseName: 'Incline DB Press',
        load: 15,
        loadUnit: 'perHand',
        reps: 12,
        rir: 1,
        isWarmup: false,
      },
    ],
    warnings: [],
  };

  it('renders nothing when isOpen is false', () => {
    const { container } = render(
      <QuickLogModal isOpen={false} onClose={vi.fn()} onConfirmSets={vi.fn()} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('dictates locally into an editable draft and invalidates an older parse', async () => {
    let deliver: () => void;
    const abort = vi.fn();
    class Speech {
      get processLocally() {
        return this.local;
      }
      set processLocally(value: boolean) {
        this.local = value;
      }
      local = false;
      abort = abort;
      onresult = (_event: unknown) => {};
      start() {
        expect(this.local).toBe(true);
        deliver = () => this.onresult({ results: [[{ transcript: 'Incline 12 kilos 10 reps' }]] });
      }
    }
    vi.stubGlobal('SpeechRecognition', Speech);
    const parse = vi.fn().mockResolvedValue(mockParseResponse);
    const confirm = vi.fn();
    try {
      render(
        <QuickLogModal isOpen onClose={vi.fn()} onConfirmSets={confirm} onParseText={parse} />,
      );
      fireEvent.click(screen.getByText('Dictate on device'));
      act(() => deliver());
      expect(abort).toHaveBeenCalledOnce();
      expect(parse).not.toHaveBeenCalled();
      expect(screen.getByDisplayValue('Incline 12 kilos 10 reps')).toBeDefined();
      fireEvent.click(screen.getByText('Parse'));
      await screen.findByText(/Confirm & Log/);
      fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Another set' } });
      expect(screen.queryByText(/Confirm & Log/)).toBeNull();
      expect(confirm).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('renders input textarea and parse button when open', () => {
    render(<QuickLogModal isOpen={true} onClose={vi.fn()} onConfirmSets={vi.fn()} />);

    expect(screen.getByPlaceholderText(/incline 15kg/i)).toBeDefined();
    expect(screen.getByRole('button', { name: /parse/i })).toBeDefined();
  });

  it('calls onParseText and displays parsed set preview', async () => {
    const onParseMock = vi.fn().mockResolvedValue(mockParseResponse);

    render(
      <QuickLogModal
        isOpen={true}
        onClose={vi.fn()}
        onConfirmSets={vi.fn()}
        onParseText={onParseMock}
      />,
    );

    const textarea = screen.getByPlaceholderText(/incline 15kg/i);
    fireEvent.change(textarea, { target: { value: 'incline 15kg 15, 14, 12 RIR 1' } });

    const parseBtn = screen.getByRole('button', { name: /parse/i });
    fireEvent.click(parseBtn);

    expect(onParseMock).toHaveBeenCalledWith('incline 15kg 15, 14, 12 RIR 1');

    await waitFor(() => {
      expect(screen.getAllByText(/Incline DB Press/i).length).toBeGreaterThan(0);
      expect(screen.getByText(/15 reps/i)).toBeDefined();
      expect(screen.getByText(/14 reps/i)).toBeDefined();
      expect(screen.getByText(/12 reps/i)).toBeDefined();
    });
  });

  it('allows user to confirm parsed sets and fires onConfirmSets', async () => {
    const onConfirmMock = vi.fn();
    const onParseMock = vi.fn().mockResolvedValue(mockParseResponse);

    render(
      <QuickLogModal
        isOpen={true}
        onClose={vi.fn()}
        onConfirmSets={onConfirmMock}
        onParseText={onParseMock}
      />,
    );

    const textarea = screen.getByPlaceholderText(/incline 15kg/i);
    fireEvent.change(textarea, { target: { value: 'incline 15kg 15, 14, 12 RIR 1' } });

    fireEvent.click(screen.getByRole('button', { name: /parse/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /confirm & log/i })).toBeDefined();
    });

    fireEvent.click(screen.getByRole('button', { name: /confirm & log/i }));

    expect(onConfirmMock).toHaveBeenCalledTimes(1);
    expect(onConfirmMock).toHaveBeenCalledWith(mockParseResponse.sets);
  });
});
