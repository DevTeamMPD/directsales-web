'use client';

import { useEffect, useMemo, useState } from 'react';
import { getProductSegments } from '@/lib/api/rpc';
import { mapSegment, type ProductSegment } from '@/lib/domain/adPosts';
import { useActions, useAppState } from '@/lib/state/AppProvider';

/**
 * รายการหมวด › รุ่น (dsales_product_segments_list) · version เพิ่ม = โหลดใหม่ (หลังแก้รายการ)
 * โหมด fixture = state.productSegmentsDemo · โหลดไม่สำเร็จ = [] (ตัวกรองหมวดเหลือแค่ "ทั้งหมด / ยังไม่ระบุ" ไม่ขึ้น error ทั้งหน้า)
 */
export function useProductSegments(version = 0): ProductSegment[] | null {
  const { live, productSegmentsDemo } = useAppState();
  const { handleAuthError } = useActions();
  const [rows, setRows] = useState<ProductSegment[] | null>(null);
  useEffect(() => {
    if (!live) return;
    let alive = true;
    getProductSegments().then(
      (r) => { if (alive) setRows((r ?? []).map(mapSegment)); },
      (e: unknown) => { if (alive && !handleAuthError(e)) setRows([]); },
    );
    return () => {
      alive = false;
    };
  }, [live, version, handleAuthError]);
  const demo = useMemo(() => (live ? null : (productSegmentsDemo ?? []).map(mapSegment)), [live, productSegmentsDemo]);
  return demo ?? rows;
}
