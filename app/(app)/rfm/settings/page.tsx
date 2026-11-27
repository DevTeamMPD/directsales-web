'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { RfmSettingsPage } from '@/components/rfm/RfmSettingsPage';
import { useApp } from '@/lib/state/AppProvider';

export default function Page() {
  const { state } = useApp();
  const router = useRouter();
  useEffect(() => {
    if (!state.isAdmin) router.replace('/rfm'); // ตั้งค่า RFM เฉพาะหัวหน้า (spec ข้อ 5.1)
  }, [state.isAdmin, router]);
  if (!state.isAdmin) return null;
  return <RfmSettingsPage />;
}
