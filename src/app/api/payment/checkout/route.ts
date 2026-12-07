import { NextResponse } from 'next/server';
import payos from '@/lib/payos';
import { supabase } from '@/lib/supabase';
import { buildKosCheckoutUrl, warmKosGateway } from '@/lib/kos';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { playerPaymentIds } = body as { playerPaymentIds: string[] };

    if (!playerPaymentIds || playerPaymentIds.length === 0) {
      return NextResponse.json({ error: 'No players selected' }, { status: 400 });
    }

    // Lấy thông tin player_payments
    const { data: playerPayments, error } = await supabase
      .from('player_payments')
      .select('id, player_name, total_amount')
      .in('id', playerPaymentIds);

    if (error || !playerPayments || playerPayments.length === 0) {
      return NextResponse.json({ error: 'Players not found' }, { status: 404 });
    }

    // Tính tổng tiền
    const totalAmount = playerPayments.reduce((s, p) => s + (p.total_amount || 0), 0);

    if (totalAmount <= 0) {
      return NextResponse.json({ error: 'Invalid amount' }, { status: 400 });
    }

    // Tạo orderCode duy nhất (PayOS yêu cầu số nguyên)
    const orderCode = Number(String(Date.now()).slice(-6) + String(Math.floor(Math.random() * 100)).padStart(2, '0'));

    // Mô tả + danh sách items
    const description = `ChamHetFC`;
    const items = playerPayments.map(p => ({
      name: p.player_name,
      quantity: 1,
      price: p.total_amount || 0,
    }));

    let orderId: string;

    // Xác định baseUrl động từ header request để hỗ trợ test localhost
    const host = request.headers.get('host') || 'localhost:3000';
    const protocol = host.includes('localhost') ? 'http' : 'https';
    const baseUrl = `${protocol}://${host}`;

    let checkoutUrl = '';
    const paymentType = process.env.PAYMENT_TYPE || 'PAYOS';

    if (paymentType === 'KOS') {
      // KOS: dựng checkout URL ngay (trang /checkout của gateway tự đăng ký pending payment),
      // rồi lưu order chỉ với 1 lần insert -> không còn chờ gateway (cold start) + 2 lần update.
      const uniqueContent = `CHAMHETFC ${orderCode}`;
      checkoutUrl = buildKosCheckoutUrl({
        orderId: String(orderCode),
        amount: totalAmount,
        content: uniqueContent,
        callbackUrl: `${baseUrl}/payment/result?orderCode=${orderCode}`,
        cancelUrl: `${baseUrl}/payment/result?orderCode=${orderCode}&status=cancelled`,
      });

      const { data: orderData, error: orderError } = await supabase
        .from('payment_orders')
        .insert({
          order_code: orderCode,
          player_payment_ids: playerPaymentIds,
          amount: totalAmount,
          status: 'pending',
          description: uniqueContent,
          checkout_url: checkoutUrl,
        })
        .select('id')
        .single();

      if (orderError || !orderData) {
        console.error('Failed to save order:', orderError);
        return NextResponse.json({ error: 'Failed to create order' }, { status: 500 });
      }
      orderId = orderData.id;
    } else {
      // PayOS: cần order id để dựng returnUrl
      const { data: orderData, error: orderError } = await supabase
        .from('payment_orders')
        .insert({
          order_code: orderCode,
          player_payment_ids: playerPaymentIds,
          amount: totalAmount,
          status: 'pending',
          description,
        })
        .select('id')
        .single();

      if (orderError || !orderData) {
        console.error('Failed to save order:', orderError);
        return NextResponse.json({ error: 'Failed to create order' }, { status: 500 });
      }
      orderId = orderData.id;

      const paymentLink = await payos.paymentRequests.create({
        orderCode,
        amount: totalAmount,
        description,
        items,
        returnUrl: `${baseUrl}/payment/result?orderCode=${orderCode}&orderId=${orderId}`,
        cancelUrl: `${baseUrl}/payment/result?orderCode=${orderCode}&orderId=${orderId}&status=cancelled`,
      });
      checkoutUrl = paymentLink.checkoutUrl;

      await supabase
        .from('payment_orders')
        .update({ checkout_url: checkoutUrl })
        .eq('id', orderId);
    }

    const qrCodeUrl = `https://img.vietqr.io/image/TIMO-0934860931-compact2.png?amount=${totalAmount}&addInfo=${encodeURIComponent(`CHAMHETFC ${orderCode}`)}&accountName=TA%20QUOC%20KHANH`;

    return NextResponse.json({
      checkoutUrl,
      qrCodeUrl,
      orderCode,
      orderId,
      content: `CHAMHETFC ${orderCode}`,
    });
  } catch (err: any) {
    console.error('Checkout error:', err);
    return NextResponse.json({ error: err?.message || 'Failed to create payment' }, { status: 500 });
  }
}

/**
 * Warm-up: client gọi khi user bắt đầu chọn người cần thanh toán,
 * để function này + KOS gateway đã "nóng" trước khi bấm nút.
 */
export async function GET() {
  if ((process.env.PAYMENT_TYPE || 'PAYOS') === 'KOS') {
    await warmKosGateway();
  }
  return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}
