'use client';

import { ChIcon } from '@/components/ui/ChIcon';
import { PATHS } from '@/lib/constants';
import { chatAria, chatTitle, jstTarget, platLabel, type JstSource, type JstTarget, type NormChannel } from '@/lib/jst';
import { useActions } from '@/lib/state/AppProvider';

/** ฟังก์ชันเปิดแชตใน JST (จาก useJst ของ component แม่ — เรียก hook ครั้งเดียวต่อตาราง/popup ไม่ใช่ต่อปุ่ม) */
export type OpenJst = (t: JstTarget, opts?: { auto?: boolean }) => void;

/** ปุ่มโทร: เปิดแอปโทร (tel:) พร้อมคัดลอกเบอร์ เผื่อเครื่องคอมไม่มีแอปโทร */
export function CallButton({ phone }: { phone: string }) {
  const { toast } = useActions();
  return (
    <a
      className="ch-btn call"
      href={`tel:${phone}`}
      data-call={phone}
      title={`โทร ${phone}`}
      aria-label={`โทร ${phone}`}
      onClick={() => {
        navigator.clipboard?.writeText(phone).catch(() => {});
        toast(`โทร ${phone} · คัดลอกเบอร์แล้ว`);
      }}
    >
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d={PATHS.phone} /></svg>
    </a>
  );
}

/**
 * ปุ่มคัดลอกชื่อข้างชื่อลูกค้า (แสดงเฉพาะมือถือ): เซลล์สลับไปแอป JST แล้ววางในช่องค้นหาเอง
 * ไม่มีข้อความในปุ่ม — innerText ของช่องชื่อคงเดิม (e2e เทียบกับ prototype)
 */
export function CopyNameButton({ text }: { text: string }) {
  const { toast } = useActions();
  const failed = () => toast(`คัดลอกไม่ได้ · ค้นใน JST ด้วย: ${text}`);
  return (
    <button
      type="button"
      className="copy-name"
      data-copy={text}
      title={`คัดลอกชื่อ ${text}`}
      aria-label={`คัดลอกชื่อ ${text}`}
      onClick={() => {
        const c = navigator.clipboard;
        if (!c) failed();
        else c.writeText(text).then(() => toast(`คัดลอก "${text}" แล้ว · วางในช่องค้นหาของ JST`), failed);
      }}
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d={PATHS.copy} /></svg>
    </button>
  );
}

function ChatButton({ x, c, size, openJst }: { x: JstSource; c: NormChannel; size: number; openJst: OpenJst }) {
  return (
    <button type="button" className="ch-btn" data-act="jst" data-t={JSON.stringify(jstTarget(x, c))} title={chatTitle(c)} aria-label={chatAria(c)} onClick={() => openJst(jstTarget(x, c))}>
      <ChIcon p={c.platform} size={size} />
    </button>
  );
}

/** ปุ่มโทร + ปุ่มแชต: ในตาราง (mini) 4 ช่องทาง 16px, ใน popup 8 ช่องทาง 22px */
export function ContactBar({ x, chans, mini = false, openJst }: { x: JstSource; chans: NormChannel[]; mini?: boolean; openJst: OpenJst }) {
  return (
    <span className={`ch-bar ${mini ? 'mini' : ''}`}>
      <CallButton phone={x.phone} />
      {chans.slice(0, mini ? 4 : 8).map((c, i) => (
        <ChatButton key={`${c.shop}-${i}`} x={x} c={c} size={mini ? 16 : 22} openJst={openJst} />
      ))}
    </span>
  );
}

/** ช่องทางแชต (แยกตามร้าน) ใน popup รายละเอียดลูกค้า */
export function ChannelRow({ x, chans, openJst }: { x: JstSource; chans: NormChannel[]; openJst: OpenJst }) {
  if (!chans.length) return <span className="sub">ไม่พบช่องทางแชต</span>;
  return (
    <div className="ch-chips">
      {chans.map((c, i) => (
        <button key={`${c.shop}-${i}`} type="button" className="ch-chip" data-act="jst" data-t={JSON.stringify(jstTarget(x, c))} title="เปิดแชตใน JST" onClick={() => openJst(jstTarget(x, c))}>
          <ChIcon p={c.platform} size={18} />
          <span>{c.shop || platLabel(c.platform)}</span>
        </button>
      ))}
    </div>
  );
}
