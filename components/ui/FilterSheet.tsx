'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { PATHS } from '@/lib/constants';

/**
 * ปุ่ม "ตัวกรอง" + แผ่นตัวกรองของมือถือ (≤ 760px) — จอกว้างซ่อนปุ่ม ตัวกรองอยู่บนหน้าตามเดิม
 * ช่องกรอกมีชุดเดียว: ปิดแผ่น = อยู่ใน .filter-fields บนหน้า (มือถือซ่อน), เปิดแผ่น = ย้ายมาอยู่ในแผ่น (id ไม่ซ้ำ ค่าผูกกับ state เดิม)
 */
export function FilterButton({ id, count, onClick }: { id: string; count: number; onClick: () => void }) {
  return (
    <button type="button" id={id} className={`btn filter-btn${count ? ' on' : ''}`} aria-haspopup="dialog" onClick={onClick}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS.filter} /></svg>
      ตัวกรอง{count ? <span className="count num">{count}</span> : null}
    </button>
  );
}

/** แผ่นตัวกรอง: ใช้ class ของ popup (.modal-root/.modal → มือถือเป็น bottom sheet) ปิดด้วย X, Esc, แตะพื้นหลัง หรือปุ่มดูผลลัพธ์ */
export function FilterSheet({ onClose, onClear, canClear, doneText, children }: {
  onClose: () => void; onClear: () => void; canClear: boolean; doneText: string; children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  // เปิดแล้วย้าย focus เข้าแผ่น (แป้นพิมพ์/โปรแกรมอ่านจอเริ่มที่แผ่น ไม่ใช่หน้าด้านหลัง)
  useEffect(() => {
    box.current?.focus();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div
      className="modal-root" id="filter-sheet"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={box} tabIndex={-1} className="modal sm sheet" role="dialog" aria-modal="true" aria-labelledby="filter-sheet-title">
        <div className="modal-h">
          <h3 id="filter-sheet-title">ตัวกรอง</h3>
          <button type="button" className="icon-btn" id="filter-close" aria-label="ปิด" onClick={onClose}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={PATHS.close} /></svg>
          </button>
        </div>
        <div className="modal-b">{children}</div>
        <div className="modal-f">
          <button type="button" className="btn" id="filter-clear" disabled={!canClear} onClick={onClear}>ล้างตัวกรอง</button>
          <button type="button" className="btn primary" id="filter-done" onClick={onClose}>{doneText}</button>
        </div>
      </div>
    </div>
  );
}
