import { describe, it, expect } from 'vitest';
import { serializeSetsToCSV, serializeDailyToCSV, serializeMeasurementsToCSV } from '../export.js';

describe('CSV Export Serializers', () => {
  describe('serializeSetsToCSV', () => {
    it('serializes set records into CSV with header', () => {
      const records = [
        {
          sessionDate: '2026-11-01',
          planDayKey: 'D1',
          exercise: 'incline-db-press',
          setIndex: 1,
          load: 15,
          reps: 15,
          rir: 1,
          isWarmup: false,
        },
        {
          sessionDate: '2026-11-01',
          planDayKey: 'D1',
          exercise: 'incline-db-press',
          setIndex: 2,
          load: 15,
          reps: 12,
          rir: 2,
          isWarmup: false,
        },
      ];

      const csv = serializeSetsToCSV(records);
      const lines = csv.trim().split('\n');

      expect(lines[0]).toBe('date,planDayKey,exercise,setIndex,load,reps,rir,isWarmup');
      expect(lines[1]).toBe('2026-11-01,D1,incline-db-press,1,15,15,1,false');
      expect(lines[2]).toBe('2026-11-01,D1,incline-db-press,2,15,12,2,false');
    });

    it('handles empty set records list gracefully', () => {
      const csv = serializeSetsToCSV([]);
      expect(csv.trim()).toBe('date,planDayKey,exercise,setIndex,load,reps,rir,isWarmup');
    });
  });

  describe('serializeDailyToCSV', () => {
    it('exports cleared metrics as empty cells and preserves an explicit zero', () => {
      const csv = serializeDailyToCSV([
        {
          date: '2026-11-02',
          weightKg: null,
          steps: 0,
          sleepHours: null,
          calories: null,
          proteinG: null,
          note: null,
        },
      ]);
      expect(csv.split('\n')[1]).toBe('2026-11-02,,0,,,,');
    });

    it('serializes daily log records into CSV with header and escapes commas', () => {
      const records = [
        {
          date: '2026-11-01',
          weightKg: 59.5,
          steps: 8500,
          sleepHours: 7.5,
          calories: 2750,
          proteinG: 130,
          note: 'felt great, high energy',
        },
      ];

      const csv = serializeDailyToCSV(records);
      const lines = csv.trim().split('\n');

      expect(lines[0]).toBe('date,weightKg,steps,sleepHours,calories,proteinG,note');
      expect(lines[1]).toContain('2026-11-01,59.5,8500,7.5,2750,130,"felt great, high energy"');
    });
  });

  describe('serializeMeasurementsToCSV', () => {
    it('serializes measurement records into CSV with header', () => {
      const records = [
        {
          date: '2026-11-01',
          waist: 76,
          chest: 98,
          arm: 34.5,
          shoulders: 115,
          notes: 'morning, baseline',
        },
      ];

      const csv = serializeMeasurementsToCSV(records);
      const lines = csv.trim().split('\n');

      expect(lines[0]).toBe('date,waist,chest,arm,shoulders,notes');
      expect(lines[1]).toBe('2026-11-01,76,98,34.5,115,"morning, baseline"');
    });

    it('neutralizes spreadsheet formula injection (=, +, -, @) and escapes CRLF', () => {
      const csv = serializeDailyToCSV([
        { date: '2026-11-01', note: '=CMD("calc")' },
        { date: '2026-11-02', note: '+1+1' },
        { date: '2026-11-03', note: '-1+1' },
        { date: '2026-11-04', note: '@SUM(A1)' },
        { date: '2026-11-05', note: 'line1\r\nline2' },
      ]);
      const lines = csv.split('\n');
      expect(lines[1]).toContain("'=CMD");
      expect(lines[2]).toContain("'+1+1");
      expect(lines[3]).toContain("'-1+1");
      expect(lines[4]).toContain("'@SUM(A1)");
      expect(csv).toContain('"line1\r\nline2"');
    });
  });
});
