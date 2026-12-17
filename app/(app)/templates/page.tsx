'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { TemplatesPage } from '@/components/templates/TemplatesPage';
import { useApp } from '@/lib/state/AppProvider';

/** /templates — หัวหน้าเท่านั้น (เหมือน /setup: ไม่ใช่หัวหน้า → /leads) */
export default function Page() {
  const { state } = useApp();
  const router = useRouter();
  useEffect(() => {
    if (!state.isAdmin) router.replace('/leads');
  }, [state.isAdmin, router]);
  if (!state.isAdmin) return null;
  return <TemplatesPage />;
}
