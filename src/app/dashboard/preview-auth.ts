import type { AuthContextValue } from '@/app/auth/AuthContext';
import { DASHBOARD_PREVIEW_TOKEN } from '@/lib/dashboard-preview-token';

export const dashboardPreviewAuth: AuthContextValue = {
  status: 'signed-in',
  session: {
    user: { id: 'orumi-preview', name: 'Preview account', email: 'preview@orumi.example' },
    accessToken: DASHBOARD_PREVIEW_TOKEN,
  },
  signInWithGoogle: async () => undefined,
  signOut: async () => undefined,
  getAccessToken: async () => DASHBOARD_PREVIEW_TOKEN,
};
