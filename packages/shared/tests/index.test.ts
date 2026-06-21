import { describe, expect, it } from 'vitest';
import { getFlaggedCategories, isAllowedImageMimeType, isFlaggedLikelihood, type SafetyResult } from '../src/index';

describe('shared media rules', () => {
  it('detects flagged SafeSearch categories', () => {
    const safety: SafetyResult = {
      adult: 'LIKELY',
      spoof: 'POSSIBLE',
      medical: 'VERY_UNLIKELY',
      violence: 'VERY_LIKELY',
      racy: 'UNLIKELY'
    };

    expect(getFlaggedCategories(safety)).toEqual(['adult', 'violence']);
  });

  it('flags only LIKELY and VERY_LIKELY safety values', () => {
    expect(isFlaggedLikelihood('LIKELY')).toBe(true);
    expect(isFlaggedLikelihood('VERY_LIKELY')).toBe(true);
    expect(isFlaggedLikelihood('POSSIBLE')).toBe(false);
    expect(isFlaggedLikelihood('UNLIKELY')).toBe(false);
    expect(isFlaggedLikelihood('VERY_UNLIKELY')).toBe(false);
    expect(isFlaggedLikelihood('UNKNOWN')).toBe(false);
  });

  it('accepts only supported image MIME types', () => {
    expect(isAllowedImageMimeType('image/jpeg')).toBe(true);
    expect(isAllowedImageMimeType('image/png')).toBe(true);
    expect(isAllowedImageMimeType('image/webp')).toBe(true);
    expect(isAllowedImageMimeType('image/gif')).toBe(false);
  });
});
