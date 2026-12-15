export const BROADCAST_TOKENS = {
  colors: {
    background: '#090B10',
    surface: '#11151E',
    surfaceElevated: '#181E2B',
    border: '#252E42',
    textPrimary: '#F8FAFC',
    textSecondary: '#94A3B8',
    accent: '#00E5FF',
    success: '#22C55E',
    danger: '#EF4444',
    warning: '#F59E0B',
  },
  typography: {
    displayFont: '"Barlow Condensed", "DIN Condensed", sans-serif',
    sansFont: '"Inter", system-ui, sans-serif',
    monoFont: '"JetBrains Mono", monospace',
  },
  motion: {
    fastMs: 150,
    normalMs: 250,
  },
} as const;

export function formatLakhs(lakhs: number): string {
  if (lakhs >= 100) {
    const crores = lakhs / 100;
    return `₹${Number.isInteger(crores) ? crores : crores.toFixed(2)} Cr`;
  }
  return `₹${lakhs} L`;
}
