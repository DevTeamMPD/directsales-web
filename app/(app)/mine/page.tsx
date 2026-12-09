import { Suspense } from 'react';
import { MineTabs } from '@/components/newLeads/MineTabs';

// MineTabs อ่านแท็บด้วย useSearchParams → ต้องอยู่ใน Suspense ตอน prerender
export default function MinePage() {
  return (
    <Suspense fallback={null}>
      <MineTabs />
    </Suspense>
  );
}
