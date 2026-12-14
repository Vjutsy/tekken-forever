import { describe, expect, it } from 'vitest';
import { DEFAULTS, KEYS, loadSettings, nextLevel, saveSettings, settingsSummary, type Store } from '../src/settings.ts';

function mem(init: Record<string, string> = {}): Store & { data: Record<string, string> } {
  const data = { ...init };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v) };
}

describe('settings', () => {
  it('starts from the defaults on a new device or with storage blocked', () => {
    expect(loadSettings(mem())).toEqual(DEFAULTS);
    expect(loadSettings(null)).toEqual(DEFAULTS);
    const blocked: Store = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
    };
    expect(loadSettings(blocked)).toEqual(DEFAULTS);
    expect(() => saveSettings(blocked, DEFAULTS)).not.toThrow();
  });

  it('saves and loads every setting', () => {
    const s = mem();
    saveSettings(s, { day: false, cpuLevel: 3, hints: false });
    expect(loadSettings(s)).toEqual({ day: false, cpuLevel: 3, hints: false });
  });

  it('keeps the choices made with the old menu (same keys)', () => {
    expect(KEYS).toMatchObject({ day: 'tf-day', cpuLevel: 'tf-cpu-level' });
    expect(loadSettings(mem({ 'tf-day': '0', 'tf-cpu-level': '1' }))).toMatchObject({ day: false, cpuLevel: 1, hints: true });
  });

  it('ignores a broken CPU level', () => {
    expect(loadSettings(mem({ 'tf-cpu-level': '7' })).cpuLevel).toBe(2);
    expect(loadSettings(mem({ 'tf-cpu-level': 'x' })).cpuLevel).toBe(2);
  });

  it('cycles the CPU level easy → medium → hard → easy', () => {
    expect([nextLevel(1), nextLevel(2), nextLevel(3)]).toEqual([2, 3, 1]);
  });

  it('sums the settings up in one menu line', () => {
    expect(settingsSummary(DEFAULTS, 'pc', false)).toBe("Справи → бій  •  Комп'ютер: середній  •  Граю на: ПК  •  Звук увімк.");
    expect(settingsSummary({ ...DEFAULTS, day: false }, 'phone', true)).toContain('Без справ — одразу бій');
  });
});
