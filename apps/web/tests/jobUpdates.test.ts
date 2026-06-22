import { describe, expect, it } from 'vitest';
import { drainSseBuffer, parseSseEvent } from '../src/api/jobUpdates';

describe('web job update event parsing', () => {
  it('parses named SSE events with JSON data', () => {
    expect(parseSseEvent('id: 1\nevent: job.updated\ndata: {"job":{"id":"job-1"}}')).toEqual({
      event: 'job.updated',
      data: '{"job":{"id":"job-1"}}'
    });
  });

  it('ignores heartbeat comments', () => {
    expect(parseSseEvent(': keep-alive')).toBeNull();
  });

  it('drains complete events and preserves incomplete buffered text', () => {
    const events: string[] = [];

    const remaining = drainSseBuffer('event: job.updated\ndata: one\n\nevent: job.updated\ndata', (event) => {
      events.push(event.data);
    });

    expect(events).toEqual(['one']);
    expect(remaining).toBe('event: job.updated\ndata');
  });

  it('joins multi-line data fields with newlines', () => {
    expect(parseSseEvent('event: message\ndata: first\ndata: second')).toEqual({
      event: 'message',
      data: 'first\nsecond'
    });
  });
});
