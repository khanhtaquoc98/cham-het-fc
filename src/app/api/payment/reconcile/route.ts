import { NextResponse } from 'next/server';
import { reconcilePendingPayments } from '@/lib/reconcile';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/**
 * API đối soát: kiểm tra tất cả đơn pending trên DB với KOS Gateway / PayOS,
 * nếu Gateway báo đã PAID thì update DB + gửi noti.
 */
export async function POST() {
  try {
    return NextResponse.json(await reconcilePendingPayments());
  } catch (err: any) {
    console.error('Reconcile error:', err);
    return NextResponse.json({ error: 'Reconcile failed', detail: err?.message }, { status: 500 });
  }
}
