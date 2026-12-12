"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import QrCode from "@/app/components/qr-code";
import SiteNav from "@/app/components/site-nav";
import PageTitle from "@/app/components/page-title";
import { CARRIER_LABEL, type Carrier } from "@/lib/shipping";

// หน้าเดียวเช็คทั้ง "การจองโต๊ะ" และ "การสั่งซื้อของที่ระลึก" — ค้นด้วยเบอร์โทรเดียว (รหัสไม่บังคับ)
const STATUS_LABEL: Record<string, { label: string; color: string }> = {
  pending: { label: "รอชำระเงิน", color: "bg-amber-100 text-amber-700" },
  awaiting_verify: { label: "รอตรวจสอบสลิป", color: "bg-blue-100 text-blue-700" },
  confirmed: { label: "ยืนยันแล้ว", color: "bg-green-100 text-green-700" },
  rejected: { label: "สลิปถูกปฏิเสธ", color: "bg-red-100 text-red-700" },
  expired: { label: "หมดเวลา", color: "bg-slate-200 text-slate-600" },
};

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="w-10 h-10">
      <circle cx="11" cy="11" r="7" />
      <path d="M21 21l-4.3-4.3" />
    </svg>
  );
}

function BookingCard({ r, phone }: { r: any; phone: string }) {
  const status = STATUS_LABEL[r.paymentStatus] || { label: r.paymentStatus, color: "bg-slate-100 text-slate-600" };
  return (
  <div key={r.bookingCode} className="bg-white rounded-xl border border-cream-200 border-l-4 border-l-primary-500 shadow-md p-5 space-y-2 text-sm">
    <div className="flex justify-between items-center">
      <span className="font-display font-semibold text-stone-800">{r.eventName}</span>
      <span className={`text-xs px-2 py-1 rounded-full font-medium ${status.color}`}>{status.label}</span>
    </div>
    <div className="flex justify-between"><span className="text-stone-500">รหัสการจอง</span><span className="font-medium">{r.bookingCode}</span></div>
    <div className="flex justify-between"><span className="text-stone-500">โต๊ะ</span><span className="font-medium">{r.tableNumber}</span></div>
    <div className="flex justify-between">
      <span className="text-stone-500">ประเภท</span>
      <span className="font-medium">{r.bookingType === "full_table" ? "เหมาโต๊ะ" : "จองที่นั่ง"} · {r.seatCount} ที่นั่ง</span>
    </div>
    <div className="flex justify-between"><span className="text-stone-500">ยอดชำระ</span><span className="font-medium">{Number(r.totalAmount).toLocaleString()} บาท</span></div>

    {r.paymentStatus === "confirmed" && r.qrCodeToken && (
      <div className="pt-3 border-t border-cream-200 mt-2 flex flex-col items-center gap-2">
        {r.checkedIn ? (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-lg px-4 py-3 text-center w-full">
            <p className="font-semibold text-sm">เช็คอินแล้ว ✓</p>
          </div>
        ) : (
          <>
            <p className="text-xs text-stone-500">แสดง QR Code นี้ที่จุดลงทะเบียนหน้างาน</p>
            <div className="p-2 bg-white border border-cream-200 rounded-lg">
              <QrCode value={`checkin:${r.qrCodeToken}`} size={180} />
            </div>
          </>
        )}
      </div>
    )}

    {r.paymentStatus === "confirmed" && (
      <a
        href={`/api/reservations/status/proof?bookingCode=${encodeURIComponent(r.bookingCode)}&phone=${encodeURIComponent(phone)}`}
        className="block text-center rounded-lg border border-maroon-700 text-maroon-700 hover:bg-maroon-50 transition-colors py-2 mt-2 text-sm font-medium"
      >
        ดาวน์โหลดหลักฐานการชำระเงิน (PDF)
      </a>
    )}

    {["pending", "awaiting_verify"].includes(r.paymentStatus) && (
      <a
        href={`/reservations/${r.bookingCode}/upload-slip?phone=${encodeURIComponent(phone)}`}
        className="block text-center rounded-lg bg-maroon-700 hover:bg-maroon-800 transition-colors text-white py-2 mt-2 text-sm font-medium"
      >
        {r.paymentStatus === "awaiting_verify" ? "อัปโหลดสลิปใหม่" : "อัปโหลดสลิปโอนเงิน"}
      </a>
    )}
  </div>
  );
}

function OrderCard({ o, phone }: { o: any; phone: string }) {
  const status = STATUS_LABEL[o.paymentStatus] || { label: o.paymentStatus, color: "bg-slate-100 text-slate-600" };
  return (
  <div key={o.orderCode} className="bg-white rounded-xl border border-cream-200 border-l-4 border-l-primary-500 shadow-md p-5 space-y-2 text-sm">
    <div className="flex justify-between items-center">
      <span className="font-display font-semibold text-stone-800">รหัสการสั่งซื้อ {o.orderCode}</span>
      <span className={`text-xs px-2 py-1 rounded-full font-medium ${status.color}`}>{status.label}</span>
    </div>
    <div className="flex flex-col gap-1 border-t border-cream-200 pt-2">
      {o.items.map((it: any, i: number) => (
        <div key={i} className="flex justify-between">
          <span className="text-stone-500">
            {it.productName}
            {it.size ? ` (ไซส์ ${it.size})` : ""} × {it.quantity}
          </span>
          <span className="text-stone-700">{(Number(it.unitPrice) * it.quantity).toLocaleString()} บาท</span>
        </div>
      ))}
    </div>
    <div className="flex justify-between font-semibold text-stone-800 border-t border-cream-200 pt-2">
      <span>ยอดรวม</span>
      <span>{Number(o.totalAmount).toLocaleString()} บาท</span>
    </div>

    {o.trackingNumber && (
      <div className="border-t border-cream-200 pt-2 space-y-1">
        <div className="flex justify-between">
          <span className="text-stone-500">สถานะการจัดส่ง</span>
          <span className="text-xs px-2 py-1 rounded-full font-medium bg-green-100 text-green-700">จัดส่งแล้ว</span>
        </div>
        <div className="flex justify-between">
          <span className="text-stone-500">เลขพัสดุ ({CARRIER_LABEL[o.carrier as Carrier] ?? o.carrier})</span>
          <span className="font-mono font-semibold text-stone-800">{o.trackingNumber}</span>
        </div>
        {o.trackingUrl && (
          <a
            href={o.trackingUrl}
            target="_blank"
            rel="noreferrer"
            className="block text-center rounded-lg bg-maroon-700 hover:bg-maroon-800 transition-colors text-white py-2 mt-2 text-sm font-medium"
          >
            ติดตามพัสดุ
          </a>
        )}
      </div>
    )}

    {o.paymentStatus === "confirmed" && (
      <a
        href={`/api/merch/orders/status/proof?orderCode=${encodeURIComponent(o.orderCode)}&phone=${encodeURIComponent(phone)}`}
        className="block text-center rounded-lg border border-maroon-700 text-maroon-700 hover:bg-maroon-50 transition-colors py-2 mt-2 text-sm font-medium"
      >
        ดาวน์โหลดหลักฐานการชำระเงิน (PDF)
      </a>
    )}

    {["pending", "awaiting_verify"].includes(o.paymentStatus) && (
      <a
        href={`/merch/orders/${o.orderCode}/upload-slip?phone=${encodeURIComponent(phone)}`}
        className="block text-center rounded-lg bg-maroon-700 hover:bg-maroon-800 transition-colors text-white py-2 mt-2 text-sm font-medium"
      >
        {o.paymentStatus === "awaiting_verify" ? "อัปโหลดสลิปใหม่" : "อัปโหลดสลิปโอนเงิน"}
      </a>
    )}
  </div>
  );
}

function StatusForm() {
  const searchParams = useSearchParams();
  // รองรับลิงก์เดิมจากอีเมล: ?bookingCode= / ?orderCode= / ?code=
  const [code, setCode] = useState(searchParams.get("code") || searchParams.get("bookingCode") || searchParams.get("orderCode") || "");
  const [phone, setPhone] = useState(searchParams.get("phone") || "");
  const [bookings, setBookings] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  async function lookup(url: string, key: "reservations" | "orders"): Promise<any[]> {
    try {
      const res = await fetch(url);
      if (!res.ok) return [];
      const data = await res.json();
      return Array.isArray(data[key]) ? data[key] : [];
    } catch {
      return [];
    }
  }

  async function search(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    setBookings([]);
    setOrders([]);
    setSearched(true);
    try {
      const bp = new URLSearchParams({ phone });
      const op = new URLSearchParams({ phone });
      if (code) {
        bp.set("bookingCode", code);
        op.set("orderCode", code);
      }
      const [b, o] = await Promise.all([
        lookup(`/api/reservations/status?${bp.toString()}`, "reservations"),
        lookup(`/api/merch/orders/status?${op.toString()}`, "orders"),
      ]);
      setBookings(b);
      setOrders(o);
      if (b.length === 0 && o.length === 0) setError("ไม่พบการจองหรือการสั่งซื้อที่ผูกกับข้อมูลนี้");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <SiteNav />

      <PageTitle banner title="เช็คสถานะการจอง / การสั่งซื้อ" />

      <main className="max-w-md mx-auto p-4 space-y-5">
      <form onSubmit={search} className="space-y-3 bg-white border border-cream-200 rounded-xl p-5 shadow-md">
        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">รหัสการจอง / รหัสการสั่งซื้อ (ไม่บังคับ)</label>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            className="w-full border border-stone-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-400 focus:border-primary-500 transition-shadow"
            placeholder="เช่น AB23CD45"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-stone-700 mb-1">เบอร์โทรศัพท์ที่ใช้จอง/สั่งซื้อ *</label>
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full border border-stone-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary-400 focus:border-primary-500 transition-shadow"
            required
          />
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-lg bg-maroon-700 text-white py-2.5 font-semibold hover:bg-maroon-800 transition-colors disabled:opacity-50"
        >
          {loading ? "กำลังค้นหา..." : "ตรวจสอบ"}
        </button>
      </form>

      {!searched && (
        <div className="bg-white rounded-xl border border-dashed border-cream-200 p-10 text-center text-stone-400">
          <div className="flex justify-center text-stone-300">
            <SearchIcon />
          </div>
          <p className="mt-3 text-sm">กรอกเบอร์โทรศัพท์ด้านบนแล้วกด &quot;ตรวจสอบ&quot; เพื่อดูสถานะการจองโต๊ะและการสั่งซื้อของที่ระลึก</p>
        </div>
      )}

      {bookings.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display font-semibold text-stone-800">การจองโต๊ะ ({bookings.length})</h2>
          <div className="flex flex-col gap-3">
            {bookings.map((r) => <BookingCard key={r.bookingCode} r={r} phone={phone} />)}
          </div>
        </section>
      )}

      {orders.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display font-semibold text-stone-800">การสั่งซื้อของที่ระลึก ({orders.length})</h2>
          <div className="flex flex-col gap-3">
            {orders.map((o) => <OrderCard key={o.orderCode} o={o} phone={phone} />)}
          </div>
        </section>
      )}
      </main>
    </div>
  );
}

// useSearchParams() requires a Suspense boundary above it for the build's
// static-export pass (Next.js prerender check).
export default function StatusPage() {
  return (
    <Suspense fallback={null}>
      <StatusForm />
    </Suspense>
  );
}
