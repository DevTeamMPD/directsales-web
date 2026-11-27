'use client';

import { CloseButton } from '@/components/ui/CloseButton';
import { mapRfmConfig, rfmConfigJson } from '@/lib/api/map';
import { saveRfmConfig } from '@/lib/api/rpc';
import { FIXTURE_NO_WRITE } from '@/lib/constants';
import type { RfmSeg } from '@/lib/domain/rfm';
import { rfmSaveText } from '@/lib/domain/rfmSettings';
import { useActions, useAppState, useModalSeq } from '@/lib/state/AppProvider';

/** ยืนยันบันทึกตั้งค่า RFM → dsales_rfm_config_save → state.rfmConfig ใหม่ + ถังลูกค้า/แผนที่โหลดใหม่ */
export function RfmSaveModal({ draft, changed, moving }: { draft: RfmSeg[]; changed: string[]; moving: number | null }) {
  const { live } = useAppState();
  const { closeModal, toast, toastError, dispatch, once } = useActions();
  const seq = useModalSeq();

  function onConfirm() {
    if (!live) {
      closeModal(seq);
      toast(FIXTURE_NO_WRITE);
      return;
    }
    // once = กันกดซ้ำ (กดซ้อนระหว่างบันทึกไม่ทำอะไร)
    void once('rfm-save', async () => {
      try {
        const res = await saveRfmConfig(rfmConfigJson(draft));
        dispatch({ type: 'setRfmConfig', config: mapRfmConfig(res.config) });
        dispatch({ type: 'invalidatePool' });
        closeModal(seq);
        toast(rfmSaveText(Number(res.moved) || 0));
      } catch (e) {
        toastError(e);
      }
    });
  }

  return (
    <>
      <div className="modal-h"><h3>บันทึกตั้งค่า RFM?</h3><CloseButton /></div>
      <div className="modal-b">
        <p style={{ margin: 0 }}>แก้ {changed.length} กลุ่ม: <b>{changed.join(', ')}</b></p>
        {moving !== null ? <p style={{ margin: '8px 0 0' }}>ลูกค้าจะย้ายกลุ่มประมาณ <b className="num">{moving.toLocaleString('th-TH')}</b> ราย</p> : null}
        <p className="help" style={{ marginTop: 10 }}>
          ระบบจะคำนวณกลุ่มของลูกค้าทุกคนใหม่ทันที (ไม่กี่วินาที) ตัวเลขในหน้ากลุ่ม RFM ลูกค้าของฉัน ถังกลาง และ Direct Sale จะเปลี่ยนตาม
        </p>
      </div>
      <div className="modal-f">
        <button className="btn" data-close>ยกเลิก</button>
        <button className="btn primary" id="rfm-save-ok" onClick={onConfirm}>ยืนยันบันทึก</button>
      </div>
    </>
  );
}
