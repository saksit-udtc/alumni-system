"use client";

import { useEffect, useState } from "react";


function pad(n: number) {
  return String(n).padStart(2, "0");
}

/** ตัวนับเวลาถอยหลังถึงวันสิ้นสุดการจองโต๊ะ (ตั้งค่าที่ /admin/events/[id]/edit) — แสดงผลอย่างเดียว ไม่ได้ปิดระบบจอง
 *  deadline = ISO string; ไม่มีค่า = ไม่แสดง */
export default function BookingCountdown({ deadline }: { deadline: string | null | undefined }) {
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  if (now === null || !deadline) return null;
  const end = new Date(deadline).getTime();
  if (Number.isNaN(end)) return null;
  const endText = new Date(end).toLocaleString("th-TH", {
    day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok",
  });

  const left = end - now;
  if (left <= 0) {
    return (
      <div className="bg-stone-100 border border-stone-200 rounded-xl px-4 py-3 text-center text-sm font-medium text-stone-600">
        สิ้นสุดการจองโต๊ะแล้ว ({endText} น.)
      </div>
    );
  }

  const s = Math.floor(left / 1000);
  const units = [
    { label: "วัน", value: Math.floor(s / 86400) },
    { label: "ชั่วโมง", value: pad(Math.floor((s % 86400) / 3600)) },
    { label: "นาที", value: pad(Math.floor((s % 3600) / 60)) },
    { label: "วินาที", value: pad(s % 60) },
  ];

  return (
    <div
      className="bg-white border border-cream-200 shadow-md rounded-xl px-4 py-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-2"
      role="timer"
      aria-label="เวลาที่เหลือก่อนสิ้นสุดการจองโต๊ะ"
    >
      <span className="text-sm sm:text-base font-medium text-stone-700">
        สิ้นสุดการจองโต๊ะ {endText} น. · เหลือเวลาอีก
      </span>
      <div className="flex items-center gap-2">
        {units.map((u) => (
          <div key={u.label} className="min-w-[3.5rem] text-center rounded-lg bg-maroon-700 text-white px-2 py-1.5">
            <div className="text-xl sm:text-2xl font-display font-semibold tabular-nums leading-none">{u.value}</div>
            <div className="text-[11px] mt-0.5 opacity-90">{u.label}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
