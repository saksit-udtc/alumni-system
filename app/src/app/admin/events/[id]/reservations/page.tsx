"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ListSearchInput, UrlQuerySync, matchesQuery } from "@/app/components/admin-list-search";

const STATUS_LABEL: Record<string, string> = {
  pending: "รอชำระเงิน",
  awaiting_verify: "รอตรวจสอบสลิป",
  confirmed: "ยืนยันแล้ว",
  rejected: "ปฏิเสธ",
  expired: "หมดเวลา",
};

export default function AdminReservationsPage() {
  const { id } = useParams<{ id: string }>();
  const [reservations, setReservations] = useState<any[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  // ปุ่ม "ย้ายโต๊ะ" เห็นเฉพาะ SUPER_ADMIN (API ตรวจซ้ำฝั่งเซิร์ฟเวอร์)
  const [role, setRole] = useState<string | null>(null);
  useEffect(() => {
    fetch("/api/admin/me").then((r) => (r.ok ? r.json() : null)).then((d) => setRole(d?.role ?? null)).catch(() => {});
  }, []);
  const [q, setQ] = useState("");

  function load() {
    fetch(`/api/admin/events/${id}/reservations`)
      .then((r) => r.json())
      .then((d) => setReservations(d.reservations || []));
  }
  useEffect(load, [id]);

  async function act(reservationId: string, action: "approve" | "reject" | "unconfirm", note?: string) {
    setBusyId(reservationId);
    try {
      await fetch(`/api/admin/reservations/${reservationId}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note }),
      });
      load();
    } finally {
      setBusyId(null);
    }
  }

  async function restore(r: any) {
    if (!window.confirm(`กู้คืนการจอง ${r.bookingCode} (โต๊ะ ${r.tableNumber})?\nระบบจะเช็กว่าโต๊ะยังว่าง แล้วเปลี่ยนสถานะเป็น "รอตรวจสอบ" ให้กดอนุมัติต่อ`)) return;
    setBusyId(r.id);
    try {
      const res = await fetch(`/api/admin/reservations/${r.id}/restore`, { method: "POST" });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) window.alert(d.error || "กู้คืนการจองไม่สำเร็จ");
      load();
    } finally {
      setBusyId(null);
    }
  }

  async function moveTable(r: any) {
    const input = window.prompt(`ย้ายการจอง ${r.bookingCode} จากโต๊ะ ${r.tableNumber} ไปโต๊ะเลขที่:`);
    if (input === null || input.trim() === "") return;
    const n = Number(input);
    if (!Number.isInteger(n) || n <= 0) {
      window.alert("กรุณาใส่เลขโต๊ะเป็นตัวเลข");
      return;
    }
    if (!window.confirm(`ยืนยันย้าย ${r.bookingCode} จากโต๊ะ ${r.tableNumber} ไปโต๊ะ ${n}?`)) return;
    setBusyId(r.id);
    try {
      const res = await fetch(`/api/admin/reservations/${r.id}/move`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tableNumber: n }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) window.alert(d.error || "ย้ายโต๊ะไม่สำเร็จ");
      load();
    } finally {
      setBusyId(null);
    }
  }

  async function toggleSouvenir(reservationId: string) {
    setBusyId(reservationId);
    try {
      await fetch(`/api/admin/reservations/${reservationId}/souvenir`, { method: "POST" });
      load();
    } finally {
      setBusyId(null);
    }
  }

  const visible = reservations.filter((r) => matchesQuery(q, [r.bookingCode, r.bookerName, r.bookerPhone, r.bookerEmail, r.tableNumber]));

  return (
    <div>
      <UrlQuerySync onQuery={setQ} />
      <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
        <h1 className="text-2xl font-display font-semibold text-stone-800">รายการจอง</h1>
        <a
          href={`/api/admin/events/${id}/reservations/export`}
          className="bg-white border border-stone-300 shadow-sm rounded-lg px-3 py-2 text-sm text-stone-700 hover:bg-cream-50 transition-colors"
        >
          Export Excel
        </a>
      </div>

      <div className="mb-4">
        <ListSearchInput value={q} onChange={setQ} placeholder="ค้นหารหัสจอง / ชื่อ / เบอร์โทร / โต๊ะ" total={reservations.length} shown={visible.length} />
      </div>

      <div className="overflow-x-auto rounded-xl border border-cream-200 shadow-md">
        <table className="w-full bg-white text-sm">
          <thead>
            <tr className="text-left bg-cream-100 text-stone-500 text-xs uppercase tracking-wide">
              <th className="p-3 font-semibold">รหัส</th>
              <th className="p-3 font-semibold">โต๊ะ</th>
              <th className="p-3 font-semibold">ผู้จอง</th>
              <th className="p-3 font-semibold">สถานะ</th>
              <th className="p-3 font-semibold">สลิป</th>
              <th className="p-3 font-semibold">เช็คอิน</th>
              <th className="p-3 font-semibold">ของที่ระลึก</th>
              <th className="p-3 font-semibold">การจัดการ</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.id} className="border-t border-cream-100 hover:bg-cream-50/60 transition-colors align-top">
                <td className="p-3 font-mono text-stone-700">{r.bookingCode}</td>
                <td className="p-3 text-stone-700">{r.tableNumber}</td>
                <td className="p-3">
                  <div className="font-medium text-stone-800">{r.bookerName}</div>
                  <div className="text-xs text-stone-400">{r.bookerPhone}</div>
                    {r.bookerEmail && <div className="text-xs text-stone-400 break-all">{r.bookerEmail}</div>}
                </td>
                <td className="p-3 text-stone-700">{STATUS_LABEL[r.paymentStatus] || r.paymentStatus}</td>
                <td className="p-3">
                  {r.latestSlipUrl ? (
                    <a href={r.latestSlipUrl} target="_blank" rel="noreferrer" className="text-primary-700 hover:text-primary-800 hover:underline">
                      ดูสลิป
                    </a>
                  ) : (
                    <span className="text-stone-300">ไม่มี</span>
                  )}
                </td>
                <td className="p-3">{r.checkedIn ? "✅" : "—"}</td>
                <td className="p-3">
                  {r.paymentStatus === "confirmed" && (
                    <button
                      onClick={() => toggleSouvenir(r.id)}
                      disabled={busyId === r.id}
                      className={`text-xs px-2.5 py-1 rounded-md font-medium transition-colors ${r.souvenirGiven ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-200" : "bg-stone-100 text-stone-600 hover:bg-stone-200"}`}
                    >
                      {r.souvenirGiven ? "รับแล้ว" : "ยังไม่รับ"}
                    </button>
                  )}
                </td>
                <td className="p-3">
                  <div className="flex flex-wrap gap-1.5">
                    {["pending", "awaiting_verify"].includes(r.paymentStatus) && (
                      <>
                        <button
                          onClick={() => act(r.id, "approve")}
                          disabled={busyId === r.id}
                          className="text-xs px-2.5 py-1.5 rounded-md bg-emerald-100 text-emerald-700 hover:bg-emerald-200 transition-colors font-medium"
                        >
                          อนุมัติ
                        </button>
                        <button
                          onClick={() => {
                              const n = window.prompt("เหตุผลที่ปฏิเสธ (ไม่บังคับ) — ระบบจะส่งอีเมลแจ้งเหตุผลนี้ให้ลูกค้า");
                              if (n === null) return;
                              act(r.id, "reject", n);
                            }}
                          disabled={busyId === r.id}
                          className="text-xs px-2.5 py-1.5 rounded-md bg-red-100 text-red-700 hover:bg-red-200 transition-colors font-medium"
                        >
                          ปฏิเสธ
                        </button>
                      </>
                    )}
                    {r.paymentStatus === "confirmed" && (
                      <button
                        onClick={() => act(r.id, "unconfirm")}
                        disabled={busyId === r.id}
                        className="text-xs px-2.5 py-1.5 rounded-md bg-amber-100 text-amber-700 hover:bg-amber-200 transition-colors font-medium"
                      >
                        ยกเลิกยืนยัน
                      </button>
                    )}
                    {role === "SUPER_ADMIN" && ["pending", "awaiting_verify", "confirmed"].includes(r.paymentStatus) && (
                      <button
                        onClick={() => moveTable(r)}
                        disabled={busyId === r.id}
                        className="whitespace-nowrap text-xs px-2.5 py-1.5 rounded-md bg-violet-100 text-violet-700 hover:bg-violet-200 transition-colors font-medium disabled:opacity-50"
                      >
                        ย้ายโต๊ะ
                      </button>
                    )}
                    {r.paymentStatus === "expired" && r.latestSlipEasyslipStatus === "MATCH" && (
                      <button
                        onClick={() => restore(r)}
                        disabled={busyId === r.id}
                        title="ลูกค้าโอนเงินแล้ว (สลิปตรงกับธนาคาร) แต่ร่างหมดเวลา — กู้คืนถ้าโต๊ะยังว่าง"
                        className="whitespace-nowrap text-xs px-2.5 py-1.5 rounded-md bg-sky-100 text-sky-700 hover:bg-sky-200 transition-colors font-medium disabled:opacity-50"
                      >
                        กู้คืนการจอง
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
