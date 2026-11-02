import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ExportSection } from '../components/ExportSection.tsx';

describe('ExportSection', () => {
  it('renders download links for CSV and JSON export formats', () => {
    render(<ExportSection />);

    const csvLink = screen.getByRole('link', { name: /export csv/i });
    const jsonLink = screen.getByRole('link', { name: /export json/i });

    expect(csvLink).toBeTruthy();
    expect(jsonLink).toBeTruthy();
    expect(csvLink.getAttribute('href')).toContain('/api/v1/export?format=csv');
    expect(jsonLink.getAttribute('href')).toContain('/api/v1/export?format=json');
  });
});
