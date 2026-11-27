'use client';

import { useEffect } from 'react';

export const LEAVE_TEXT = 'ยังไม่ได้บันทึกตั้งค่า RFM ออกจากหน้านี้เลยไหม?';

/**
 * มีการแก้ที่ยังไม่บันทึก → เตือนก่อนปิดแท็บ/โหลดหน้าใหม่ (beforeunload) และก่อนกดลิงก์ในแอป (เมนูซ้าย, ปุ่มกลับ)
 * ลิงก์ของ next/link ทำงานใน listener ของ React ที่ root — listener แบบ capture บน document ทำงานก่อน จึงหยุดได้
 * ไม่ครอบปุ่ม back ของเบราว์เซอร์ (App Router ไม่มีทางกันการเปลี่ยนหน้าแบบนั้น)
 */
export function useLeaveGuard(dirty: boolean, text: string = LEAVE_TEXT): void {
  useEffect(() => {
    if (!dirty) return;
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    const onClick = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
      const href = a?.getAttribute('href') ?? '';
      if (!a || href.startsWith('#') || a.getAttribute('target') === '_blank' || a.hasAttribute('download')) return;
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (!window.confirm(text)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', onUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty, text]);
}
