import { BadRequestException } from '@nestjs/common';
import {
  normalizeMacAddress,
  normalizeSerialNumber,
} from './endpoint-identifiers';

describe('endpoint identifier normalization', () => {
  it('trims and uppercases serial numbers and stores empty values as null', () => {
    expect(normalizeSerialNumber('  ab-123  ')).toBe('AB-123');
    expect(normalizeSerialNumber('   ')).toBeNull();
    expect(normalizeSerialNumber(undefined)).toBeNull();
  });

  it.each([
    ['AA-BB-CC-DD-EE-FF', 'aa:bb:cc:dd:ee:ff'],
    ['aabb.ccdd.eeff', null],
    ['  001122334455  ', '00:11:22:33:44:55'],
  ])('normalizes MAC input %s', (input, expected) => {
    if (expected === null) {
      expect(() => normalizeMacAddress(input)).toThrow(BadRequestException);
      return;
    }

    expect(normalizeMacAddress(input)).toBe(expected);
  });

  it('stores blank MAC addresses as null', () => {
    expect(normalizeMacAddress('  ')).toBeNull();
    expect(normalizeMacAddress(undefined)).toBeNull();
  });
});
